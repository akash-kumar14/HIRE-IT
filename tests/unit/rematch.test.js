import { describe, expect, it } from "vitest";
import { providerAvailability } from "@/lib/db/schema/bookings.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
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
  offers,
  taskAssignments,
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { auditLogs } from "@/lib/db/schema/users.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import { AUDIT_ACTIONS } from "@/modules/audit/audit.service.js";
import { MatchRunHasActiveOffersError } from "@/modules/matching/match-runs.service.js";
import {
  REMATCH_ELIGIBLE_TASK_STATUSES,
  RematchNotAllowedError,
  getTaskMatches,
  rematchTask,
} from "@/modules/matching/rematch.service.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";

const PRIMARY_SKILL_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const TASK_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_ONE = "44444444-4444-4444-8444-444444444444";
const PROVIDER_TWO = "55555555-5555-4555-8555-555555555555";
const RUN_ID = "66666666-6666-4666-8666-666666666666";
const OLDER_RUN_ID = "99999999-9999-4999-8999-999999999999";
const CUSTOMER = "77777777-7777-4777-8777-777777777777";
const OTHER_USER = "88888888-8888-4888-8888-888888888888";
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
          customerId: CUSTOMER,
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
    [offers, []],
  ]);
}

function buildMatchReadRows() {
  return new Map([
    [tasks, [{ id: TASK_ID, customerId: CUSTOMER, status: "matching" }]],
    [
      matchRuns,
      [
        {
          id: RUN_ID,
          taskId: TASK_ID,
          status: "completed",
          algorithmVersion: "v1",
          weights: { skillRelevance: 35 },
          startedAt: new Date("2026-12-05T00:00:00Z"),
          completedAt: new Date("2026-12-05T00:00:01Z"),
          createdAt: new Date("2026-12-05T00:00:00Z"),
        },
      ],
    ],
    [
      matchCandidates,
      [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          matchRunId: RUN_ID,
          providerProfileId: PROVIDER_ONE,
          providerDisplayName: "Provider 1",
          status: "notified",
          rank: 1,
          score: "92.50",
          scoreBreakdown: { skillRelevance: { score: 100 } },
          eligibilityDetails: { eligible: true },
          distanceMeters: 0,
          notifiedAt: new Date("2026-12-05T00:01:00Z"),
        },
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          matchRunId: RUN_ID,
          providerProfileId: PROVIDER_TWO,
          providerDisplayName: "Provider 2",
          status: "candidate",
          rank: 2,
          score: "71.00",
          scoreBreakdown: { skillRelevance: { score: 70 } },
          eligibilityDetails: { eligible: true },
          distanceMeters: 1200,
          notifiedAt: null,
        },
      ],
    ],
  ]);
}

describe("getTaskMatches", () => {
  it("returns the latest match run and candidates ordered by rank", async () => {
    const rows = buildMatchReadRows();
    rows.set(matchRuns, [
      ...rows.get(matchRuns),
      { id: OLDER_RUN_ID, taskId: TASK_ID, status: "completed" },
    ]);
    const { database } = createFakeDatabase(rows);

    const result = await getTaskMatches({ id: CUSTOMER }, TASK_ID, { database });

    expect(result.taskId).toBe(TASK_ID);
    expect(result.taskStatus).toBe("matching");
    expect(result.matchRun.id).toBe(RUN_ID);
    expect(result.matchRun.algorithmVersion).toBe("v1");
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0].rank).toBe(1);
    expect(result.candidates[0].providerDisplayName).toBe("Provider 1");
    expect(result.candidates[0].score).toBe(92.5);
    expect(result.candidates[0].distanceMeters).toBe(0);
    expect(result.candidates[1].score).toBe(71);
  });

  it("returns an empty candidate list when no run exists", async () => {
    const rows = buildMatchReadRows();
    rows.set(matchRuns, []);
    const { database } = createFakeDatabase(rows);

    const result = await getTaskMatches({ id: CUSTOMER }, TASK_ID, { database });

    expect(result.matchRun).toBeNull();
    expect(result.candidates).toEqual([]);
  });

  it("rejects users who do not own the task", async () => {
    const { database } = createFakeDatabase(buildMatchReadRows());

    await expect(
      getTaskMatches({ id: OTHER_USER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws when the task does not exist", async () => {
    const { database } = createFakeDatabase(new Map([[tasks, []]]));

    await expect(
      getTaskMatches({ id: CUSTOMER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });
});

describe("rematchTask", () => {
  it("starts a new match run for a published task and audits the actor", async () => {
    const { database, inserted, updates } = createFakeDatabase(
      buildMatchingRows({ taskStatus: "published" }),
    );

    const result = await rematchTask(
      { id: CUSTOMER },
      TASK_ID,
      { database, now: new Date("2026-12-05T00:00:00Z") },
    );

    expect(result.taskStatus).toBe("matching");
    expect(result.candidateCount).toBe(2);
    expect(inserted.get(matchRuns)).toHaveLength(1);
    expect(inserted.get(matchCandidates)).toHaveLength(2);
    expect(inserted.get(backgroundJobs)).toHaveLength(1);

    const taskUpdate = updates.find((update) => update.table === tasks);
    expect(taskUpdate.values.status).toBe("matching");

    const audit = inserted.get(auditLogs);
    const rematchAudit = audit.find(
      (event) => event.action === AUDIT_ACTIONS.TASK_REMATCH,
    );
    expect(rematchAudit.actorUserId).toBe(CUSTOMER);
    expect(rematchAudit.metadata.matchRunId).toBe(result.matchRunId);
    expect(rematchAudit.metadata.fromStatus).toBe("published");
    expect(rematchAudit.metadata.candidateCount).toBe(2);
  });

  it("re-runs matching for a task already in matching without a status write", async () => {
    const { database, inserted, updates } = createFakeDatabase(
      buildMatchingRows({ taskStatus: "matching" }),
    );

    await rematchTask({ id: CUSTOMER }, TASK_ID, { database });

    expect(updates.find((update) => update.table === tasks)).toBeUndefined();
    expect(inserted.get(matchCandidates)).toHaveLength(2);
  });

  it("rematches an offers_received task when no submitted offers are open", async () => {
    const rows = buildMatchingRows({ taskStatus: "offers_received" });
    rows.set(offers, []);
    const { database, inserted } = createFakeDatabase(rows);

    const result = await rematchTask({ id: CUSTOMER }, TASK_ID, { database });

    expect(result.taskStatus).toBe("offers_received");
    expect(inserted.get(matchCandidates)).toHaveLength(2);
  });

  it("rejects an offers_received rematch while a submitted offer is open", async () => {
    const rows = buildMatchingRows({ taskStatus: "offers_received" });
    rows.set(offers, [
      { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", taskId: TASK_ID, status: "submitted" },
    ]);
    const { database } = createFakeDatabase(rows);

    await expect(
      rematchTask({ id: CUSTOMER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(MatchRunHasActiveOffersError);
  });

  it("rejects tasks that are past the customer-control window", async () => {
    const { database } = createFakeDatabase(
      buildMatchingRows({ taskStatus: "assigned" }),
    );

    await expect(
      rematchTask({ id: CUSTOMER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(RematchNotAllowedError);
  });

  it("rejects users who do not own the task", async () => {
    const { database } = createFakeDatabase(buildMatchingRows());

    await expect(
      rematchTask({ id: OTHER_USER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws when the task does not exist", async () => {
    const { database } = createFakeDatabase(new Map([[tasks, []]]));

    await expect(
      rematchTask({ id: CUSTOMER }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });

  it("documents the allowed rematch statuses", () => {
    expect(REMATCH_ELIGIBLE_TASK_STATUSES).toEqual([
      "published",
      "matching",
      "offers_received",
    ]);
  });
});
