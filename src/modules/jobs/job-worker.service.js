import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db/client.js";
import { getEmailAdapter } from "@/infrastructure/email/index.js";
import {
  MATCH_NOTIFICATION_JOB_TYPE,
} from "@/modules/matching/match-runs.service.js";
import { notifyMatchCandidates } from "@/modules/matching/match-notifications.service.js";
import {
  EMAIL_SEND_JOB_TYPE,
  processEmailDelivery,
} from "@/modules/notifications/email-delivery.service.js";
import {
  claimNextJob,
  completeJob,
  failJob,
} from "./jobs.service.js";

function createDefaultHandlers({ emailAdapter }) {
  return {
    [EMAIL_SEND_JOB_TYPE]: (payload, context) =>
      processEmailDelivery(payload, {
        database: context.database,
        now: context.now,
        emailAdapter,
      }),
    [MATCH_NOTIFICATION_JOB_TYPE]: (payload, context) =>
      notifyMatchCandidates(payload, {
        database: context.database,
        now: context.now,
      }),
  };
}

export async function runBackgroundJobs(options = {}) {
  const {
    database = getDb(),
    max = 25,
    workerId = `jobs-${randomUUID()}`,
    leaseMs,
    retryDelayMs,
    now = () => new Date(),
    emailAdapter = getEmailAdapter(),
    handlers: extraHandlers = {},
  } = options;
  const handlers = {
    ...createDefaultHandlers({ emailAdapter }),
    ...extraHandlers,
  };
  const summary = {
    claimed: 0,
    succeeded: 0,
    retried: 0,
    dead: 0,
    unsupported: 0,
  };

  for (let index = 0; index < max; index += 1) {
    const job = await claimNextJob({
      database,
      workerId,
      leaseMs,
      now: now(),
    });

    if (!job) {
      break;
    }

    summary.claimed += 1;
    const handler = handlers[job.type];

    if (!handler) {
      summary.unsupported += 1;
      const failed = await failJob(
        job,
        new Error(`Unsupported job type: ${job.type}`),
        { database, retryDelayMs, now: now() },
      );

      if (failed?.status === "dead") {
        summary.dead += 1;
      } else {
        summary.retried += 1;
      }
      continue;
    }

    try {
      const result = await handler(job.payload, {
        job,
        database,
        now: now(),
        emailAdapter,
      });
      await completeJob(job.id, { database, result, now: now() });
      summary.succeeded += 1;
    } catch (error) {
      const failed = await failJob(job, error, {
        database,
        retryDelayMs,
        now: now(),
      });

      if (failed?.status === "dead") {
        summary.dead += 1;
      } else {
        summary.retried += 1;
      }
    }
  }

  return { workerId, ...summary };
}
