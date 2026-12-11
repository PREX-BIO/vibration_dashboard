import { describe, signals } from "./model";
import { original, storeRecord } from "./storage";
import type { Job, Reply } from "./worker";

self.onmessage = async ({
  data,
}: MessageEvent<{ ticket: number; job: Job }>) => {
  const { job, ticket } = data;
  let reply: Reply;
  try {
    if (job.type === "import") {
      const input: unknown = JSON.parse(await job.file.text());
      const meta = describe(input, job.file.name);
      await storeRecord(meta, job.file);
      reply = { ticket, result: meta.id };
    } else {
      const blob = await original(job.id);
      reply = {
        ticket,
        result: signals(JSON.parse(await blob.text()), job.duration),
      };
    }
  } catch (err) {
    reply = { ticket, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
