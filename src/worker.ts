import type { Signals } from "./model";

export type Job =
  | { type: "import"; file: File }
  | { type: "load"; id: string; duration: number };
export type Reply =
  | { ticket: number; result: string | Signals }
  | { ticket: number; error: string };
type Pending = {
  resolve: (result: string | Signals) => void;
  reject: (e: Error) => void;
};
let worker: Worker | null = null,
  ticket = 0;
const pending = new Map<number, Pending>();
function request(job: Job): Promise<string | Signals> {
  if (!worker) {
    worker = new Worker(new URL("./reader.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const task = pending.get(data.ticket);
      pending.delete(data.ticket);
      if ("error" in data) task?.reject(new Error(data.error));
      else task?.resolve(data.result);
    };
    worker.onerror = () => {
      for (const task of pending.values())
        task.reject(new Error("파일 읽기를 다시 시도해 주세요."));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  const id = ++ticket;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ ticket: id, job });
  });
}
export const importFile = (file: File) =>
  request({ type: "import", file }) as Promise<string>;
export const loadSignals = (id: string, duration: number) =>
  request({ type: "load", id, duration }) as Promise<Signals>;
