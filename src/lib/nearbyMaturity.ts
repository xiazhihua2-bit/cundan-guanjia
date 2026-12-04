import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import type { DepositWithBank } from "../types";

dayjs.extend(customParseFormat);

/**
 * How far either side of a Maturity date the 附近到期 view reaches. Seven days
 * is one week: enough to notice clustering without turning the form into a
 * second calendar.
 */
export const NEARBY_WINDOW_DAYS = 7;

/** One calendar day holding the Deposits that mature on it. */
export interface NearbyMaturityDay {
  /** YYYY-MM-DD, the day itself. */
  date: string;
  /** Days from the target date. Negative before it, positive after. */
  daysFromTarget: number;
  isTargetDay: boolean;
  /** Largest first, so the biggest overlap is read first. */
  deposits: DepositWithBank[];
  amount: number;
  interest: number;
  count: number;
}

export interface NearbyMaturity {
  targetDate: string;
  windowStart: string;
  windowEnd: string;
  /** Only days that hold at least one Deposit, in calendar order. */
  days: NearbyMaturityDay[];
  count: number;
  totalAmount: number;
  totalInterest: number;
  sameDayCount: number;
  sameDayAmount: number;
  hasAny: boolean;
}

export interface NearbyMaturityOptions {
  /** The Deposit being edited, which must not count as its own neighbour. */
  excludeId?: string;
  windowDays?: number;
}

/**
 * A stored YYYY-MM-DD is a calendar day, not an instant. Parsing it strictly
 * keeps it from being read as UTC midnight and landing on the previous day west
 * of Greenwich. A timestamp is read leniently so it still lands on the right day.
 */
function calendarDay(value: string): dayjs.Dayjs {
  return value.length === 10 ? dayjs(value, "YYYY-MM-DD", true) : dayjs(value).startOf("day");
}

function emptyResult(targetDate: string): NearbyMaturity {
  return {
    targetDate,
    windowStart: targetDate,
    windowEnd: targetDate,
    days: [],
    count: 0,
    totalAmount: 0,
    totalInterest: 0,
    sameDayCount: 0,
    sameDayAmount: 0,
    hasAny: false,
  };
}

/**
 * The Deposits maturing within ±`windowDays` of `targetDate`, grouped by day.
 * The target date's own Deposits are included; the Deposit identified by
 * `excludeId` never is. Callers hand over the raw list and get back everything
 * the 附近到期 summary and popup need.
 */
export function buildNearbyMaturity(
  deposits: DepositWithBank[],
  targetDate: string,
  options: NearbyMaturityOptions = {},
): NearbyMaturity {
  const target = calendarDay(targetDate);
  if (!target.isValid()) return emptyResult(targetDate);

  const windowDays = options.windowDays ?? NEARBY_WINDOW_DAYS;
  const windowStart = target.subtract(windowDays, "day");
  const windowEnd = target.add(windowDays, "day");

  const byDate = new Map<string, DepositWithBank[]>();
  deposits.forEach((deposit) => {
    if (options.excludeId && deposit.id === options.excludeId) return;
    const end = calendarDay(deposit.end_date);
    if (!end.isValid()) return;
    if (end.isBefore(windowStart, "day") || end.isAfter(windowEnd, "day")) return;

    const key = end.format("YYYY-MM-DD");
    const existing = byDate.get(key);
    if (existing) existing.push(deposit);
    else byDate.set(key, [deposit]);
  });

  const days: NearbyMaturityDay[] = Array.from(byDate, ([date, rows]) => {
    const sorted = [...rows].sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
    return {
      date,
      daysFromTarget: calendarDay(date).diff(target, "day"),
      isTargetDay: calendarDay(date).isSame(target, "day"),
      deposits: sorted,
      amount: sorted.reduce((sum, deposit) => sum + deposit.amount, 0),
      interest: sorted.reduce((sum, deposit) => sum + deposit.interest, 0),
      count: sorted.length,
    };
  }).sort((a, b) => a.date.localeCompare(b.date));

  const targetDay = days.find((day) => day.isTargetDay);

  return {
    targetDate: target.format("YYYY-MM-DD"),
    windowStart: windowStart.format("YYYY-MM-DD"),
    windowEnd: windowEnd.format("YYYY-MM-DD"),
    days,
    count: days.reduce((sum, day) => sum + day.count, 0),
    totalAmount: days.reduce((sum, day) => sum + day.amount, 0),
    totalInterest: days.reduce((sum, day) => sum + day.interest, 0),
    sameDayCount: targetDay?.count ?? 0,
    sameDayAmount: targetDay?.amount ?? 0,
    hasAny: days.length > 0,
  };
}
