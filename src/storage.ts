import type { RecordInfo } from "./model";

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("vibration-dashboard", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("records", { keyPath: "id" });
        req.result.createObjectStore("files");
      };
      req.onerror = () => {
        opening = null;
        reject(req.error);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
    });
  return opening;
}
function value<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function committed(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error ?? new Error("보관함 저장이 취소되었습니다."));
  });
}
export async function listRecords(): Promise<RecordInfo[]> {
  const db = await database();
  return value(db.transaction("records").objectStore("records").getAll());
}
export async function original(id: string): Promise<File> {
  const db = await database();
  const file = await value(
    db.transaction("files").objectStore("files").get(id),
  );
  if (!file) throw new Error("원본 파일을 찾을 수 없습니다.");
  return file;
}
export async function storeRecord(meta: RecordInfo, file: File) {
  const db = await database();
  const tx = db.transaction(["records", "files"], "readwrite");
  const store = tx.objectStore("records");
  const previous = store.get(meta.id);
  previous.onsuccess = () => {
    store.put({ ...meta, alias: previous.result?.alias ?? "" });
    tx.objectStore("files").put(file, meta.id);
  };
  await committed(tx);
}
export async function renameDevice(id: string, alias: string) {
  const db = await database();
  const tx = db.transaction("records", "readwrite");
  const store = tx.objectStore("records");
  const req = store.get(id);
  req.onsuccess = () => {
    if (!req.result) {
      tx.abort();
      return;
    }
    store.put({ ...req.result, alias: alias.trim() });
  };
  await committed(tx);
}
