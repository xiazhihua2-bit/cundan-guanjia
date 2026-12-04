import { endOfTerm, plusDays, today } from "./domain";
import type { Deposit } from "./domain";
export function demoDeposits(): Deposit[] {
  const date = today();
  return [
    {
      bank: "招商银行",
      name: "安心存 · 三年定期",
      principal: "200000",
      rate: "2.15",
      start: plusDays(date, -280),
      term: 36,
    },
    {
      bank: "工商银行",
      name: "家庭备用金",
      principal: "80000",
      rate: "1.65",
      start: plusDays(date, -160),
      term: 6,
    },
    {
      bank: "建设银行",
      name: "一年期整存整取",
      principal: "120000",
      rate: "1.80",
      start: plusDays(date, -90),
      term: 12,
    },
    {
      bank: "中国银行",
      name: "待领取的存单",
      principal: "50000",
      rate: "1.50",
      start: plusDays(date, -200),
      term: 6,
    },
  ].map((d) => ({
    ...d,
    id: crypto.randomUUID(),
    unit: "months",
    end: endOfTerm(d.start, d.term, "months"),
    agreedInterest: null,
    received: false,
    createdAt: new Date().toISOString(),
  }));
}
