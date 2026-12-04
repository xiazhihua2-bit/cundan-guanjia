import { describe, expect, it } from "vite-plus/test";
import {
  csv,
  endOfTerm,
  interestFen,
  money,
  status,
  sumEarned,
  today,
  validDate,
  validateDeposit,
} from "./domain";
import type { Deposit } from "./domain";
import { makeBackup, parseBackup } from "./backup";
const deposit = (patch: Partial<Deposit> = {}): Deposit => ({
  id: "test-1",
  name: "一年定期",
  bank: "银行",
  principal: "100000",
  rate: "2.15",
  start: "2024-01-01",
  end: "2025-01-01",
  term: 12,
  unit: "months",
  agreedInterest: null,
  received: false,
  createdAt: "2024-01-01T00:00:00.000Z",
  ...patch,
});
describe("人民币计息与自然日", () => {
  it("闰年整年仍按十二个月单利计算", () => expect(interestFen(deposit())).toBe(215000n));
  it("三年期、六个月与零利率", () => {
    expect(interestFen(deposit({ term: 36, end: "2027-01-01" }))).toBe(645000n);
    expect(interestFen(deposit({ term: 6, end: "2024-07-01" }))).toBe(107500n);
    expect(interestFen(deposit({ rate: "0" }))).toBe(0n);
  });
  it("按天期限使用365分母，保留精确小数并四舍五入", () => {
    expect(
      interestFen(deposit({ principal: "100000.01", unit: "days", term: 1, end: "2024-01-02" })),
    ).toBe(589n);
  });
  it("银行约定利息优先，含零元", () => {
    expect(interestFen(deposit({ agreedInterest: "1234.56" }))).toBe(123456n);
    expect(interestFen(deposit({ agreedInterest: "0" }))).toBe(0n);
  });
  it("月末和闰年期限不会溢到下个月", () => {
    expect(endOfTerm("2024-01-31", 1, "months")).toBe("2024-02-29");
    expect(endOfTerm("2023-01-31", 1, "months")).toBe("2023-02-28");
    expect(endOfTerm("2024-02-29", 12, "months")).toBe("2025-02-28");
    expect(endOfTerm("2024-02-28", 2, "days")).toBe("2024-03-01");
  });
  it("以北京时间切换日期，和执行机器时区无关", () => {
    expect(today(new Date("2026-12-04T15:59:59Z"))).toBe("2026-12-04");
    expect(today(new Date("2026-12-04T16:00:00Z"))).toBe("2026-12-05");
  });
  it("拒绝无效日期及不匹配的手改整月到期日", () => {
    expect(validDate("2025-02-29")).toBe(false);
    expect(validDate("2024-02-29")).toBe(true);
    expect(() => validateDeposit(deposit({ end: "2025-01-02" }))).toThrow("约定利息");
    expect(validateDeposit(deposit({ end: "2025-01-02", agreedInterest: "2150" })).end).toBe(
      "2025-01-02",
    );
  });
});
describe("区间分摊", () => {
  it("起息日计入，到期日排除，未起息及到期后不增长", () => {
    const d = deposit({ agreedInterest: "366" });
    expect(sumEarned([d], "2023-01-01", "2024-01-01")).toBe(0n);
    expect(sumEarned([d], "2024-01-01", "2024-01-02")).toBe(100n);
    expect(sumEarned([d], "2024-12-31", "2025-01-01")).toBe(100n);
    expect(sumEarned([d], "2025-01-01", "2025-01-02")).toBe(0n);
    expect(sumEarned([d], "1900-01-01", "2026-01-01")).toBe(36600n);
  });
  it("跨月、跨年区间按重叠天数统计", () => {
    expect(sumEarned([deposit({ agreedInterest: "366" })], "2024-02-01", "2024-03-01")).toBe(2900n);
    expect(sumEarned([deposit({ agreedInterest: "366" })], "2023-12-31", "2024-01-03")).toBe(200n);
  });
  it("多存单先汇总精确分数，再舍入到分", () => {
    const d = deposit({ agreedInterest: "0.01", end: "2024-01-04", unit: "days", term: 3 });
    expect(sumEarned([d], "2024-01-01", "2024-01-02")).toBe(0n);
    expect(sumEarned([d, { ...d, id: "test-2" }], "2024-01-01", "2024-01-02")).toBe(1n);
  });
  it("领取标记不改变历史收益，状态先判断实际到期日", () => {
    const d = deposit({ received: true });
    expect(status(d, "2024-01-01")).toBe("存续中");
    expect(status(d, "2025-01-01")).toBe("已领取");
    expect(status({ ...d, received: false }, "2025-01-01")).toBe("到期待领取");
    expect(sumEarned([d], d.start, d.end)).toBe(interestFen(d));
  });
});
describe("数据与备份边界", () => {
  it("完整备份往返无损，拒绝重复编号、未知版本和损坏文件", () => {
    expect(parseBackup(JSON.stringify(makeBackup([deposit()]))).deposits).toEqual([deposit()]);
    expect(() => parseBackup("[]")).toThrow();
    expect(() => parseBackup("{bad}")).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...makeBackup([]), version: 2 }))).toThrow();
    expect(() => parseBackup(JSON.stringify(makeBackup([deposit(), deposit()])))).toThrow("重复");
  });
  it("无效记录整份拒绝，不保留部分数据", () => {
    expect(() =>
      parseBackup(
        JSON.stringify(makeBackup([deposit(), deposit({ id: "test-2", principal: "-1" })])),
      ),
    ).toThrow();
    expect(() => validateDeposit(deposit({ principal: "1.001" }))).toThrow();
    expect(() => validateDeposit(deposit({ rate: "100.1" }))).toThrow();
    expect(() => validateDeposit(deposit({ unit: "days", term: 0 }))).toThrow();
    expect(() => validateDeposit(deposit({ end: "2024-01-01" }))).toThrow();
  });
  it("CSV安全转义和中文金额格式", () => {
    const s = csv([deposit({ name: '=HYPERLINK("x")' })]);
    expect(s).toContain("'=");
    expect(s).toContain('""x""');
    expect(money(12345678n)).toBe("123,456.78");
  });
});
