import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { DATABASE, openDB, transact } from "./storage";
import type { Deposit } from "./domain";

const row: Deposit = {
  id: "one",
  bank: "测试银行",
  name: "定存",
  principal: "10000.01",
  rate: "2.15",
  start: "2024-01-01",
  end: "2025-01-01",
  term: 12,
  unit: "months",
  agreedInterest: null,
  received: false,
  createdAt: "2024-01-01T00:00:00Z",
};
beforeEach(
  () =>
    new Promise<void>((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DATABASE);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    }),
);
describe("IndexedDB transactions", () => {
  it("首次为空，保存后重新打开仍保留，删除后确实移除", async () => {
    expect(await transact()).toEqual([]);
    await transact((rows) => [...rows, row]);
    expect(await transact()).toEqual([row]);
    await transact((rows) => rows.filter((r) => r.id !== row.id));
    expect(await transact()).toEqual([]);
  });
  it("并发标签页的新增互不覆盖", async () => {
    await Promise.all([
      transact((rows) => [...rows, row]),
      transact((rows) => [...rows, { ...row, id: "two" }]),
    ]);
    expect((await transact()).map((r) => r.id).sort()).toEqual(["one", "two"]);
  });
  it("编辑保存与领取标记可持久化", async () => {
    await transact(() => [row]);
    await transact((rows) => rows.map((r) => ({ ...r, received: true, name: "新名称" })));
    expect((await transact())[0]).toMatchObject({ received: true, name: "新名称" });
  });
  it("恢复中任一记录无效时事务回滚，保留原数据", async () => {
    await transact(() => [row]);
    await expect(transact(() => [row, { ...row, id: "two", principal: "-1" }])).rejects.toThrow();
    expect(await transact()).toEqual([row]);
  });
  it("异常本地数据导致读取报错，不被静默清空", async () => {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("data", "readwrite");
      tx.objectStore("data").put("broken", "deposits");
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    });
    await expect(transact()).rejects.toThrow("本地数据格式异常");
  });
});
