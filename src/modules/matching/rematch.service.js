import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { matchCandidates, matchRuns, tasks } from "@/lib/db/schema/tasks.js";
import {
  AUDIT_ACTIONS,
  recordAuditEvent,
} from "@/modules/audit/audit.service.js";
import { assertCustomerOwnsTask } from "@/modules/auth/authorization.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { createMatchRunForTask } from "./match-runs.service.js";

export const REMATCH_ELIGIBLE_TASK_STATUSES = Object.freeze([
  "published",
  "matching",
  "offers_received",
]);

export class RematchNotAllowedError extends Error {
  constructor(status) {
    super(`Rematching is not allowed while the task is ${status}.`);
    this.name = "RematchNotAllowedError";
    this.code = "REMATCH_NOT_ALLOWED";
    this.status = 409;
  }
}

function toMatchRun(run) {
  return {
    id: run.id,
    taskId: run.taskId,
    status: run.status,
    algorithmVersion: run.algorithmVersion,
    weights: run.weights,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
    createdAt: run.createdAt,
  };
}

function toMatchCandidate(row) {
  const score = Number(row.score);

  return {
    id: row.id,
    providerProfileId: row.providerProfileId,
    providerDisplayName: row.providerDisplayName,
    status: row.status,
    rank: row.rank,
    score: Number.isFinite(score) ? score : null,
    scoreBreakdown: row.scoreBreakdown,
    eligibilityDetails: row.eligibilityDetails,
    distanceMeters: row.distanceMeters,
    notifiedAt: row.notifiedAt,
  };
}

async function loadOwnedTask(database, taskId, userId) {
  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  assertCustomerOwnsTask(task, userId);

  return task;
}

export async function getTaskMatches(user, taskId, options = {}) {
  const { database = getDb() } = options;
  const task = await loadOwnedTask(database, taskId, user.id);

  const [run] = await database
    .select()
    .from(matchRuns)
    .where(eq(matchRuns.taskId, taskId))
    .orderBy(desc(matchRuns.createdAt))
    .limit(1);

  if (!run) {
    return {
      taskId,
      taskStatus: task.status,
      matchRun: null,
      candidates: [],
    };
  }

  const rows = await database
    .select({
      id: matchCandidates.id,
      providerProfileId: matchCandidates.providerProfileId,
      providerDisplayName: providerProfiles.displayName,
      status: matchCandidates.status,
      rank: matchCandidates.rank,
      score: matchCandidates.score,
      scoreBreakdown: matchCandidates.scoreBreakdown,
      eligibilityDetails: matchCandidates.eligibilityDetails,
      distanceMeters: matchCandidates.distanceMeters,
      notifiedAt: matchCandidates.notifiedAt,
    })
    .from(matchCandidates)
    .innerJoin(
      providerProfiles,
      eq(providerProfiles.id, matchCandidates.providerProfileId),
    )
    .where(eq(matchCandidates.matchRunId, run.id))
    .orderBy(asc(matchCandidates.rank));

  return {
    taskId,
    taskStatus: task.status,
    matchRun: toMatchRun(run),
    candidates: rows.map(toMatchCandidate),
  };
}

export async function rematchTask(user, taskId, options = {}) {
  const { database = getDb(), now = new Date(), weights } = options;
  const task = await loadOwnedTask(database, taskId, user.id);

  if (!REMATCH_ELIGIBLE_TASK_STATUSES.includes(task.status)) {
    throw new RematchNotAllowedError(task.status);
  }

  const result = await createMatchRunForTask(taskId, {
    database,
    now,
    weights,
  });

  await recordAuditEvent(
    {
      actorUserId: user.id,
      action: AUDIT_ACTIONS.TASK_REMATCH,
      entityType: "task",
      entityId: taskId,
      metadata: {
        matchRunId: result.matchRunId,
        fromStatus: task.status,
        candidateCount: result.candidateCount,
      },
    },
    { database, createdAt: now },
  );

  return {
    ...result,
    taskStatus: task.status === "published" ? "matching" : task.status,
  };
}
