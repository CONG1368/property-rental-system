import { describe, it, expect } from 'vitest';
import {
  isMeterBill,
  billDeleteBlockedReason,
  findDuplicateBillGroups,
  planDuplicateCleanup,
  describeCleanupPlan,
} from '../src/services/bill-duplicates.js';
import { meterReadingIdFromBillNo } from '../src/services/bill-cleanup.js';

/**
 * 账单查重与删除规则（用户 2026-11-20 反馈：装机版账单列表出现重复账单、且无法删除）。
 * 纯函数，不连数据库。
 */

const bill = (id: number, contractId: number, period: string, status = '未缴', extra: any = {}) => ({
  id,
  contractId,
  period,
  billNo: 'BL-HT-' + contractId + '-' + period + (extra.suffix || ''),
  status,
  totalAmount: 1000,
  createdAt: extra.createdAt || '2026-11-01T00:00:00Z',
  contractNo: 'HT-' + contractId,
  tenantName: '租客' + contractId,
  propertyName: '房源' + contractId,
  ...extra,
});

describe('isMeterBill：抄表账单与租金账单是两类账', () => {
  it('MB- 前缀判为抄表账单，其余为租金账单', () => {
    expect(isMeterBill('MB-HT-1-2026-11-3')).toBe(true);
    expect(isMeterBill('mb-x')).toBe(true);
    expect(isMeterBill('BL-HT-1-2026-11')).toBe(false);
    expect(isMeterBill('')).toBe(false);
    expect(isMeterBill(null)).toBe(false);
  });
});

describe('billDeleteBlockedReason：以收款/开票为准，逾期不再卡死', () => {
  it('未缴、逾期的未收款账单可删', () => {
    expect(billDeleteBlockedReason({ status: '未缴' })).toBeNull();
    expect(billDeleteBlockedReason({ status: '逾期' })).toBeNull();
    expect(billDeleteBlockedReason({ status: '逾期', paymentCount: 0, invoiceCount: 0 })).toBeNull();
  });

  it('已缴 / 部分缴 / 有收款 / 已开票一律拦下并给出原因', () => {
    expect(billDeleteBlockedReason({ status: '已缴' })).toContain('收款');
    expect(billDeleteBlockedReason({ status: '部分缴' })).toContain('收款');
    expect(billDeleteBlockedReason({ status: '未缴', paymentCount: 1 })).toContain('收款记录');
    expect(billDeleteBlockedReason({ status: '逾期', invoiceCount: 1 })).toContain('开票');
  });

  it('未知状态不给删', () => {
    expect(billDeleteBlockedReason({ status: '作废中' })).toContain('不允许删除');
    expect(billDeleteBlockedReason({})).toContain('不允许删除');
  });
});

describe('findDuplicateBillGroups：同一合同同一账期的租金账单才算重复', () => {
  it('同合同同账期两张 → 一组；不同账期/不同合同不合并', () => {
    const groups = findDuplicateBillGroups([
      bill(1, 10, '2026-11'),
      bill(2, 10, '2026-11', '未缴', { suffix: '-M', createdAt: '2026-11-02T00:00:00Z' }),
      bill(3, 10, '2026-12'),
      bill(4, 11, '2026-11'),
    ]);
    expect(groups.length).toBe(1);
    expect(groups[0].bills.map((b) => b.id)).toEqual([1, 2]);   // 按创建时间升序
  });

  it('抄表账单不参与查重（同账期 MB- 与租金账单共存不算重复）', () => {
    const groups = findDuplicateBillGroups([
      bill(1, 10, '2026-11'),
      { ...bill(2, 10, '2026-11'), billNo: 'MB-HT-10-2026-11-7' },
    ]);
    expect(groups).toEqual([]);
  });

  it('三张以上同账期也归为一组；空数组安全返回', () => {
    const groups = findDuplicateBillGroups([
      bill(1, 10, '2026-11'),
      bill(2, 10, '2026-11', '未缴', { suffix: '-M' }),
      bill(3, 10, '2026-11', '逾期', { suffix: '-M2' }),
    ]);
    expect(groups[0].bills.length).toBe(3);
    expect(findDuplicateBillGroups([])).toEqual([]);
    expect(findDuplicateBillGroups(null as any)).toEqual([]);
  });
});

describe('planDuplicateCleanup：每组保留一张，有收款的保留、其余无收款的删除', () => {
  const groups = findDuplicateBillGroups([
    bill(1, 10, '2026-11'),
    bill(2, 10, '2026-11', '未缴', { suffix: '-M', createdAt: '2026-11-02T00:00:00Z' }),
    bill(3, 20, '2026-11'),
    bill(4, 20, '2026-11', '未缴', { suffix: '-M', createdAt: '2026-11-02T00:00:00Z' }),
  ]);

  it('没有收款：保留最早创建的，删除其余', () => {
    const { plans, removeCount } = planDuplicateCleanup(groups, new Set());
    expect(removeCount).toBe(2);
    expect(plans[0].keep?.id).toBe(1);
    expect(plans[0].remove.map((b) => b.id)).toEqual([2]);
    expect(plans[0].skippedReason).toBeUndefined();
  });

  it('其中一张有收款：保留有收款的那张，删无收款的', () => {
    const { plans } = planDuplicateCleanup(groups, new Set([2]));
    expect(plans[0].keep?.id).toBe(2);
    expect(plans[0].remove.map((b) => b.id)).toEqual([1]);
  });

  it('同组多张都有收款：整组跳过并给原因（自动清理不碰钱）', () => {
    const { plans, removeCount } = planDuplicateCleanup(groups, new Set([1, 2]));
    expect(removeCount).toBe(1);                       // 组 10 跳过，组 20 仍可清理一张
    expect(plans[0].remove).toEqual([]);
    expect(plans[0].skippedReason).toContain('收款记录');
    expect(plans[1].remove.map((b) => b.id)).toEqual([4]);
  });

  it('跳过组的说明文本＝原因，不再拼保留/删除清单', () => {
    const { plans } = planDuplicateCleanup(groups, new Set([1, 2]));
    expect(describeCleanupPlan(plans[0])).toContain('人工核对');
    expect(describeCleanupPlan(plans[0])).not.toContain('删除 BL-');
  });

  it('清理说明文本包含保留与删除的账单号', () => {
    const { plans } = planDuplicateCleanup(groups, new Set());
    expect(describeCleanupPlan(plans[0])).toContain('保留 BL-HT-10-2026-11');
    expect(describeCleanupPlan(plans[0])).toContain('BL-HT-10-2026-11-M');
  });
});

describe('meterReadingIdFromBillNo：删抄表账单时能定位抄表记录', () => {
  it('取末尾 id；非抄表账单返回 null', () => {
    expect(meterReadingIdFromBillNo('MB-HT-10-2026-11-37')).toBe(37);
    expect(meterReadingIdFromBillNo('BL-HT-10-2026-11')).toBeNull();
    expect(meterReadingIdFromBillNo('')).toBeNull();
  });
});
