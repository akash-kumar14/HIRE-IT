import { describe, expect, it } from "vitest";
import { providerAvailability } from "@/lib/db/schema/bookings.js";
import {
  backgroundJobs,
} from "@/lib/db/schema/jobs.js";
import { notifications } from "@/lib/db/schema/messaging.js";
import {
  providerProfiles,
  providerServiceAreas,
  providerSkills,
  providerVerifications,
  skills,
} from "@/lib/db/schema/providers.js";
import { reviews } from "@/lib/db/schema/reviews.js";
import {
  matchCandidates,
  matchRuns,
  taskAssignments,
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { auditLogs } from "@/lib/db/schema/users.js";
import { AUDIT_ACTIONS } from "@/modules/audit/audit.service.js";
import {
  MATCH_NOTIFICATION_JOB_TYPE,
  MatchRunNotAllowedError,
  createMatchRunForTask,
} from "@/modules/matching/match-runs.service.js";
import {
  MatchRunNotFoundError,
  notifyMatchCandidates,
} from "@/modules/matching/match-notifications.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";

const PRIMARY_SKILL_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const TASK_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_ONE = "44444444-4444-4444-8444-444444444444";
const PROVIDER_TWO = "55555555-5555-4555-8555-555555555555";
const RUN_ID = "66666666-6666-4666-8666-666666666666";
const USER_ONE = "77777777-7777-4777-8777-777777777777";
const USER_TWO = "88888888-8888-4888-8888-888888888888";
const AGRA = { latitude: 27.1767, longitude: 78.0081 };

function thenable(rows, extra = {}) {
  return {
    ...extra,
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    catch: (reject) => Promise.resolve(rows).catch(reject),
  };
}

function createFakeDatabase(rowsByTable) {
  const inserted = new Map();
  const updates = [];
  let idCounter = 0;

  function nextId() {
    idCounter += 1;
    return `00000000-0000-4000-8000-${String(idCounter).padStart(12, "0")}`;
  }

  function recordInsert(table, values) {
    const rows = (Array.isArray(values) ? values : [values]).map((row) => ({
      id: row.id ?? nextId(),
      ...row,
    }));
    const list = inserted.get(table) ?? [];
    list.push(...rows);
    inserted.set(table, list);

    return rows;
  }

  const database = {
    select: () => ({
      from: (table) => {
        const tableRows = rowsByTable.get(table) ?? [];
        const builder = {
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          innerJoin: () => builder,
          then: (resolve, reject) =>
            Promise.resolve(tableRows).then(resolve, reject),
        };

        return builder;
      },
    }),
    insert: (table) => ({
      values: (values) => {
        const rows = recordInsert(table, values);

        return thenable(rows, {
          returning: () => Promise.resolve(rows),
          onConflictDoNothing: () => thenable(rows),
        });
      },
    }),
    update: (table) => ({
      set: (values) => ({
        where: () => {
          updates.push({ table, values });

          return thenable([{ ...values }], {
            returning: () => Promise.resolve([{ ...values }]),
          });
        },
      }),
    }),
    transaction: async (callback) => callback(database),
  };

  return { database, inserted, updates };
}

function buildMatchingRows({ taskStatus = "published" } = {}) {
  const providers = [PROVIDER_ONE, PROVIDER_TWO];
  const profiles = providers.map((id, index) => ({
    id,
    displayName: `Provider ${index + 1}`,
    status: "approved",
    isAvailable: true,
  }));
  const skillRows = providers.map((id, index) => ({
    providerProfileId: id,
    skillId: PRIMARY_SKILL_ID,
    yearsOfExperience: index === 0 ? 8 : 2,
    isPrimary: index === 0,
    categoryId: CATEGORY_ID,
  }));
  const areas = providers.map((id) => ({
    id: `${id.slice(0, -1)}9`,
    providerProfileId: id,
    latitude: String(AGRA.latitude),
    longitude: String(AGRA.longitude),
    radiusMeters: 5000,
  }));

  return new Map([
    [
      tasks,
      [
        {
          id: TASK_ID,
          title: "Fix kitchen sink",
          status: taskStatus,
          mode: "on_site",
          primarySkillId: PRIMARY_SKILL_ID,
          categoryId: CATEGORY_ID,
          budgetMinorUnits: 100000,
        },
      ],
    ],
    [taskRequirements, []],
    [
      taskLocations,
      [
        {
          taskId: TASK_ID,
          type: "service",
          isPrimary: true,
          latitude: String(AGRA.latitude),
          longitude: String(AGRA.longitude),
        },
      ],
    ],
    [providerProfiles, profiles],
    [providerSkills, skillRows],
    [providerVerifications, []],
    [providerServiceAreas, areas],
    [
      providerAvailability,
      providers.map((id) => ({ providerProfileId: id, isAvailable: true })),
    ],
    [
      reviews,
      providers.map((id, index) => ({
        providerProfileId: id,
        rating: index === 0 ? 5 : 3,
        status: "published",
      })),
    ],
    [
      taskAssignments,
      providers.map((id) => ({
        providerProfileId: id,
        agreedAmountMinorUnits: 100000,
        status: "completed",
      })),
    ],
    [skills, [{ id: PRIMARY_SKILL_ID, categoryId: CATEGORY_ID }]],
  ]);
}

describe("createMatchRunForTask", () => {
  it("persists a completed run, its ranked candidates, and a notification job", async () => {
    const { database, inserted, updates } =
      createFakeDatabase(buildMatchingRows());

    const result = await createMatchRunForTask(TASK_ID, { database });

    expect(result.candidateCount).toBe(2);
    expect(result.candidates.map((candidate) => candidate.rank)).toEqual([1, 2]);

    const runs = inserted.get(matchRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("running");
    expect(runs[0].taskId).toBe(TASK_ID);
    expect(result.matchRunId).toBe(runs[0].id);

    const runUpdate = updates.find((update) => update.table === matchRuns);
    expect(runUpdate.values.status).toBe("completed");
    expect(runUpdate.values.completedAt).toBeInstanceOf(Date);

    const candidates = inserted.get(matchCandidates);
    expect(candidates).toHaveLength(2);
    expect(candidates[0].status).toBe("candidate");
    expect(candidates[0].matchRunId).toBe(runs[0].id);
    expect(candidates[0].providerProfileId).toBe(PROVIDER_ONE);
    expect(candidates[0].rank).toBe(1);
    expect(candidates[0].distanceMeters).toBe(0);
    expect(candidates[0].scoreBreakdown).toHaveProperty("skillRelevance");

    const taskUpdate = updates.find((update) => update.table === tasks);
    expect(taskUpdate.values.status).toBe("matching");

    const jobs = inserted.get(backgroundJobs);
    expect(jobs).toHaveLength(1);
    expect(jobs[0].type).toBe(MATCH_NOTIFICATION_JOB_TYPE);
    expect(jobs[0].payload).toEqual({
      matchRunId: runs[0].id,
      taskId: TASK_ID,
    });
    expect(jobs[0].idempotencyKey).toBe(`match_run:${runs[0].id}`);

    const audit = inserted.get(auditLogs);
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe(AUDIT_ACTIONS.TASK_MATCHING);
    expect(audit[0].metadata.matchRunId).toBe(runs[0].id);
    expect(audit[0].metadata.candidateCount).toBe(2);
  });

  it("keeps an already matching task in matching without a status write", async () => {
    const { database, inserted, updates } = createFakeDatabase(
      buildMatchingRows({ taskStatus: "matching" }),
    );

    await createMatchRunForTask(TASK_ID, { database });

    expect(updates.find((update) => update.table === tasks)).toBeUndefined();
    expect(inserted.get(matchCandidates)).toHaveLength(2);
  });

  it("records a run without candidates when nobody is eligible", async () => {
    const rows = buildMatchingRows();
    rows.set(providerProfiles, []);
    rows.set(providerSkills, []);
    rows.set(providerServiceAreas, []);
    rows.set(providerAvailability, []);
    rows.set(reviews, []);
    rows.set(taskAssignments, []);
    const { database, inserted } = createFakeDatabase(rows);

    const result = await createMatchRunForTask(TASK_ID, { database });

    expect(result.candidateCount).toBe(0);
    expect(inserted.get(matchRuns)).toHaveLength(1);
    expect(inserted.get(matchCandidates)).toBeUndefined();
    expect(inserted.get(backgroundJobs)).toHaveLength(1);
  });

  it("rejects tasks that are not open for matching", async () => {
    const rows = new Map([
      [tasks, [{ id: TASK_ID, status: "draft" }]],
    ]);
    const { database } = createFakeDatabase(rows);

    await expect(createMatchRunForTask(TASK_ID, { database })).rejects.toBeInstanceOf(
      MatchRunNotAllowedError,
    );
  });

  it("throws when the task does not exist", async () => {
    const rows = new Map([[tasks, []]]);
    const { database } = createFakeDatabase(rows);

    await expect(createMatchRunForTask(TASK_ID, { database })).rejects.toBeInstanceOf(
      TaskNotFoundError,
    );
  });
});

function buildNotificationRows() {
  return new Map([
    [matchRuns, [{ id: RUN_ID, taskId: TASK_ID, status: "completed" }]],
    [tasks, [{ id: TASK_ID, title: "Fix kitchen sink" }]],
    [
      matchCandidates,
      [
        {
          id: "99999999-9999-4999-8999-999999999999",
          matchRunId: RUN_ID,
          providerProfileId: PROVIDER_ONE,
          rank: 1,
          score: "92.50",
          distanceMeters: 0,
          status: "candidate",
          userId: USER_ONE,
        },
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          matchRunId: RUN_ID,
          providerProfileId: PROVIDER_TWO,
          rank: 2,
          score: "71.00",
          distanceMeters: 1200,
          status: "candidate",
          userId: USER_TWO,
        },
      ],
    ],
  ]);
}

describe("notifyMatchCandidates", () => {
  it("creates one in-app notification per candidate and marks them notified", async () => {
    const { database, inserted, updates } = createFakeDatabase(
      buildNotificationRows(),
    );

    const result = await notifyMatchCandidates(
      { matchRunId: RUN_ID, taskId: TASK_ID },
      { database },
    );

    expect(result.notified).toBe(2);
    expect(result.notificationIds).toHaveLength(2);

    const rows = inserted.get(notifications);
    expect(rows).toHaveLength(2);
    expect(rows[0].userId).toBe(USER_ONE);
    expect(rows[0].taskId).toBe(TASK_ID);
    expect(rows[0].type).toBe("system");
    expect(rows[0].title).toBe("New task opportunity");
    expect(rows[0].body).toContain("Fix kitchen sink");
    expect(rows[0].data).toEqual({
      kind: "task_opportunity",
      matchRunId: RUN_ID,
      taskId: TASK_ID,
      rank: 1,
      score: "92.50",
      distanceMeters: 0,
    });

    const candidateUpdate = updates.find(
      (update) => update.table === matchCandidates,
    );
    expect(candidateUpdate.values.status).toBe("notified");
    expect(candidateUpdate.values.notifiedAt).toBeInstanceOf(Date);
  });

  it("does nothing when there are no remaining candidates", async () => {
    const rows = buildNotificationRows();
    rows.set(matchCandidates, []);
    const { database, inserted } = createFakeDatabase(rows);

    const result = await notifyMatchCandidates(
      { matchRunId: RUN_ID, taskId: TASK_ID },
      { database },
    );

    expect(result).toEqual({ notified: 0, notificationIds: [] });
    expect(inserted.get(notifications)).toBeUndefined();
  });

  it("throws when the match run does not exist", async () => {
    const { database } = createFakeDatabase(new Map([[matchRuns, []]]));

    await expect(
      notifyMatchCandidates({ matchRunId: RUN_ID, taskId: TASK_ID }, { database }),
    ).rejects.toBeInstanceOf(MatchRunNotFoundError);
  });
});
