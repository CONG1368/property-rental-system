import { Router } from 'express';
import Bill from '../models/Bill.js';
import BillItem from '../models/BillItem.js';
import Contract from '../models/Contract.js';
import Tenant from '../models/Tenant.js';
import Property from '../models/Property.js';
import PaymentRecord from '../models/PaymentRecord.js';
import { AuthRequest } from '../middleware/auth.js';
import { Op } from 'sequelize';
import Invoice from '../models/Invoice.js';
import { getScopedContractIds, recordInScope } from '../services/data-scope.js';
import { reconcilePayment } from '../services/payment-reconciler.js';
import { requirePermission } from '../middleware/rbac.js';
import { auditLog } from '../middleware/audit-log.js';
import { billDeleteBlockedReason, findDuplicateBillGroups, planDuplicateCleanup, describeCleanupPlan } from '../services/bill-duplicates.js';
import { deleteBillCascade } from '../services/bill-cleanup.js';

const router = Router();

// 账单明细行归一化：没给金额时按「单价 × 数量 × (月数 || 1)」算出来（用户 2026-10-10，方案 B）
function normalizeItemLines(raw: any[]): any[] {
  return (Array.isArray(raw) ? raw : []).map((it: any, i: number) => {
    const unitPrice = Number(it?.unitPrice || 0);
    const quantity = Number(it?.quantity || 0);
    const months = Number(it?.months || 0);
    const hasAmount = it?.amount !== undefined && it?.amount !== null && it?.amount !== '';
    const amount = hasAmount ? Number(it.amount) : lineAmount(unitPrice, quantity, months);
    return {
      name: String(it?.name || '').trim() || `费用${i + 1}`,
      unit: String(it?.unit || ''),
      unitPrice,
      quantity,
      months,
      amount: Number(Number(amount || 0).toFixed(2)),
      source: String(it?.source || '手工'),
      remark: String(it?.remark || ''),
      sortOrder: Number(it?.sortOrder ?? i),
    };
  }).filter((l: any) => l.amount > 0 || l.unitPrice > 0);
}

// GET /api/bills — 账单列表
router.get('/', async (req: AuthRequest, res) => {
  try {
    const { page = 1, pageSize = 20, status, period, contractId } = req.query;
    const where: any = {};

    // 状态支持逗号分隔多值："未缴,部分缴"
    if (status) {
      const statusList = (status as string).split(',').filter(Boolean);
      where.status = statusList.length > 1 ? { [Op.in]: statusList } : status;
    }
    if (period) where.period = period;
    if (contractId) where.contractId = Number(contractId);
    const bScope = await getScopedContractIds(req.userId);
    if (Array.isArray(bScope)) where.contractId = { [Op.in]: bScope };

    const { count, rows } = await Bill.findAndCountAll({
      where,
      include: [{
        model: Contract, as: 'contract', attributes: ['id', 'contractNo', 'tenantId', 'propertyId'],
        include: [
          { model: Tenant, as: 'tenant', attributes: ['id', 'name'] },
          { model: Property, as: 'property', attributes: ['id', 'name'] },
        ],
      }],
      limit: Number(pageSize),
      offset: (Number(page) - 1) * Number(pageSize),
      order: [['createdAt', 'DESC']],
    });
    res.json({ code: 200, data: { total: count, list: rows, page: Number(page), pageSize: Number(pageSize) } });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

import { generateBills } from '../services/bill-generator.js';
import { buildManualBillItems, summarizeItems, lineAmount } from '../services/bill-items.js';

/**
 * 载入重复账单并生成清理计划（用户 2026-11-20 反馈：装机版出现重复账单）
 * 同一合同同一账期出现多张租金账单即为重复；抄表账单（MB-）不参与。
 */
async function loadDuplicatePlans(where: any) {
  const bills: any[] = await Bill.findAll({
    where,
    include: [{
      model: Contract, as: 'contract', attributes: ['id', 'contractNo'],
      include: [
        { model: Tenant, as: 'tenant', attributes: ['id', 'name'] },
        { model: Property, as: 'property', attributes: ['id', 'name'] },
      ],
    }],
    order: [['createdAt', 'ASC']],
  });
  const plain = bills.map((b: any) => {
    const j = b.toJSON();
    return {
      id: Number(j.id), contractId: Number(j.contractId), period: String(j.period || ''), billNo: String(j.billNo || ''),
      status: String(j.status || ''), totalAmount: Number(j.totalAmount || 0), createdAt: j.createdAt,
      contractNo: j.contract?.contractNo || '', tenantName: j.contract?.tenant?.name || '', propertyName: j.contract?.property?.name || '',
    };
  });
  const groups = findDuplicateBillGroups(plain as any);
  const ids = groups.flatMap((g) => g.bills.map((b) => Number(b.id)));
  let paidBillIds = new Set<number>();
  if (ids.length > 0) {
    const rows: any[] = await PaymentRecord.findAll({ where: { billId: { [Op.in]: ids } }, attributes: ['billId'], raw: true });
    paidBillIds = new Set(rows.map((r) => Number(r.billId)));
  }
  const { plans, removeCount } = planDuplicateCleanup(groups, paidBillIds);
  const rows = plans.map((p) => ({
    key: p.contractId + '|' + p.period,
    contractId: p.contractId,
    period: p.period,
    contractNo: p.keep?.contractNo || p.remove[0]?.contractNo || '',
    tenantName: p.keep?.tenantName || p.remove[0]?.tenantName || '',
    propertyName: p.keep?.propertyName || p.remove[0]?.propertyName || '',
    keepBillNo: p.keep ? p.keep.billNo : '-',
    keepStatus: p.keep ? (p.keep.status || '') : '',
    removeBillNos: p.remove.map((b) => b.billNo).join('、'),
    removeCount: p.remove.length,
    skippedReason: p.skippedReason || '',
    note: describeCleanupPlan(p),
  }));
  return { rows, plans, removeCount };
}

// GET /api/bills/duplicates — 重复账单检查（须定义在 GET /:id 之前）
router.get('/duplicates', async (req: AuthRequest, res) => {
  try {
    const where: any = {};
    const scope = await getScopedContractIds(req.userId);
    if (Array.isArray(scope)) where.contractId = { [Op.in]: scope };
    const { rows, removeCount } = await loadDuplicatePlans(where);
    res.json({ code: 200, data: { total: rows.length, removeCount, groups: rows } });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/bills/duplicates/cleanup — 一键清理重复账单（保留每组一张，其余无收款的删除）
router.post('/duplicates/cleanup', requirePermission('rent', 'delete'), auditLog('账单', '清理重复账单'), async (req: AuthRequest, res) => {
  try {
    const where: any = {};
    if (req.body?.contractId) where.contractId = Number(req.body.contractId);
    if (req.body?.period) where.period = String(req.body.period);
    const scope = await getScopedContractIds(req.userId);
    if (Array.isArray(scope)) where.contractId = { [Op.in]: scope };
    const { plans } = await loadDuplicatePlans(where);
    let deleted = 0;
    const skipped: any[] = [];
    for (const plan of plans) {
      if (plan.skippedReason) {
        skipped.push({ contractId: plan.contractId, period: plan.period, reason: plan.skippedReason });
        continue;
      }
      for (const b of plan.remove) {
        try {
          await deleteBillCascade(b);
          deleted++;
        } catch (err: any) {
          skipped.push({ billNo: b.billNo, reason: err.message || '删除失败' });
        }
      }
    }
    res.json({
      code: 200,
      data: { groups: plans.length, deleted, skipped },
      message: deleted > 0 ? '已清理 ' + deleted + ' 张重复账单' : '没有可自动清理的重复账单',
    });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/bills — 手动创建账单
router.post('/', requirePermission('rent', 'create'), async (req: AuthRequest, res) => {
  try {
    const { contractId, period, rentAmount, waterFee, electricFee, propertyFee, otherAmount, dueDate } = req.body;
    if (!contractId || !period || !dueDate) {
      return res.status(400).json({ code: 400, message: '合同、账期、到期日为必填项' });
    }
    const contract = await Contract.findByPk(Number(contractId));
    if (!contract) return res.status(404).json({ code: 404, message: '合同不存在' });

    // 查重（用户 2026-11-20 反馈：装机版出现重复账单）：同一合同同一账期只允许一张租金账单，
    // 否则「生成账单」与「手动创建」各建一张，列表里就是两张重复账单。
    // 抄表账单（MB- 前缀）是水电费的独立账，不参与这条查重。
    const existingBill: any = await Bill.findOne({
      where: { contractId: Number(contractId), period, billNo: { [Op.notLike]: 'MB-%' } },
      order: [['createdAt', 'ASC']],
    });
    if (existingBill) {
      return res.status(400).json({
        code: 400,
        message: '该合同 ' + period + ' 账期已有账单（' + existingBill.billNo + '），未重复创建；如需修改请直接编辑或删除该账单',
      });
    }

    const rent = Number(rentAmount || 0);
    const water = Number(waterFee || 0);
    const elec = Number(electricFee || 0);
    const prop = Number(propertyFee || 0);
    const other = Number(otherAmount || 0);

    // 明细行：前端可直接传 items；不传就按四个金额字段自动拼行，保证每张账单都有明细
    let lines = normalizeItemLines(req.body.items);
    if (lines.length === 0) {
      lines = buildManualBillItems({
        rentAmount: rent, waterFee: water, electricFee: elec, propertyFee: prop, otherAmount: other,
        months: Number(req.body.periodMonths || 1),
      });
    }
    // 明细 → 账单固定费用列与合计（老报表/凭证/列表继续可用）
    const cols = summarizeItems(lines);

    const billNo = `BL-${contract.contractNo}-${period}-M`;
    const bill = await Bill.create({
      contractId: Number(contractId),
      billNo,
      period,
      rentAmount: cols.rentAmount,
      waterFee: cols.waterFee,
      electricFee: cols.electricFee,
      utilityAmount: cols.utilityAmount,
      propertyFee: cols.propertyFee,
      otherAmount: cols.otherAmount,
      lateFee: 0,
      totalAmount: cols.totalAmount,
      dueDate: new Date(dueDate),
      status: '未缴',
      periodMonths: Number(req.body.periodMonths || 1),
    } as any);
    if (lines.length > 0) {
      await BillItem.bulkCreate(lines.map((l) => ({ ...l, billId: (bill as any).id })) as any);
    }
    res.json({ code: 200, data: { ...(bill as any).toJSON(), items: lines }, message: '账单创建成功' });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// DELETE /api/bills/:id — 删除账单
// 规则（用户 2026-11-20 反馈：重复账单删不掉）：以「有没有收款/开票」为准，
// 未缴、逾期的未收款账单都能删（重复账单常被催缴标成逾期，旧规则会把它卡死）；
// 已缴、部分缴、有收款记录、已开票的一律拒绝。删除时级联清理明细与催缴任务。
router.delete('/:id', requirePermission('rent', 'delete'), auditLog('账单', '删除账单'), async (req: AuthRequest, res) => {
  try {
    const bill: any = await Bill.findByPk(req.params.id);
    if (!bill) return res.status(404).json({ code: 404, message: '账单不存在' });
    const [paymentCount, invoiceCount] = await Promise.all([
      PaymentRecord.count({ where: { billId: bill.id } }),
      Invoice.count({ where: { billId: bill.id } }),
    ]);
    const blocked = billDeleteBlockedReason({ status: bill.status, paymentCount, invoiceCount });
    if (blocked) return res.status(400).json({ code: 400, message: blocked });
    await deleteBillCascade(bill);
    res.json({ code: 200, message: '账单已删除' });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/bills/generate — 手动生成账单
router.post('/generate', requirePermission('rent', 'create'), async (req: AuthRequest, res) => {
  try {
    const count = await generateBills();
    res.json({ code: 200, message: `成功生成${count}条账单`, data: { generated: count } });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// GET /api/bills/calendar — 收租日历数据
router.get('/calendar', async (req: AuthRequest, res) => {
  try {
    const { year, month } = req.query;
    const y = Number(year) || new Date().getFullYear();
    const m = Number(month) || (new Date().getMonth() + 1);
    const period = String(y) + '-' + String(m).padStart(2, '0');
    const bills = await Bill.findAll({
      where: { period },
      include: [
        { model: Contract, as: 'contract', attributes: ['id', 'contractNo'],
          include: [{ model: Tenant, as: 'tenant', attributes: ['id', 'name', 'phone'] }] },
      ],
      order: [['dueDate', 'ASC']],
    });
    res.json({
      code: 200,
      data: {
        period,
        bills: (bills as any[]).map((b) => ({
          id: b.id,
          dueDate: b.dueDate,
          rentAmount: Number(b.rentAmount || 0),
          propertyFee: Number((b as any).propertyFee || b.otherAmount || 0),
          waterFee: Number((b as any).waterFee || 0),
          electricFee: Number((b as any).electricFee || 0),
          totalAmount: Number(b.totalAmount),
          status: b.status,
          contractId: b.contractId,
          tenantId: b.contract?.tenant?.id || null,
          tenantName: b.contract?.tenant?.name || '-',
          tenantPhone: b.contract?.tenant?.phone || '',
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// GET /api/bills/:id — 账单详情
router.get('/:id', async (req: AuthRequest, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id, {
      include: [
        { model: BillItem, as: 'items' },
        { model: Contract, as: 'contract', include: [
          { model: Tenant, as: 'tenant', attributes: ['id', 'name'] },
          { model: Property, as: 'property', attributes: ['id', 'name'] },
        ]},
        { model: PaymentRecord, as: 'paymentRecords' },
      ],
    });
    if (!bill) return res.status(404).json({ code: 404, message: '账单不存在' });
    if (!(await recordInScope(bill, req.userId, 'bill'))) return res.status(403).json({ code: 403, message: '权限不足' });
    // 明细按 sortOrder 返回，保证展示顺序稳定
    const data: any = (bill as any).toJSON();
    if (Array.isArray(data.items)) data.items.sort((x: any, y: any) => (Number(x.sortOrder) || 0) - (Number(y.sortOrder) || 0));
    res.json({ code: 200, data });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// PUT /api/bills/:id — 更新账单
router.put('/:id', requirePermission('rent', 'update'), async (req: AuthRequest, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id);
    if (!bill) return res.status(404).json({ code: 404, message: '账单不存在' });

    // 传了 items 就整表替换账单明细，并按明细重算固定费用列与合计（用户 2026-10-10，方案 B）
    if (req.body?.items !== undefined) {
      if (!Array.isArray(req.body.items)) return res.status(400).json({ code: 400, message: '明细格式不正确' });
      const lines = normalizeItemLines(req.body.items);
      await BillItem.destroy({ where: { billId: bill.id } });
      if (lines.length > 0) {
        await BillItem.bulkCreate(lines.map((l) => ({ ...l, billId: bill.id })) as any);
      }
      const { items, ...rest } = req.body;
      const lateFee = rest.lateFee !== undefined ? Number(rest.lateFee) : Number((bill as any).lateFee || 0);
      const cols = summarizeItems(lines, lateFee);
      await bill.update({ ...rest, ...cols, lateFee } as any);
      res.json({ code: 200, data: { ...(bill as any).toJSON(), items: lines }, message: '账单明细已更新' });
      return;
    }

    const { items, ...rest } = req.body || {};
    await bill.update(rest);
    res.json({ code: 200, data: bill, message: '账单更新成功' });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

// POST /api/bills/:id/pay — 记录收款（对接对账引擎）
router.post('/:id/pay', requirePermission('rent', 'approve'), async (req: AuthRequest, res) => {
  try {
    const bill = await Bill.findByPk(req.params.id);
    if (!bill) return res.status(404).json({ code: 404, message: '账单不存在' });

    const { amount, channel, transactionNo } = req.body;
    const payAmount = Number(amount);
    if (!payAmount || payAmount <= 0) {
      return res.status(400).json({ code: 400, message: '收款金额必须大于0' });
    }
    await reconcilePayment(
      bill.id,
      payAmount,
      channel || '银行转账',
      transactionNo || '',
      req.userId || 1
    );

    const updated = await Bill.findByPk(bill.id);
    res.json({ code: 200, data: updated, message: '收款成功，凭证已自动生成' });
  } catch (err: any) {
    res.status(500).json({ code: 500, message: err.message });
  }
});

export default router;
