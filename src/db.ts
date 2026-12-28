import type { Project, Work } from "./types";

const DB_NAME = "augen";
const DB_VERSION = 1;

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("works")) db.createObjectStore("works", { keyPath: "id" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function txDone(tx: IDBTransaction) {
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function dbGetAllWorks() {
  const db = await openDb();
  const tx = db.transaction("works", "readonly");
  const request = tx.objectStore("works").getAll();
  const works = await new Promise<Work[]>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as Work[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return works;
}

export async function dbPutWork(work: Work) {
  const db = await openDb();
  const tx = db.transaction("works", "readwrite");
  tx.objectStore("works").put(work);
  await txDone(tx);
  db.close();
}

export async function dbDeleteWorks(ids: string[]) {
  const db = await openDb();
  const tx = db.transaction("works", "readwrite");
  const store = tx.objectStore("works");
  ids.forEach((id) => store.delete(id));
  await txDone(tx);
  db.close();
}

export async function dbGetProject() {
  const db = await openDb();
  const tx = db.transaction("meta", "readonly");
  const request = tx.objectStore("meta").get("project");
  const row = await new Promise<{ project?: Project } | undefined>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as { project?: Project } | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return row?.project ?? null;
}

export async function dbPutProject(project: Project) {
  const db = await openDb();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put({ id: "project", project });
  await txDone(tx);
  db.close();
}
