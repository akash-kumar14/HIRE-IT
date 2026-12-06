import { describe, expect, it } from "vitest";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  MAX_JOB_RETRY_DELAY_MS,
  computeJobRetryDelay,
  failJob,
  serializeJobError,
} from "@/modules/jobs/jobs.service.js";

function createFailDatabase() {
  const updates = [];
  const database = {
    update: (table) => ({
      set: (values) => {
        updates.push({ table, values });

        return {
          where: () => ({
            returning: () =>
              Promise.resolve([
                {
                  id: "job-1",
                  ...values,
                },
              ]),
          }),
        };
      },
    }),
  };

  return { database, updates };
}

describe("job retry policy", () => {
  it("backs off exponentially and caps the delay", () => {
    expect(computeJobRetryDelay(1)).toBe(30_000);
    expect(computeJobRetryDelay(2)).toBe(60_000);
    expect(computeJobRetryDelay(3)).toBe(120_000);
    expect(computeJobRetryDelay(20)).toBe(MAX_JOB_RETRY_DELAY_MS);
  });

  it("sanitizes stored errors to a code and status", () => {
    const error = new Error("Sensitive provider detail");
    error.code = "PROVIDER_REJECTED";
    error.status = 422;

    expect(serializeJobError(error)).toBe(
      "PROVIDER_REJECTED: Error (422)",
    );
  });

  it("requeues failed jobs until max attempts", async () => {
    const { database, updates } = createFailDatabase();
    const now = new Date("2026-12-06T10:00:00Z");
    const failed = await failJob(
      {
        id: "job-1",
        attempts: 2,
        maxAttempts: 5,
        availableAt: now,
      },
      new Error("boom"),
      { database, now },
    );

    expect(failed.status).toBe("failed");
    expect(failed.lastError).toBe("Error");
    expect(failed.completedAt).toBeNull();
    expect(updates[0].table).toBe(backgroundJobs);
    expect(failed.availableAt).toEqual(new Date("2026-12-06T10:01:00Z"));
  });

  it("marks jobs dead after the final attempt", async () => {
    const { database } = createFailDatabase();
    const now = new Date("2026-12-06T10:00:00Z");
    const failed = await failJob(
      {
        id: "job-1",
        attempts: 5,
        maxAttempts: 5,
        availableAt: now,
      },
      new Error("boom"),
      { database, now },
    );

    expect(failed.status).toBe("dead");
    expect(failed.completedAt).toEqual(now);
  });
});
