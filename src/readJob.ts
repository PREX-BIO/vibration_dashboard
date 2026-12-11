import { describe, signals, type Signals } from "./model";
import { original, storeRecord } from "./storage";

export type Job =
  | { type: "import"; file: File; folderId: string | null }
  | { type: "load"; id: string; duration: number };
export type Result = string | Signals;
export type Reply =
  { ticket: number; result: Result } | { ticket: number; error: string };

export async function readJob(job: Job): Promise<Result> {
  if (job.type === "import") {
    const input: unknown = JSON.parse(await job.file.text());
    const meta = describe(input, job.file.name);
    await storeRecord(meta, job.file, job.folderId);
    return meta.id;
  }
  const file = await original(job.id);
  return signals(JSON.parse(await file.text()), job.duration);
}
