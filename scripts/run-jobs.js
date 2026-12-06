import "dotenv/config";
import { closeDb, getDb } from "../src/lib/db/client.js";
import { runBackgroundJobs } from "../src/modules/jobs/job-worker.service.js";

function parseMax(value) {
  const parsed = Number(value ?? 25);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
    throw new Error("JOBS_MAX must be an integer between 1 and 1000.");
  }

  return parsed;
}

async function main() {
  const summary = await runBackgroundJobs({
    database: getDb(),
    max: parseMax(process.env.JOBS_MAX),
  });

  process.stdout.write(`${JSON.stringify(summary)}\n`);
}

main()
  .catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
