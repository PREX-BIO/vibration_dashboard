import { readJob, type Job, type Reply } from "./readJob";

self.onmessage = async ({
  data: { job, ticket },
}: MessageEvent<{ ticket: number; job: Job }>) => {
  let reply: Reply;
  try {
    reply = { ticket, result: await readJob(job) };
  } catch (err) {
    reply = { ticket, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
