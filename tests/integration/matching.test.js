import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db/client.js";
import { backgroundJobs } from "@/lib/db/schema/jobs.js";
import { idempotencyRecords } from "@/lib/db/schema/payments.js";
import {
  providerProfiles,
  providerServiceAreas,
  providerSkills,
  providerVerifications,
  serviceCategories,
  skills,
  verificationRequirements,
} from "@/lib/db/schema/providers.js";
import {
  matchCandidates,
  matchRuns,
  offers,
  taskAssignments,
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { auditLogs, users } from "@/lib/db/schema/users.js";
import { findEligibleProvidersForTask } from "@/modules/matching/eligibility.service.js";
import { ELIGIBILITY_REASON } from "@/modules/matching/eligibility.js";
import { createMatchRunForTask } from "@/modules/matching/match-runs.service.js";
import { getTaskMatches } from "@/modules/matching/rematch.service.js";
import { acceptOffer } from "@/modules/offers/offer-selection.service.js";
import { deleteNotificationsForTasks } from "./notification-cleanup.js";

const databaseUrl = process.env.DATABASE_URL;
const AGRA = { latitude: 27.1767, longitude: 78.0081 };
const DELHI = { latitude: 28.6139, longitude: 77.209 };
const PAST = new Date("2020-01-01T00:00:00.000Z");
const FUTURE = new Date("2099-01-01T00:00:00.000Z");

const userIds = [];
const profileIds = [];
const taskIds = [];
const skillIds = [];
const categoryIds = [];
const requirementIds = [];
const offerIds = [];
const idempotencyKeys = [];
let traceRunId = null;

function areaValues(profileId, point) {
  return {
    providerProfileId: profileId,
    label: "Service area",
    latitude: String(point.latitude),
    longitude: String(point.longitude),
    radiusMeters: 5000,
    isPrimary: true,
  };
}

async function createUser(label) {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `m58-${label}-${randomUUID()}@example.com`,
      passwordHash: "integration-test-not-a-real-hash",
      fullName: `M5.8 ${label}`,
    })
    .returning();

  userIds.push(user.id);

  return user;
}

async function createProvider(label, { status = "approved", skillId } = {}) {
  const user = await createUser(label);
  const [profile] = await getDb()
    .insert(providerProfiles)
    .values({
      userId: user.id,
      displayName: `Provider ${label}`,
      status,
      isAvailable: true,
      submittedAt: PAST,
      approvedAt: status === "approved" ? PAST : null,
    })
    .returning();

  profileIds.push(profile.id);

  if (skillId) {
    await getDb().insert(providerSkills).values({
      providerProfileId: profile.id,
      skillId,
      yearsOfExperience: 5,
      isPrimary: true,
    });
  }

  return profile;
}

async function addVerification(profileId, status, expiresAt) {
  await getDb().insert(providerVerifications).values({
    providerProfileId: profileId,
    requirementId: requirementIds[0],
    status,
    verifiedAt: PAST,
    reviewedAt: PAST,
    expiresAt,
    documentObjectKey: `verification-documents/${profileId}/private.pdf`,
  });
}

async function createTask(label, { mode, status }) {
  const [task] = await getDb()
    .insert(tasks)
    .values({
      customerId: userIds[0],
      title: `M5.8 ${label}`,
      originalDescription: `Integration task for ${label}`,
      categoryId: categoryIds[0],
      primarySkillId: skillIds[0],
      status,
      mode,
      budgetMinorUnits: 100000,
      publishedAt: PAST,
    })
    .returning();

  taskIds.push(task.id);

  return task;
}

describe.skipIf(!databaseUrl)("M5 matching acceptance", () => {
  let customer;
  let eligibleOnSite;
  let outOfArea;
  let missingSkill;
  let expiredQualification;
  let pendingProvider;
  let remoteNoArea;
  let remoteOutOfArea;
  let onSiteTask;
  let remoteTask;
  let concurrencyTask;
  let firstOffer;
  let secondOffer;

  beforeAll(async () => {
    customer = await createUser("customer");
    const [category] = await getDb()
      .insert(serviceCategories)
      .values({
        name: `M5.8 Category ${randomUUID()}`,
        slug: `m58-${randomUUID()}`,
      })
      .returning();
    categoryIds.push(category.id);

    const [skill] = await getDb()
      .insert(skills)
      .values({
        categoryId: category.id,
        name: `M5.8 Skill ${randomUUID()}`,
        slug: `m58-skill-${randomUUID()}`,
      })
      .returning();
    skillIds.push(skill.id);

    const [requirement] = await getDb()
      .insert(verificationRequirements)
      .values({
        categoryId: category.id,
        name: `M5.8 Requirement ${randomUUID()}`,
        isRequired: true,
      })
      .returning();
    requirementIds.push(requirement.id);

    eligibleOnSite = await createProvider("eligible", { skillId: skill.id });
    outOfArea = await createProvider("out-of-area", { skillId: skill.id });
    missingSkill = await createProvider("missing-skill");
    expiredQualification = await createProvider("expired", {
      skillId: skill.id,
    });
    pendingProvider = await createProvider("pending", {
      status: "pending",
      skillId: skill.id,
    });
    remoteNoArea = await createProvider("remote-no-area", {
      skillId: skill.id,
    });
    remoteOutOfArea = await createProvider("remote-out-of-area", {
      skillId: skill.id,
    });

    await addVerification(eligibleOnSite.id, "approved", FUTURE);
    await addVerification(outOfArea.id, "approved", FUTURE);
    await addVerification(missingSkill.id, "approved", FUTURE);
    await addVerification(expiredQualification.id, "approved", PAST);
    await addVerification(pendingProvider.id, "approved", FUTURE);
    await addVerification(remoteNoArea.id, "approved", FUTURE);
    await addVerification(remoteOutOfArea.id, "approved", FUTURE);

    await getDb().insert(providerServiceAreas).values([
      areaValues(eligibleOnSite.id, AGRA),
      areaValues(outOfArea.id, DELHI),
      areaValues(missingSkill.id, AGRA),
      areaValues(expiredQualification.id, AGRA),
      areaValues(pendingProvider.id, AGRA),
      areaValues(remoteOutOfArea.id, DELHI),
    ]);

    onSiteTask = await createTask("on-site", {
      mode: "on_site",
      status: "matching",
    });
    await getDb().insert(taskRequirements).values({
      taskId: onSiteTask.id,
      type: "qualification",
      verificationRequirementId: requirement.id,
      description: "Valid trade license",
      isRequired: true,
    });
    await getDb().insert(taskLocations).values({
      taskId: onSiteTask.id,
      type: "service",
      addressLine1: "Agra test address",
      city: "Agra",
      latitude: String(AGRA.latitude),
      longitude: String(AGRA.longitude),
      isPrimary: true,
    });

    remoteTask = await createTask("remote", {
      mode: "remote",
      status: "matching",
    });
    concurrencyTask = await createTask("concurrency", {
      mode: "remote",
      status: "offers_received",
    });

    const insertedOffers = await getDb()
      .insert(offers)
      .values([
        {
          taskId: concurrencyTask.id,
          providerProfileId: eligibleOnSite.id,
          amountMinorUnits: 90000,
        },
        {
          taskId: concurrencyTask.id,
          providerProfileId: remoteNoArea.id,
          amountMinorUnits: 95000,
        },
      ])
      .returning();
    firstOffer = insertedOffers[0];
    secondOffer = insertedOffers[1];
    offerIds.push(firstOffer.id, secondOffer.id);
  }, 60_000);

  afterAll(async () => {
    if (idempotencyKeys.length > 0) {
      await getDb()
        .delete(idempotencyRecords)
        .where(inArray(idempotencyRecords.idempotencyKey, idempotencyKeys));
    }
    if (taskIds.length > 0) {
      await getDb()
        .delete(taskAssignments)
        .where(inArray(taskAssignments.taskId, taskIds));
      await getDb().delete(offers).where(inArray(offers.taskId, taskIds));
      await getDb()
        .delete(matchCandidates)
        .where(inArray(matchCandidates.taskId, taskIds));
      await getDb().delete(matchRuns).where(inArray(matchRuns.taskId, taskIds));
      await getDb()
        .delete(auditLogs)
        .where(inArray(auditLogs.entityId, taskIds));
      await getDb()
        .delete(taskRequirements)
        .where(inArray(taskRequirements.taskId, taskIds));
      await getDb()
        .delete(taskLocations)
        .where(inArray(taskLocations.taskId, taskIds));
      await deleteNotificationsForTasks(getDb(), taskIds);
      await getDb().delete(tasks).where(inArray(tasks.id, taskIds));
    }
    if (traceRunId) {
      await getDb()
        .delete(backgroundJobs)
        .where(eq(backgroundJobs.idempotencyKey, `match_run:${traceRunId}`));
    }
    if (profileIds.length > 0) {
      await getDb()
        .delete(providerSkills)
        .where(inArray(providerSkills.providerProfileId, profileIds));
      await getDb()
        .delete(providerServiceAreas)
        .where(inArray(providerServiceAreas.providerProfileId, profileIds));
      await getDb()
        .delete(providerVerifications)
        .where(
          inArray(providerVerifications.providerProfileId, profileIds),
        );
      await getDb()
        .delete(providerProfiles)
        .where(inArray(providerProfiles.id, profileIds));
    }
    if (skillIds.length > 0) {
      await getDb().delete(skills).where(inArray(skills.id, skillIds));
    }
    if (requirementIds.length > 0) {
      await getDb()
        .delete(verificationRequirements)
        .where(inArray(verificationRequirements.id, requirementIds));
    }
    if (categoryIds.length > 0) {
      await getDb()
        .delete(serviceCategories)
        .where(inArray(serviceCategories.id, categoryIds));
    }
    if (userIds.length > 0) {
      await getDb().delete(users).where(inArray(users.id, userIds));
    }
  }, 60_000);

  it("excludes ineligible providers and exempts remote tasks from distance", async () => {
    const onSite = await findEligibleProvidersForTask(onSiteTask.id);
    const byId = new Map(
      [...onSite.eligible, ...onSite.excluded].map((entry) => [
        entry.providerProfileId,
        entry,
      ]),
    );

    expect(byId.get(eligibleOnSite.id).eligible).toBe(true);
    expect(byId.get(eligibleOnSite.id).distanceMeters).toBe(0);

    expect(byId.get(outOfArea.id).eligible).toBe(false);
    expect(byId.get(outOfArea.id).reasons.map((reason) => reason.code)).toContain(
      ELIGIBILITY_REASON.OUTSIDE_SERVICE_AREA,
    );

    expect(byId.get(missingSkill.id).eligible).toBe(false);
    expect(byId.get(missingSkill.id).reasons.map((reason) => reason.code)).toContain(
      ELIGIBILITY_REASON.MISSING_SKILL,
    );

    expect(byId.get(expiredQualification.id).eligible).toBe(false);
    expect(
      byId.get(expiredQualification.id).reasons.map((reason) => reason.code),
    ).toContain(ELIGIBILITY_REASON.EXPIRED_QUALIFICATION);

    expect(byId.has(pendingProvider.id)).toBe(false);

    const remote = await findEligibleProvidersForTask(remoteTask.id);
    const remoteById = new Map(
      [...remote.eligible, ...remote.excluded].map((entry) => [
        entry.providerProfileId,
        entry,
      ]),
    );

    expect(remote.mode).toBe("remote");
    expect(remoteById.get(remoteNoArea.id).eligible).toBe(true);
    expect(remoteById.get(remoteNoArea.id).distanceMeters).toBeNull();
    expect(remoteById.get(remoteOutOfArea.id).eligible).toBe(true);
    expect(remoteById.get(remoteOutOfArea.id).distanceMeters).toBeNull();
  }, 60_000);

  it("persists a ranked match trace with per-candidate score breakdowns", async () => {
    const result = await createMatchRunForTask(remoteTask.id);
    traceRunId = result.matchRunId;

    const trace = await getTaskMatches(customer, remoteTask.id);

    expect(trace.matchRun.id).toBe(result.matchRunId);
    expect(trace.matchRun.algorithmVersion).toBe("v1");
    expect(trace.candidates).toHaveLength(result.candidateCount);
    expect(trace.candidates.map((candidate) => candidate.rank)).toEqual(
      trace.candidates.map((_, index) => index + 1),
    );

    const noArea = trace.candidates.find(
      (candidate) => candidate.providerProfileId === remoteNoArea.id,
    );
    expect(noArea).toBeTruthy();
    expect(noArea.distanceMeters).toBeNull();
    expect(noArea.scoreBreakdown).toHaveProperty("skillRelevance");
    expect(noArea.scoreBreakdown).toHaveProperty("relevantExperience");
    expect(noArea.scoreBreakdown).toHaveProperty("availability");
    expect(noArea.scoreBreakdown).toHaveProperty("budgetCompatibility");
    expect(noArea.scoreBreakdown).toHaveProperty("ratingsCompletedWork");
    expect(noArea.scoreBreakdown.locationSuitability.detail.mode).toBe("remote");
    expect(noArea.scoreBreakdown.locationSuitability.weighted).toBeCloseTo(0.05);
  }, 60_000);

  it("allows exactly one concurrent acceptance to win", async () => {
    const keys = [`m58-${randomUUID()}`, `m58-${randomUUID()}`];
    idempotencyKeys.push(...keys);

    const results = await Promise.allSettled([
      acceptOffer(customer, firstOffer.id, { idempotencyKey: keys[0] }),
      acceptOffer(customer, secondOffer.id, { idempotencyKey: keys[1] }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect([
      "TASK_ALREADY_ASSIGNED",
      "INVALID_STATE_TRANSITION",
      "OFFER_NOT_ACCEPTABLE",
    ]).toContain(rejected[0].reason.code);

    const assignments = await getDb()
      .select()
      .from(taskAssignments)
      .where(eq(taskAssignments.taskId, concurrencyTask.id));
    expect(assignments).toHaveLength(1);
    expect(assignments[0].status).toBe("active");

    const [task] = await getDb()
      .select()
      .from(tasks)
      .where(eq(tasks.id, concurrencyTask.id));
    expect(task.status).toBe("assigned");

    const offerRows = await getDb()
      .select()
      .from(offers)
      .where(inArray(offers.id, offerIds));
    expect(offerRows.filter((offer) => offer.status === "accepted")).toHaveLength(
      1,
    );
    expect(offerRows.filter((offer) => offer.status === "declined")).toHaveLength(
      1,
    );
    expect(assignments[0].offerId).toBe(
      offerRows.find((offer) => offer.status === "accepted").id,
    );
  }, 90_000);
});
