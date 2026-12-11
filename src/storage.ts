import type { Folder, RecordInfo } from "./model";

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("vibration-dashboard", 2);
      req.onupgradeneeded = (event) => {
        if (event.oldVersion < 1) {
          req.result.createObjectStore("records", { keyPath: "id" });
          req.result.createObjectStore("files");
        }
        req.result.createObjectStore("folders", { keyPath: "id" });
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
export interface Library {
  records: RecordInfo[];
  folders: Folder[];
}
export async function listLibrary(): Promise<Library> {
  const db = await database();
  const tx = db.transaction(["records", "folders"]);
  const [records, folders] = await Promise.all([
    value<RecordInfo[]>(tx.objectStore("records").getAll()),
    value<Folder[]>(tx.objectStore("folders").getAll()),
  ]);
  return { records, folders };
}
export async function original(id: string): Promise<File> {
  const db = await database();
  const file = await value(
    db.transaction("files").objectStore("files").get(id),
  );
  if (!file) throw new Error("원본 파일을 찾을 수 없습니다.");
  return file;
}
async function ensureFolder(tx: IDBTransaction, id: string | null) {
  if (id !== null && !(await value(tx.objectStore("folders").getKey(id))))
    throw new Error("대상 폴더를 찾을 수 없습니다.");
}
export async function storeRecord(
  meta: RecordInfo,
  file: File,
  target: string | null,
) {
  const db = await database();
  const tx = db.transaction(["records", "files", "folders"], "readwrite");
  const store = tx.objectStore("records");
  const previous: RecordInfo | undefined = await value(store.get(meta.id));
  if (!previous) await ensureFolder(tx, target);
  store.put({
    ...meta,
    alias: previous?.alias ?? "",
    folderId: previous ? (previous.folderId ?? null) : target,
  });
  tx.objectStore("files").put(file, meta.id);
  await committed(tx);
}
export async function moveRecord(id: string, folderId: string | null) {
  const db = await database(),
    tx = db.transaction(["folders", "records"], "readwrite");
  const store = tx.objectStore("records");
  const [record] = await Promise.all([
    value<RecordInfo | undefined>(store.get(id)),
    ensureFolder(tx, folderId),
  ]);
  if (!record) throw new Error("이동할 기록을 찾을 수 없습니다.");
  store.put({ ...record, folderId });
  await committed(tx);
}
export async function saveFolder(
  name: string,
  parentId: string | null,
  id?: string,
) {
  const cleaned = name.trim();
  if (!cleaned) throw new Error("폴더 이름을 입력해 주세요.");
  const db = await database(),
    tx = db.transaction("folders", "readwrite"),
    store = tx.objectStore("folders");
  const folders: Folder[] = await value(store.getAll());
  if (
    (id && !folders.some((f) => f.id === id)) ||
    (parentId && !folders.some((f) => f.id === parentId))
  )
    throw new Error("대상 폴더를 찾을 수 없습니다.");
  if (
    folders.some(
      (f) => f.id !== id && f.parentId === parentId && f.name === cleaned,
    )
  )
    throw new Error("이 위치에 같은 이름의 폴더가 있습니다.");
  const folder = { id: id ?? crypto.randomUUID(), parentId, name: cleaned };
  store.put(folder);
  await committed(tx);
  return folder.id;
}
export async function deleteFolder(id: string) {
  const db = await database(),
    tx = db.transaction(["folders", "records"], "readwrite");
  const folders = tx.objectStore("folders"),
    records = tx.objectStore("records");
  const [tree, items] = await Promise.all([
    value<Folder[]>(folders.getAll()),
    value<RecordInfo[]>(records.getAll()),
  ]);
  const removed = new Set<string>([id]);
  for (const parent of removed) {
    for (const f of tree) if (f.parentId === parent) removed.add(f.id);
  }
  for (const folderId of removed) folders.delete(folderId);
  for (const record of items)
    if (record.folderId && removed.has(record.folderId))
      records.put({ ...record, folderId: null });
  await committed(tx);
}
export async function deleteRecord(id: string): Promise<void> {
  const db = await database();
  const tx = db.transaction(["records", "files"], "readwrite");
  tx.objectStore("records").delete(id);
  tx.objectStore("files").delete(id);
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
