/**
 * 账单查重与删除规则（用户 2026-11-20 反馈：装机版账单列表出现重复账单、且无法删除）
 *
 * 背景：
 *  - 自动生成（bill-generator）按「合同 + 账期」查重，本身幂等；
 *  - 但「手动创建账单」接口没有查重，同合同同账期可以点几次建几张，账单编号还带 -M 后缀，
 *    与自动生成的同账期账单并存 → 列表里出现「重复账单」；
 *  - 删除接口只允许「未缴」，重复账单一旦被催缴任务标成「逾期」，就再也删不掉。
 *
 * 这里只放纯函数（不碰数据库），路由层与 vitest 共用：
 *  - isMeterBill：抄表账单（MB- 前缀）与租金账单是两类账，同账期共存**不算**重复；
 *  - billDeleteBlockedReason：可删条件＝没有任何收款/开票记录，未缴与逾期的未收款账单都能删；
 *  - findDuplicateBillGroups：按「合同 + 账期」聚合出重复组；
 *  - planDuplicateCleanup：每组保留一张（优先有收款的，其次最早创建的），其余无收款的删掉。
 */

export interface BillLike {
  id: number;
  contractId: number;
  period: string;
  billNo: string;
  status?: string;
  totalAmount?: any;
  createdAt?: any;
  contractNo?: string;
  tenantName?: string;
  propertyName?: string;
}

export interface DuplicateGroup {
  contractId: number;
  period: string;
  bills: BillLike[];
}

export interface CleanupGroupPlan {
  contractId: number;
  period: string;
  keep: BillLike | null;
  remove: BillLike[];
  skippedReason?: string;
}

/** 抄表账单（账单编号 MB- 前缀）；与租金账单同账期并存是两类账，不参与查重 */
export function isMeterBill(billNo: unknown): boolean {
  return /^MB-/i.test(String(billNo || ''));
}

/**
 * 账单删除拦截原因，返回 null 表示可删。
 * 规则：只要存在收款记录或已开票就不允许删除（已缴/部分缴必然属于此类），
 * 「未缴」「逾期」的未收款账单允许删除——这样重复账单不会因为被催缴标成逾期而卡死。
 */
export function billDeleteBlockedReason(input: {
  status?: string;
  paymentCount?: number;
  invoiceCount?: number;
}): string | null {
  const status = String(input.status || '');
  if (Number(input.paymentCount || 0) > 0) return '该账单已有收款记录，不能删除（如需作废请先处理收款）';
  if (Number(input.invoiceCount || 0) > 0) return '该账单已开票，不能删除（请先作废发票）';
  if (status === '已缴' || status === '部分缴') return '该账单已收款，不能删除（如需作废请先处理收款）';
  if (status !== '未缴' && status !== '逾期') return '状态「' + (status || '未知') + '」的账单不允许删除';
  return null;
}

function timeOf(v: any): number {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
}

/** 同组内稳定排序：先按创建时间、再按 id 升序（最早创建的那张在前） */
function sortByCreatedThenId(a: BillLike, b: BillLike): number {
  return (timeOf(a.createdAt) - timeOf(b.createdAt)) || (Number(a.id) - Number(b.id));
}

/**
 * 找出「同一合同 + 同一账期」出现多张租金账单的重复组。
 * 抄表账单（MB-）不参与；入参会被排序（组内按创建时间升序），不改动原数组元素。
 */
export function findDuplicateBillGroups(bills: BillLike[]): DuplicateGroup[] {
  const map = new Map<string, BillLike[]>();
  for (const b of bills || []) {
    if (!b || isMeterBill(b.billNo)) continue;
    const key = String(b.contractId) + '|' + String(b.period || '');
    const arr = map.get(key);
    if (arr) arr.push(b); else map.set(key, [b]);
  }
  const groups: DuplicateGroup[] = [];
  for (const arr of map.values()) {
    if (arr.length < 2) continue;
    const sorted = [...arr].sort(sortByCreatedThenId);
    groups.push({ contractId: Number(sorted[0].contractId), period: String(sorted[0].period), bills: sorted });
  }
  groups.sort((a, b) => (a.contractId - b.contractId) || String(a.period).localeCompare(String(b.period)));
  return groups;
}

/**
 * 生成清理计划：
 *  - 本组只有一张有收款记录 → 保留它，删除其余**没有收款**的重复账单；
 *  - 本组一张收款都没有 → 保留最早创建的那张，删除其余；
 *  - 本组有两张及以上有收款记录 → 整组跳过并给出原因（自动清理不能碰钱）。
 */
export function planDuplicateCleanup(
  groups: DuplicateGroup[],
  paidBillIds: Set<number>,
): { plans: CleanupGroupPlan[]; removeCount: number } {
  const plans: CleanupGroupPlan[] = [];
  let removeCount = 0;
  for (const g of groups) {
    const bills = [...g.bills].sort(sortByCreatedThenId);
    const paid = bills.filter((b) => paidBillIds.has(Number(b.id)));
    const plan: CleanupGroupPlan = { contractId: g.contractId, period: g.period, keep: null, remove: [] };
    if (paid.length >= 2) {
      plan.skippedReason = '本组有 ' + paid.length + ' 张账单存在收款记录，需人工核对后处理';
      plans.push(plan);
      continue;
    }
    const keep = paid[0] || bills[0];
    plan.keep = keep;
    plan.remove = bills.filter((b) => b !== keep && !paidBillIds.has(Number(b.id)));
    if (plan.remove.length === 0) {
      plan.skippedReason = '多余的账单存在收款记录，需人工核对后处理';
      plans.push(plan);
      continue;
    }
    removeCount += plan.remove.length;
    plans.push(plan);
  }
  return { plans, removeCount };
}

/** 清理预览文本（前端/日志共用）：保留哪张、删哪几张 */
export function describeCleanupPlan(plan: CleanupGroupPlan): string {
  if (plan.skippedReason) return plan.skippedReason;
  const keepNo = plan.keep ? plan.keep.billNo : '-';
  return '保留 ' + keepNo + '，删除 ' + plan.remove.map((b) => b.billNo).join('、');
}
