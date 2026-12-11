import type { Signals } from "./model";
import { readJob, type Job, type Reply, type Result } from "./readJob";

type Pending = {
  job: Job;
  resolve: (result: Result | PromiseLike<Result>) => void;
  reject: (error: Error) => void;
};
let worker: Worker | null = null;
let useMainThread = false;
let ticket = 0;
const pending = new Map<number, Pending>();

function continueOnMainThread(reason: unknown) {
  if (useMainThread) return;
  useMainThread = true;
  worker?.terminate();
  worker = null;
  console.warn("측정 파일을 메인 스레드에서 처리합니다.", reason);
  for (const task of pending.values()) task.resolve(readJob(task.job));
  pending.clear();
}

function createReader() {
  const reader = new Worker(new URL("./reader.worker.ts", import.meta.url), {
    type: "module",
  });
  reader.onmessage = ({ data }: MessageEvent<Reply>) => {
    const task = pending.get(data.ticket);
    pending.delete(data.ticket);
    if ("error" in data) task?.reject(new Error(data.error));
    else task?.resolve(data.result);
  };
  reader.onerror = (event) => {
    event.preventDefault();
    continueOnMainThread(event.message || "Worker 실행 오류");
  };
  reader.onmessageerror = () => continueOnMainThread("Worker 응답 수신 오류");
  return reader;
}

function request(job: Job): Promise<Result> {
  if (useMainThread) return readJob(job);
  const id = ++ticket;
  return new Promise((resolve, reject) => {
    pending.set(id, { job, resolve, reject });
    try {
      worker ??= createReader();
      worker.postMessage({ ticket: id, job });
    } catch (error) {
      continueOnMainThread(error);
    }
  });
}

export const importFile = (file: File, folderId: string | null) =>
  request({ type: "import", file, folderId }) as Promise<string>;
export const loadSignals = (id: string, duration: number) =>
  request({ type: "load", id, duration }) as Promise<Signals>;
