/** RMB deposit estimates. Dates are civil dates; money is integer fen. */
export interface Deposit {
  id: string;
  name: string;
  bank: string;
  principal: string;
  rate: string;
  start: string;
  end: string;
  term: number;
  unit: "months" | "days";
  agreedInterest: string | null;
  received: boolean;
  createdAt: string;
}
export const DAY = 86_400_000;
export function today(now = new Date()): string {
  return new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}
export function validDate(s: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    s >= "1900-01-01" &&
    s <= "2200-12-31" &&
    Number.isFinite(Date.parse(s)) &&
    new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s
  );
}
export function days(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}
export function plusDays(s: string, n: number): string {
  return new Date(Date.parse(`${s}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
export function endOfTerm(start: string, term: number, unit: Deposit["unit"]): string {
  if (
    !validDate(start) ||
    !Number.isInteger(term) ||
    term < 1 ||
    term > (unit === "months" ? 600 : 18262)
  )
    return "";
  if (unit === "days") return plusDays(start, term);
  const d = new Date(`${start}T00:00:00Z`);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + term + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + term, Math.min(last, d.getUTCDate())),
  )
    .toISOString()
    .slice(0, 10);
}
export function decimal(s: string, precision = 2): bigint {
  if (!new RegExp(`^\\d{1,12}(?:\\.\\d{1,${precision}})?$`).test(s))
    throw new Error(`请输入有效数字，最多 ${precision} 位小数`);
  const [whole, part = ""] = s.split(".");
  return BigInt(whole) * 10n ** BigInt(precision) + BigInt(part.padEnd(precision, "0"));
}
export function validateDeposit(value: unknown): Deposit {
  if (!value || typeof value !== "object") throw new Error("存单格式无效");
  const d = value as Deposit;
  if (typeof d.id !== "string" || !/^[a-zA-Z0-9-]{1,100}$/.test(d.id))
    throw new Error("存单编号无效");
  for (const k of ["name", "bank"] as const) {
    if (typeof d[k] !== "string" || !d[k].trim() || d[k].length > 80)
      throw new Error("请填写银行和存单名称（最多 80 字）");
  }
  if (
    typeof d.principal !== "string" ||
    decimal(d.principal) <= 0n ||
    decimal(d.principal) > 10_000_000_000_000n
  )
    throw new Error("本金应大于 0，且不超过 1000 亿元");
  if (typeof d.rate !== "string" || decimal(d.rate, 6) > 100_000_000n)
    throw new Error("年利率应在 0% 至 100% 之间");
  if (
    !validDate(d.start) ||
    !validDate(d.end) ||
    days(d.start, d.end) < 1 ||
    days(d.start, d.end) > 18263
  )
    throw new Error("到期日须晚于起息日，存期不超过 50 年");
  if (d.unit !== "months" && d.unit !== "days") throw new Error("存期单位无效");
  if (!endOfTerm(d.start, d.term, d.unit)) throw new Error("存期须为有效正整数");
  if (
    d.agreedInterest !== null &&
    (typeof d.agreedInterest !== "string" || decimal(d.agreedInterest) > 500_000_000_000_000n)
  )
    throw new Error("约定利息无效");
  if (
    typeof d.received !== "boolean" ||
    typeof d.createdAt !== "string" ||
    !Number.isFinite(Date.parse(d.createdAt))
  )
    throw new Error("存单状态或创建时间无效");
  // An edited maturity date must not silently retain an unrelated month-term estimate.
  if (
    d.agreedInterest === null &&
    d.unit === "months" &&
    endOfTerm(d.start, d.term, d.unit) !== d.end
  )
    throw new Error("修改到期日后，请填写银行约定利息，或使用按天存期");
  return {
    id: d.id,
    name: d.name.trim(),
    bank: d.bank.trim(),
    principal: d.principal,
    rate: d.rate,
    start: d.start,
    end: d.end,
    term: d.term,
    unit: d.unit,
    agreedInterest: d.agreedInterest,
    received: d.received,
    createdAt: d.createdAt,
  };
}
export interface Fraction {
  n: bigint;
  d: bigint;
}
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a);
export const zero = (): Fraction => ({ n: 0n, d: 1n });
export function add(a: Fraction, b: Fraction): Fraction {
  const g = gcd(a.d, b.d),
    n = a.n * (b.d / g) + b.n * (a.d / g),
    d = a.d * (b.d / g);
  const h = gcd(n, d);
  return { n: n / h, d: d / h };
}
export const rounded = (f: Fraction): bigint => (f.n * 2n + f.d) / (f.d * 2n);
export function interestFen(d: Deposit): bigint {
  if (d.agreedInterest !== null) return decimal(d.agreedInterest);
  const periods = BigInt(d.unit === "months" ? d.term : days(d.start, d.end));
  return rounded({
    n: decimal(d.principal) * decimal(d.rate, 6) * periods,
    d: 100_000_000n * (d.unit === "months" ? 12n : 365n),
  });
}
/** [from, to): maturity day excluded, exact fractions summed before display rounding. */
export function earned(d: Deposit, from: string, to: string): Fraction {
  const overlap = Math.max(0, days(from > d.start ? from : d.start, to < d.end ? to : d.end));
  return { n: interestFen(d) * BigInt(overlap), d: BigInt(days(d.start, d.end)) };
}
export function sumEarned(list: Deposit[], from: string, to: string): bigint {
  return rounded(list.reduce((s, d) => add(s, earned(d, from, to)), zero()));
}
export function monthBounds(date: string): [string, string] {
  const first = `${date.slice(0, 7)}-01`;
  return [first, endOfTerm(first, 1, "months")];
}
export function status(d: Deposit, date = today()): "待起息" | "存续中" | "到期待领取" | "已领取" {
  return d.start > date ? "待起息" : d.end > date ? "存续中" : d.received ? "已领取" : "到期待领取";
}
export function money(fen: bigint | number): string {
  const n = BigInt(fen),
    s = (n / 100n).toLocaleString("zh-CN");
  return `${s}.${String(n % 100n).padStart(2, "0")}`;
}
export function csv(list: Deposit[]): string {
  const quote = (v: unknown) => {
    const s = String(v);
    return `"${(/^[=+@\-\t\r]/.test(s) ? "'" : "") + s.replaceAll('"', '""')}"`;
  };
  return (
    "\uFEFF" +
    [
      [
        "存单名称",
        "银行",
        "本金（元）",
        "年利率（%）",
        "起息日",
        "到期日",
        "到期利息（元）",
        "状态",
      ],
      ...list.map((d) => [
        d.name,
        d.bank,
        d.principal,
        d.rate,
        d.start,
        d.end,
        `${interestFen(d) / 100n}.${String(interestFen(d) % 100n).padStart(2, "0")}`,
        status(d),
      ]),
    ]
      .map((row) => row.map(quote).join(","))
      .join("\r\n")
  );
}
