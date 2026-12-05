import { describe, expect, it } from "vitest";
import {
  providerProfiles,
  providerServiceAreas,
  providerSkills,
  providerVerifications,
} from "@/lib/db/schema/providers.js";
import {
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import {
  ELIGIBILITY_REASON,
  evaluateProviderEligibility,
} from "@/modules/matching/eligibility.js";
import { findEligibleProvidersForTask } from "@/modules/matching/eligibility.service.js";

const PRIMARY_SKILL_ID = "11111111-1111-4111-8111-111111111111";
const EXTRA_SKILL_ID = "22222222-2222-4222-8222-222222222222";
const QUALIFICATION_ID = "33333333-3333-4333-8333-333333333333";
const TASK_ID = "44444444-4444-4444-8444-444444444444";
const PROVIDER_ONE = "55555555-5555-4555-8555-555555555555";
const PROVIDER_TWO = "66666666-6666-4666-8666-666666666666";
const AREA_ID = "77777777-7777-4777-8777-777777777777";

const AGRA = { latitude: 27.1767, longitude: 78.0081 };
const FAR = { latitude: 28.6139, longitude: 77.209 };

const onSiteTask = { mode: "on_site", primarySkillId: PRIMARY_SKILL_ID };

function makeArea(overrides = {}) {
  return {
    id: AREA_ID,
    latitude: AGRA.latitude,
    longitude: AGRA.longitude,
    radiusMeters: 5000,
    ...overrides,
  };
}

function makeProvider(overrides = {}) {
  return {
    status: "approved",
    skillIds: [PRIMARY_SKILL_ID],
    verifications: [],
    serviceAreas: [makeArea()],
    ...overrides,
  };
}

function codes(result) {
  return result.reasons.map((reason) => reason.code);
}

function createFakeDatabase({
  task = null,
  requirements = [],
  locations = [],
  profiles = [],
  skills = [],
  verifications = [],
  areas = [],
} = {}) {
  const rows = new Map([
    [tasks, task ? [task] : []],
    [taskRequirements, requirements],
    [taskLocations, locations],
    [providerProfiles, profiles],
    [providerSkills, skills],
    [providerVerifications, verifications],
    [providerServiceAreas, areas],
  ]);

  return {
    select: () => ({
      from: (table) => {
        const tableRows = rows.get(table) ?? [];
        const builder = {
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          then: (resolve, reject) =>
            Promise.resolve(tableRows).then(resolve, reject),
        };

        return builder;
      },
    }),
  };
}

describe("evaluateProviderEligibility", () => {
  it("accepts an approved provider covering the on-site location", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider(),
      location: AGRA,
    });

    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.serviceAreaId).toBe(AREA_ID);
    expect(result.distanceMeters).toBeLessThan(1);
  });

  it("rejects providers that are not approved", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({ status: "pending" }),
      location: AGRA,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result)).toContain(
      ELIGIBILITY_REASON.PROVIDER_NOT_APPROVED,
    );
  });

  it("requires the task primary skill", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({ skillIds: [] }),
      location: AGRA,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result)).toContain(ELIGIBILITY_REASON.MISSING_SKILL);
  });

  it("requires every required skill but ignores optional ones", () => {
    const required = [
      {
        type: "skill",
        isRequired: true,
        skillId: EXTRA_SKILL_ID,
      },
    ];

    const missing = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: required,
      provider: makeProvider(),
      location: AGRA,
    });

    expect(missing.eligible).toBe(false);
    expect(missing.reasons).toContainEqual(
      expect.objectContaining({
        code: ELIGIBILITY_REASON.MISSING_SKILL,
        skillId: EXTRA_SKILL_ID,
      }),
    );

    const optional = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [{ ...required[0], isRequired: false }],
      provider: makeProvider(),
      location: AGRA,
    });

    expect(optional.eligible).toBe(true);
  });

  it("accepts an approved and unexpired qualification", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [
        {
          type: "qualification",
          isRequired: true,
          verificationRequirementId: QUALIFICATION_ID,
        },
      ],
      provider: makeProvider({
        verifications: [
          {
            requirementId: QUALIFICATION_ID,
            status: "approved",
            expiresAt: new Date("2030-01-01T00:00:00Z"),
            verifiedAt: new Date("2026-01-01T00:00:00Z"),
          },
        ],
      }),
      location: AGRA,
    });

    expect(result.eligible).toBe(true);
  });

  it("distinguishes missing, expired, and unapproved qualifications", () => {
    const requirement = {
      type: "qualification",
      isRequired: true,
      verificationRequirementId: QUALIFICATION_ID,
    };

    const missing = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [requirement],
      provider: makeProvider(),
      location: AGRA,
    });
    expect(codes(missing)).toContain(
      ELIGIBILITY_REASON.MISSING_QUALIFICATION,
    );

    const expired = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [requirement],
      provider: makeProvider({
        verifications: [
          {
            requirementId: QUALIFICATION_ID,
            status: "approved",
            expiresAt: new Date("2020-01-01T00:00:00Z"),
            verifiedAt: new Date("2019-01-01T00:00:00Z"),
          },
        ],
      }),
      location: AGRA,
    });
    expect(codes(expired)).toContain(
      ELIGIBILITY_REASON.EXPIRED_QUALIFICATION,
    );

    const pending = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [requirement],
      provider: makeProvider({
        verifications: [
          {
            requirementId: QUALIFICATION_ID,
            status: "pending",
            expiresAt: null,
            verifiedAt: new Date("2026-01-01T00:00:00Z"),
          },
        ],
      }),
      location: AGRA,
    });
    expect(codes(pending)).toContain(
      ELIGIBILITY_REASON.MISSING_QUALIFICATION,
    );
  });

  it("prefers an approved qualification over an expired record", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [
        {
          type: "qualification",
          isRequired: true,
          verificationRequirementId: QUALIFICATION_ID,
        },
      ],
      provider: makeProvider({
        verifications: [
          {
            requirementId: QUALIFICATION_ID,
            status: "approved",
            expiresAt: new Date("2020-01-01T00:00:00Z"),
            verifiedAt: new Date("2026-05-01T00:00:00Z"),
          },
          {
            requirementId: QUALIFICATION_ID,
            status: "approved",
            expiresAt: new Date("2030-01-01T00:00:00Z"),
            verifiedAt: new Date("2025-01-01T00:00:00Z"),
          },
        ],
      }),
      location: AGRA,
    });

    expect(result.eligible).toBe(true);
  });

  it("exempts remote tasks from service-area filtering", () => {
    const result = evaluateProviderEligibility({
      task: { ...onSiteTask, mode: "remote" },
      provider: makeProvider({ serviceAreas: [] }),
      location: AGRA,
    });

    expect(result.eligible).toBe(true);
    expect(result.distanceMeters).toBeNull();
  });

  it("skips service-area filtering when an on-site task has no location", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({ serviceAreas: [] }),
      location: null,
    });

    expect(result.eligible).toBe(true);
    expect(result.distanceMeters).toBeNull();
  });

  it("rejects on-site providers with no service areas", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({ serviceAreas: [] }),
      location: AGRA,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result)).toContain(
      ELIGIBILITY_REASON.MISSING_SERVICE_AREA,
    );
  });

  it("reports distance when the location is outside every service area", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({ serviceAreas: [makeArea()] }),
      location: FAR,
    });

    expect(result.eligible).toBe(false);
    expect(result.distanceMeters).toBeGreaterThan(5000);
    expect(result.reasons).toContainEqual(
      expect.objectContaining({
        code: ELIGIBILITY_REASON.OUTSIDE_SERVICE_AREA,
      }),
    );
  });

  it("uses any service area that covers the location", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      provider: makeProvider({
        serviceAreas: [
          makeArea({ id: "far-area", latitude: FAR.latitude, longitude: FAR.longitude }),
          makeArea(),
        ],
      }),
      location: AGRA,
    });

    expect(result.eligible).toBe(true);
    expect(result.serviceAreaId).toBe(AREA_ID);
  });

  it("collects every failing reason in one pass", () => {
    const result = evaluateProviderEligibility({
      task: onSiteTask,
      requirements: [
        {
          type: "skill",
          isRequired: true,
          skillId: EXTRA_SKILL_ID,
        },
        {
          type: "qualification",
          isRequired: true,
          verificationRequirementId: QUALIFICATION_ID,
        },
      ],
      provider: makeProvider({ status: "suspended", skillIds: [] }),
      location: AGRA,
    });

    expect(result.eligible).toBe(false);
    expect(codes(result)).toEqual(
      expect.arrayContaining([
        ELIGIBILITY_REASON.PROVIDER_NOT_APPROVED,
        ELIGIBILITY_REASON.MISSING_SKILL,
        ELIGIBILITY_REASON.MISSING_QUALIFICATION,
      ]),
    );
  });
});

describe("findEligibleProvidersForTask", () => {
  const task = {
    id: TASK_ID,
    mode: "on_site",
    primarySkillId: PRIMARY_SKILL_ID,
  };

  const profileOne = {
    id: PROVIDER_ONE,
    displayName: "Provider One",
    status: "approved",
  };
  const profileTwo = {
    id: PROVIDER_TWO,
    displayName: "Provider Two",
    status: "approved",
  };

  it("splits approved providers into eligible and excluded", async () => {
    const database = createFakeDatabase({
      task,
      locations: [
        {
          taskId: TASK_ID,
          type: "pickup",
          isPrimary: true,
          latitude: String(FAR.latitude),
          longitude: String(FAR.longitude),
        },
        {
          taskId: TASK_ID,
          type: "service",
          isPrimary: true,
          latitude: String(AGRA.latitude),
          longitude: String(AGRA.longitude),
        },
      ],
      profiles: [profileOne, profileTwo],
      skills: [
        { providerProfileId: PROVIDER_ONE, skillId: PRIMARY_SKILL_ID },
      ],
      areas: [
        {
          id: AREA_ID,
          providerProfileId: PROVIDER_ONE,
          latitude: String(AGRA.latitude),
          longitude: String(AGRA.longitude),
          radiusMeters: 5000,
        },
      ],
    });

    const result = await findEligibleProvidersForTask(TASK_ID, { database });

    expect(result.evaluated).toBe(2);
    expect(result.eligible.map((entry) => entry.providerProfileId)).toEqual([
      PROVIDER_ONE,
    ]);
    expect(result.excluded).toHaveLength(1);
    expect(result.excluded[0].providerProfileId).toBe(PROVIDER_TWO);
    expect(result.excluded[0].reasons[0].code).toBe(
      ELIGIBILITY_REASON.MISSING_SKILL,
    );
  });

  it("ignores non-service task locations when filtering", async () => {
    const database = createFakeDatabase({
      task,
      locations: [
        {
          taskId: TASK_ID,
          type: "pickup",
          isPrimary: true,
          latitude: String(FAR.latitude),
          longitude: String(FAR.longitude),
        },
      ],
      profiles: [profileOne],
      skills: [
        { providerProfileId: PROVIDER_ONE, skillId: PRIMARY_SKILL_ID },
      ],
      areas: [],
    });

    const result = await findEligibleProvidersForTask(TASK_ID, { database });

    expect(result.eligible).toHaveLength(1);
  });

  it("throws when the task does not exist", async () => {
    const database = createFakeDatabase({ task: null });

    await expect(
      findEligibleProvidersForTask(TASK_ID, { database }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });
});
