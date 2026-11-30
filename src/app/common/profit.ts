import type { ReportPeriod } from '../services/api';
import type { ChartPie } from '../shared/report-chart/report-chart';

/** A report period with the chickens it sold priced in. */
export type NetPeriod = ReportPeriod & { chicken_cost: number; net_profit: number };

const satang = (n: number) => Math.round(n * 100) / 100;

/** What is left once the chickens sold and the running expenses are both paid for. */
export const netOf = (profitBeforeChicken: number, chickenCost: number): number => satang(profitBeforeChicken - chickenCost);

/** The API sends how many chickens each period sold; unitCost is the same average cost the period totals use. */
export function withChickenCost(periods: ReportPeriod[], unitCost: number): NetPeriod[] {
  return periods.map((p) => {
    const chicken_cost = satang(p.chicken_sold * unitCost);
    return { ...p, chicken_cost, net_profit: netOf(p.profit, chicken_cost) };
  });
}

/** the ring of the whole range, which can also be opened one period at a time (newest first, quiet ones left out) */
export function salesRingByPeriod(
  title: (range: string) => string,
  range: string,
  periods: NetPeriod[],
  label: (period: NetPeriod, index: number) => string,
): ChartPie {
  const total = (pick: (p: NetPeriod) => number) => satang(periods.reduce((sum, p) => sum + Number(pick(p)), 0));
  const parts = periods
    .map((p, i) => ({ p, name: label(p, i) }))
    .filter(({ p }) => Number(p.sales_total) || p.chicken_cost || Number(p.expense_total))
    .sort((a, b) => b.p.period.localeCompare(a.p.period))
    .map(({ p, name }) => ({ label: name, pie: salesRing(title(name), Number(p.sales_total), p.chicken_cost, Number(p.expense_total)) }));
  return {
    ...salesRing(title(range), total((p) => p.sales_total), total((p) => p.chicken_cost), total((p) => p.expense_total)),
    // one period alone is the same as the whole: nothing to choose
    parts: parts.length > 1 ? parts : [],
  };
}

/** Where the sales money went. With a loss nothing is left over to draw, and the note says how much is missing. */
export function salesRing(title: string, sales: number, chickenCost: number, expenses: number): ChartPie {
  const kept = netOf(sales - expenses, chickenCost);
  return {
    title,
    palette: 'money',
    centerLabel: 'ยอดขาย',
    centerValue: sales,
    note: kept < 0 ? `ขาดทุน ฿ ${(-kept).toLocaleString('en-US')} ต้นทุนและค่าใช้จ่ายมากกว่ายอดขาย` : '',
    slices: sales || chickenCost || expenses
      ? [
          { label: 'ต้นทุนไก่', value: chickenCost },
          { label: 'ค่าใช้จ่าย', value: expenses },
          ...(kept < 0 ? [] : [{ label: 'กำไรที่เหลือ', value: kept }]),
        ]
      : [],
  };
}
