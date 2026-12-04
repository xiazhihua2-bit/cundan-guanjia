import type { Deposit } from "./domain";
import { validateDeposit } from "./domain";
export const DATABASE = "cundan-guanjia-v1";
export function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("data");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("无法打开本地数据库，请检查浏览器存储权限"));
    request.onblocked = () => reject(new Error("请关闭其他存单管家标签页后重试"));
  });
}
/** Read/modify/write in one transaction, including concurrent browser tabs. */
export async function transact(update?: (rows: Deposit[]) => Deposit[]): Promise<Deposit[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("data", update ? "readwrite" : "readonly");
    const store = tx.objectStore("data"),
      req = store.get("deposits");
    let next: Deposit[] = [],
      failure: unknown;
    req.onsuccess = () => {
      try {
        if (req.result !== undefined && !Array.isArray(req.result))
          throw new Error("本地数据格式异常，请勿清除浏览器数据");
        const current = (req.result ?? []).map(validateDeposit);
        next = update ? update(current).map(validateDeposit) : current;
        if (update) store.put(next, "deposits");
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve(next);
    };
    tx.onabort = tx.onerror = () => {
      db.close();
      reject(failure ?? new Error("本地保存失败，可能存储空间不足；此次操作未保存"));
    };
  });
}
