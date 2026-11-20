/**
 * 账单删除的级联清理（数据库操作；规则判定见 services/bill-duplicates.ts）
 *
 * 删除一张账单时必须同时清掉：
 *  - bill_items：账单明细行，否则残留孤儿行；
 *  - dunning_tasks：该账单的催缴任务，否则催缴中心还挂着不存在的账单；
 *  - 抄表账单（MB-）删除后，把对应 MeterReading 的 billed 退回「未生成」，方便重新生成；
 *  - 发票（Invoice）不删——已开票的账单在规则层被拦下，不会走到这里。
 */
import { sequelize } from '../config/database.js';
import Bill from '../models/Bill.js';
import BillItem from '../models/BillItem.js';
import DunningTask from '../models/DunningTask.js';
import MeterReading from '../models/MeterReading.js';
import { isMeterBill } from './bill-duplicates.js';

/** 抄表账单编号形如 MB-{合同编号}-{账期}-{抄表记录id}，取出末尾的抄表记录 id */
export function meterReadingIdFromBillNo(billNo: unknown): number | null {
  const s = String(billNo || '');
  if (!isMeterBill(s)) return null;
  const m = s.match(/-(\d+)$/);
  if (!m) return null;
  const id = Number(m[1]);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** 级联删除一张账单（调用前必须先通过 billDeleteBlockedReason 校验）；入参可以是模型实例或纯对象 */
export async function deleteBillCascade(bill: { id: number; billNo?: string }): Promise<void> {
  const billId = Number(bill.id);
  const readingId = meterReadingIdFromBillNo(bill.billNo);
  await sequelize.transaction(async (t: any) => {
    await BillItem.destroy({ where: { billId }, transaction: t });
    await DunningTask.destroy({ where: { billId }, transaction: t });
    if (readingId) {
      const reading: any = await MeterReading.findByPk(readingId, { transaction: t });
      if (reading && reading.billed === '已生成') {
        await reading.update({ billed: '未生成' }, { transaction: t });
      }
    }
    await Bill.destroy({ where: { id: billId }, transaction: t });
  });
}
