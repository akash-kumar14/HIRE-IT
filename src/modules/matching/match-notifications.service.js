import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { notifications } from "@/lib/db/schema/messaging.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import { matchCandidates, matchRuns, tasks } from "@/lib/db/schema/tasks.js";

export const MATCH_NOTIFICATION_BATCH_SIZE = 100;

export class MatchRunNotFoundError extends Error {
  constructor(matchRunId) {
    super(`Match run ${matchRunId} was not found.`);
    this.name = "MatchRunNotFoundError";
    this.code = "MATCH_RUN_NOT_FOUND";
    this.status = 404;
  }
}

function buildNotificationValues(candidateRows, { matchRunId, taskId, taskTitle, now }) {
  const body = taskTitle
    ? `A new task matches your skills: ${taskTitle}`
    : "A new task matches your skills.";

  return candidateRows.map((candidate) => ({
    userId: candidate.userId,
    taskId,
    type: "system",
    title: "New task opportunity",
    body,
    data: {
      kind: "task_opportunity",
      matchRunId,
      taskId,
      rank: candidate.rank,
      score: candidate.score,
      distanceMeters: candidate.distanceMeters ?? null,
    },
    createdAt: now,
  }));
}

export async function notifyMatchCandidates(input, options = {}) {
  const { matchRunId, taskId } = input ?? {};
  const { database = getDb(), now = new Date() } = options;

  const [run] = await database
    .select()
    .from(matchRuns)
    .where(eq(matchRuns.id, matchRunId))
    .limit(1);

  if (!run) {
    throw new MatchRunNotFoundError(matchRunId);
  }

  const resolvedTaskId = taskId ?? run.taskId;

  const [task] = await database
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(eq(tasks.id, resolvedTaskId))
    .limit(1);

  const candidateRows = await database
    .select({
      id: matchCandidates.id,
      providerProfileId: matchCandidates.providerProfileId,
      rank: matchCandidates.rank,
      score: matchCandidates.score,
      distanceMeters: matchCandidates.distanceMeters,
      userId: providerProfiles.userId,
    })
    .from(matchCandidates)
    .innerJoin(
      providerProfiles,
      eq(matchCandidates.providerProfileId, providerProfiles.id),
    )
    .where(
      and(
        eq(matchCandidates.matchRunId, matchRunId),
        eq(matchCandidates.status, "candidate"),
      ),
    );

  if (candidateRows.length === 0) {
    return { notified: 0, notificationIds: [] };
  }

  const notificationIds = [];
  let notified = 0;

  for (
    let offset = 0;
    offset < candidateRows.length;
    offset += MATCH_NOTIFICATION_BATCH_SIZE
  ) {
    const chunk = candidateRows.slice(
      offset,
      offset + MATCH_NOTIFICATION_BATCH_SIZE,
    );
    const values = buildNotificationValues(chunk, {
      matchRunId,
      taskId: resolvedTaskId,
      taskTitle: task?.title ?? null,
      now,
    });

    const result = await database.transaction(async (tx) => {
      const inserted = await tx
        .insert(notifications)
        .values(values)
        .returning({ id: notifications.id });

      await tx
        .update(matchCandidates)
        .set({ status: "notified", notifiedAt: now })
        .where(inArray(matchCandidates.id, chunk.map((candidate) => candidate.id)));

      return inserted;
    });

    notificationIds.push(...result.map((row) => row.id));
    notified += chunk.length;
  }

  return { notified, notificationIds };
}
