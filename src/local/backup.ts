import { validateDeposit } from "./domain";
import type { Deposit } from "./domain";
export interface Backup {
  app: "cundan-guanjia";
  version: 1;
  exportedAt: string;
  deposits: Deposit[];
}
export function makeBackup(deposits: Deposit[]): Backup {
  return { app: "cundan-guanjia", version: 1, exportedAt: new Date().toISOString(), deposits };
}
export function parseBackup(text: string): Backup {
  if (text.length > 10_000_000) throw new Error("备份文件超过 10 MB");
  let value: Backup;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("无法读取 JSON 备份文件");
  }
  if (
    !value ||
    value.app !== "cundan-guanjia" ||
    value.version !== 1 ||
    !Array.isArray(value.deposits)
  )
    throw new Error("请选择存单管家版本 1 的 JSON 备份");
  if (value.deposits.length > 10000) throw new Error("单次最多恢复 10000 张存单");
  if (typeof value.exportedAt !== "string" || !Number.isFinite(Date.parse(value.exportedAt)))
    throw new Error("备份时间无效");
  const deposits = value.deposits.map(validateDeposit);
  if (new Set(deposits.map((d) => d.id)).size !== deposits.length)
    throw new Error("备份中含重复存单编号，未导入任何数据");
  return { app: "cundan-guanjia", version: 1, exportedAt: value.exportedAt, deposits };
}
