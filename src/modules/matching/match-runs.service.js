import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import {
  matchCandidates,
  matchRuns,
  offers,
  tasks,
} from "@/lib/db/schema/tasks.js";
import {
  AUDIT_ACTIONS,
  recordAuditEvent,
} from "@/modules/audit/audit.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { rankEligibleProvidersForTask } from "./ranking.service.js";

export const MATCH_NOTIFICATION_JOB_TYPE = "matching.notify_candidates";
export const MATCH_RUN_ELIGIBLE_TASK_STATUSES = Object.freeze([
  "published",
  "matching",
  "offers_received",
]);

export class MatchRunNotAllowedError extends Error {
  constructor(status) {
    super(`A match run cannot start while the task is ${status}.`);
    this.name = "MatchRunNotAllowedError";
    this.code = "MATCH_RUN_NOT_ALLOWED";
    this.status = 409;
  }
}

export class MatchRunHasActiveOffersError extends Error {
  constructor() {
    super("A rematch is not allowed while submitted offers are still open.");
    this.name = "MatchRunHasActiveOffersError";
    this.code = "MATCH_RUN_HAS_ACTIVE_OFFERS";
    this.status = 409;
  }
}

function candidateDistanceMeters(candidate) {
  const distance = candidate.scoreBreakdown?.locationSuitability?.detail?.distanceMeters;

  return Number.isFinite(distance) ? Math.round(distance) : null;
}

function toCandidateRows(matchRunId, taskId, ranked, now) {
  return ranked.map((candidate) => ({
    matchRunId,
    taskId,
    providerProfileId: candidate.providerProfileId,
    status: "candidate",
    rank: candidate.rank,
    score: candidate.score,
    scoreBreakdown: candidate.scoreBreakdown,
    eligibilityDetails: {
      eligible: true,
      distanceMeters: candidate.scoreBreakdown?.locationSuitability?.detail?.distanceMeters ?? null,
    },
    distanceMeters: candidateDistanceMeters(candidate),
    createdAt: now,
  }));
}

export async function createMatchRunForTask(taskId, options = {}) {
  const { database = getDb(), now = new Date(), weights } = options;

  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  if (!MATCH_RUN_ELIGIBLE_TASK_STATUSES.includes(task.status)) {
    throw new MatchRunNotAllowedError(task.status);
  }

  if (task.status === "offers_received") {
    const [activeOffer] = await database
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.taskId, taskId), eq(offers.status, "submitted")))
      .limit(1);

    if (activeOffer) {
      throw new MatchRunHasActiveOffersError();
    }
  }

  const ranking = await rankEligibleProvidersForTask(taskId, {
    database,
    now,
    weights,
  });

  return database.transaction(async (tx) => {
    const [run] = await tx
      .insert(matchRuns)
      .values({
        taskId,
        status: "running",
        algorithmVersion: ranking.algorithmVersion,
        weights: ranking.weights,
        startedAt: now,
        createdAt: now,
      })
      .returning();

    const candidateRows = toCandidateRows(
      run.id,
      taskId,
      ranking.ranked,
      now,
    );

    if (candidateRows.length > 0) {
      await tx.insert(matchCandidates).values(candidateRows);
    }

    const [completedRun] = await tx
      .update(matchRuns)
      .set({ status: "completed", completedAt: now })
      .where(eq(matchRuns.id, run.id))
      .returning();

    let transitioned = false;

    if (task.status === "published") {
      const [updatedTask] = await tx
        .update(tasks)
        .set({ status: "matching" })
        .where(and(eq(tasks.id, taskId), eq(tasks.status, "published")))
        .returning();

      transitioned = Boolean(updatedTask);
    }

    await recordAuditEvent(
      {
        action: AUDIT_ACTIONS.TASK_MATCHING,
        entityType: "task",
        entityId: taskId,
        metadata: {
          matchRunId: run.id,
          algorithmVersion: ranking.algorithmVersion,
          candidateCount: candidateRows.length,
          fromStatus: task.status,
          toStatus: transitioned ? "matching" : task.status,
        },
      },
      { database: tx },
    );

    await tx
      .insert(backgroundJobs)
      .values({
        type: MATCH_NOTIFICATION_JOB_TYPE,
        payload: { matchRunId: run.id, taskId },
        idempotencyKey: `match_run:${run.id}`,
        availableAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    return {
      matchRunId: completedRun?.id ?? run.id,
      taskId,
      algorithmVersion: ranking.algorithmVersion,
      weights: ranking.weights,
      candidateCount: candidateRows.length,
      candidates: ranking.ranked.map((candidate) => ({
        providerProfileId: candidate.providerProfileId,
        displayName: candidate.displayName,
        rank: candidate.rank,
        score: candidate.score,
      })),
    };
  });
}
