import { and, asc, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";

export const DEFAULT_JOB_LEASE_MS = 60_000;
export const DEFAULT_JOB_MAX_ATTEMPTS = 5;
export const DEFAULT_JOB_RETRY_DELAY_MS = 30_000;
export const MAX_JOB_RETRY_DELAY_MS = 60 * 60 * 1000;

export function computeJobRetryDelay(attempts, {
  baseDelayMs = DEFAULT_JOB_RETRY_DELAY_MS,
  maxDelayMs = MAX_JOB_RETRY_DELAY_MS,
} = {}) {
  const exponent = Math.max(0, attempts - 1);
  const delay = baseDelayMs * 2 ** exponent;

  return Math.min(maxDelayMs, delay);
}

export function serializeJobError(error) {
  const status = error?.status ? ` (${error.status})` : "";
  const code = error?.code ? `${error.code}: ` : "";

  return `${code}${error?.name ?? "Error"}${status}`.slice(0, 500);
}

export async function enqueueJob(input, options = {}) {
  const { database = getDb(), now = new Date() } = options;
  const [job] = await database
    .insert(backgroundJobs)
    .values({
      type: input.type,
      payload: input.payload ?? {},
      maxAttempts: input.maxAttempts ?? DEFAULT_JOB_MAX_ATTEMPTS,
      priority: input.priority ?? 0,
      idempotencyKey: input.idempotencyKey ?? null,
      availableAt: input.availableAt ?? now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();

  return job ?? null;
}

export async function claimNextJob(options = {}) {
  const {
    database = getDb(),
    now = new Date(),
    workerId,
    leaseMs = DEFAULT_JOB_LEASE_MS,
  } = options;

  if (!workerId) {
    throw new Error("A worker ID is required to claim a job.");
  }

  return database.transaction(async (tx) => {
    const [next] = await tx
      .select()
      .from(backgroundJobs)
      .where(
        or(
          and(
            inArray(backgroundJobs.status, ["pending", "failed"]),
            lte(backgroundJobs.availableAt, now),
          ),
          and(
            inArray(backgroundJobs.status, ["claimed", "running"]),
            lte(backgroundJobs.leaseExpiresAt, now),
          ),
        ),
      )
      .orderBy(
        desc(backgroundJobs.priority),
        asc(backgroundJobs.availableAt),
        asc(backgroundJobs.createdAt),
      )
      .limit(1)
      .for("update", { skipLocked: true });

    if (!next) {
      return null;
    }

    const [claimed] = await tx
      .update(backgroundJobs)
      .set({
        status: "claimed",
        attempts: sql`${backgroundJobs.attempts} + 1`,
        claimedBy: workerId,
        leaseExpiresAt: new Date(now.getTime() + leaseMs),
        updatedAt: now,
      })
      .where(eq(backgroundJobs.id, next.id))
      .returning();

    return claimed ?? null;
  });
}

export async function completeJob(jobId, options = {}) {
  const { database = getDb(), now = new Date(), result = null } = options;
  const [completed] = await database
    .update(backgroundJobs)
    .set({
      status: "succeeded",
      result,
      lastError: null,
      leaseExpiresAt: null,
      completedAt: now,
      updatedAt: now,
    })
    .where(eq(backgroundJobs.id, jobId))
    .returning();

  return completed ?? null;
}

export async function failJob(job, error, options = {}) {
  const {
    database = getDb(),
    now = new Date(),
    retryDelayMs,
  } = options;
  const dead = job.attempts >= job.maxAttempts;
  const delay = retryDelayMs ?? computeJobRetryDelay(job.attempts);
  const [failed] = await database
    .update(backgroundJobs)
    .set({
      status: dead ? "dead" : "failed",
      availableAt: dead ? job.availableAt : new Date(now.getTime() + delay),
      leaseExpiresAt: null,
      lastError: serializeJobError(error),
      completedAt: dead ? now : null,
      updatedAt: now,
    })
    .where(eq(backgroundJobs.id, job.id))
    .returning();

  return failed ?? null;
}
