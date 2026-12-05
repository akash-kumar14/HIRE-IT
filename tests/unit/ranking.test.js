import { describe, expect, it } from "vitest";
import { providerAvailability } from "@/lib/db/schema/bookings.js";
import {
  providerProfiles,
  providerServiceAreas,
  providerSkills,
  providerVerifications,
  skills,
} from "@/lib/db/schema/providers.js";
import { reviews } from "@/lib/db/schema/reviews.js";
import {
  taskAssignments,
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import {
  DEFAULT_RANKING_WEIGHTS,
  RANKING_ALGORITHM_VERSION,
  RankingWeightsError,
  availabilityScore,
  budgetCompatibilityScore,
  locationSuitabilityScore,
  rankCandidates,
  ratingsCompletedWorkScore,
  relevantExperienceScore,
  resolveWeights,
  scoreCandidate,
  skillRelevanceScore,
} from "@/modules/matching/ranking.js";
import { rankEligibleProvidersForTask } from "@/modules/matching/ranking.service.js";

const PRIMARY_SKILL_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const TASK_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_ONE = "44444444-4444-4444-8444-444444444444";
const PROVIDER_TWO = "55555555-5555-4555-8555-555555555555";
const AGRA = { latitude: 27.1767, longitude: 78.0081 };

function createFakeDatabase(rowsByTable) {
  return {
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
  };
}

function weightsSum(weights) {
  return Object.values(weights).reduce((total, value) => total + value, 0);
}

describe("resolveWeights", () => {
  it("returns the documented default weights summing to one", () => {
    const weights = resolveWeights();

    expect(weights).toEqual(DEFAULT_RANKING_WEIGHTS);
    expect(weightsSum(weights)).toBeCloseTo(1, 10);
    expect(weights.skillRelevance).toBe(0.35);
  });

  it("accepts custom weights that sum to one", () => {
    const weights = resolveWeights({ ...DEFAULT_RANKING_WEIGHTS, skillRelevance: 0.4, availability: 0.1 });

    expect(weights.skillRelevance).toBe(0.4);
    expect(weightsSum(weights)).toBeCloseTo(1, 10);
  });

  it("rejects weights that do not sum to one or are invalid", () => {
    expect(() => resolveWeights({ ...DEFAULT_RANKING_WEIGHTS, skillRelevance: 0.5 })).toThrow(
      RankingWeightsError,
    );
    expect(() =>
      resolveWeights({ ...DEFAULT_RANKING_WEIGHTS, availability: -0.1 }),
    ).toThrow(RankingWeightsError);
    expect(() =>
      resolveWeights({ ...DEFAULT_RANKING_WEIGHTS, availability: Number.NaN }),
    ).toThrow(RankingWeightsError);
  });
});

describe("ranking component scores", () => {
  it("scores skill relevance from experience and primary flag", () => {
    expect(skillRelevanceScore(null)).toBe(0);
    expect(skillRelevanceScore({ yearsOfExperience: 0, isPrimary: false })).toBe(0);
    expect(
      skillRelevanceScore({ yearsOfExperience: 10, isPrimary: true }),
    ).toBe(1);
    expect(
      skillRelevanceScore({ yearsOfExperience: 5, isPrimary: true }),
    ).toBeCloseTo(0.7, 5);
  });

  it("normalizes relevant experience against a cap", () => {
    expect(relevantExperienceScore(0)).toBe(0);
    expect(relevantExperienceScore(5)).toBeCloseTo(0.5, 5);
    expect(relevantExperienceScore(20)).toBe(1);
  });

  it("scores availability from the toggle and active slots", () => {
    expect(availabilityScore({ isAvailable: false, activeSlotCount: 7 })).toBe(0);
    expect(availabilityScore({ isAvailable: true, activeSlotCount: 0 })).toBe(0.5);
    expect(availabilityScore({ isAvailable: true, activeSlotCount: 7 })).toBe(1);
  });

  it("scores budget compatibility against historical amounts", () => {
    expect(budgetCompatibilityScore(1000, null)).toBe(0.5);
    expect(budgetCompatibilityScore(0, 1000)).toBe(0.5);
    expect(budgetCompatibilityScore(1000, 1000)).toBe(1);
    expect(budgetCompatibilityScore(1500, 1000)).toBe(1);
    expect(budgetCompatibilityScore(500, 1000)).toBe(0.5);
  });

  it("smooths ratings for new providers and blends completed work", () => {
    expect(
      ratingsCompletedWorkScore({
        averageRating: null,
        reviewCount: 0,
        completedAssignments: 0,
      }),
    ).toBeCloseTo(0.49, 5);
    expect(
      ratingsCompletedWorkScore({
        averageRating: 5,
        reviewCount: 20,
        completedAssignments: 20,
      }),
    ).toBeCloseTo(0.958, 3);
  });

  it("gives remote tasks full location credit and scales on-site proximity", () => {
    expect(locationSuitabilityScore({ mode: "remote" })).toBe(1);
    expect(locationSuitabilityScore({ mode: "on_site" })).toBe(1);
    expect(
      locationSuitabilityScore({
        mode: "on_site",
        distanceMeters: 0,
        serviceAreaRadiusMeters: 5000,
      }),
    ).toBe(1);
    expect(
      locationSuitabilityScore({
        mode: "on_site",
        distanceMeters: 2500,
        serviceAreaRadiusMeters: 5000,
      }),
    ).toBeCloseTo(0.5, 5);
    expect(
      locationSuitabilityScore({
        mode: "on_site",
        distanceMeters: 5000,
        serviceAreaRadiusMeters: 5000,
      }),
    ).toBe(0);
  });
});

describe("scoreCandidate", () => {
  const task = {
    mode: "on_site",
    primarySkillId: PRIMARY_SKILL_ID,
    budgetMinorUnits: 100000,
  };

  const features = {
    providerProfileId: PROVIDER_ONE,
    primarySkill: { yearsOfExperience: 8, isPrimary: true },
    relevantExperienceYears: 8,
    isAvailable: true,
    activeWeeklySlotCount: 7,
    averageRating: 5,
    reviewCount: 10,
    completedAssignments: 20,
    averageAgreedAmountMinorUnits: 100000,
    distanceMeters: 0,
    serviceAreaRadiusMeters: 5000,
  };

  it("produces a bounded score with a complete weighted breakdown", () => {
    const result = scoreCandidate(features, { task });

    expect(result.score).toBeGreaterThan(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(Object.keys(result.scoreBreakdown)).toEqual(
      Object.keys(DEFAULT_RANKING_WEIGHTS),
    );

    let weightedTotal = 0;

    for (const component of Object.values(result.scoreBreakdown)) {
      expect(component.raw).toBeGreaterThanOrEqual(0);
      expect(component.raw).toBeLessThanOrEqual(1);
      expect(component.weighted).toBeCloseTo(component.raw * component.weight, 4);
      weightedTotal += component.weighted;
    }

    expect(result.score).toBeCloseTo(weightedTotal * 100, 1);
  });

  it("uses a neutral skill score when the task has no primary skill", () => {
    const result = scoreCandidate(features, {
      task: { ...task, primarySkillId: null },
    });

    expect(result.scoreBreakdown.skillRelevance.raw).toBe(0.5);
  });

  it("does not penalize remote candidates on location", () => {
    const result = scoreCandidate(
      { ...features, distanceMeters: null, serviceAreaRadiusMeters: null },
      { task: { ...task, mode: "remote" } },
    );

    expect(result.scoreBreakdown.locationSuitability.raw).toBe(1);
  });
});

describe("rankCandidates", () => {
  const task = {
    mode: "remote",
    primarySkillId: PRIMARY_SKILL_ID,
    budgetMinorUnits: 100000,
  };

  function candidate(providerProfileId, overrides = {}) {
    return {
      providerProfileId,
      displayName: providerProfileId,
      primarySkill: { yearsOfExperience: 5, isPrimary: true },
      relevantExperienceYears: 5,
      isAvailable: true,
      activeWeeklySlotCount: 4,
      averageRating: 4,
      reviewCount: 5,
      completedAssignments: 5,
      averageAgreedAmountMinorUnits: 100000,
      ...overrides,
    };
  }

  it("orders by score descending and assigns rank", () => {
    const ranked = rankCandidates(
      [
        candidate(PROVIDER_ONE, { primarySkill: { yearsOfExperience: 0, isPrimary: false } }),
        candidate(PROVIDER_TWO, { primarySkill: { yearsOfExperience: 10, isPrimary: true } }),
      ],
      { task },
    );

    expect(ranked[0].providerProfileId).toBe(PROVIDER_TWO);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(2);
    expect(ranked[0].score).toBeGreaterThanOrEqual(ranked[1].score);
  });

  it("breaks ties deterministically by provider id", () => {
    const ranked = rankCandidates(
      [candidate(PROVIDER_TWO), candidate(PROVIDER_ONE)],
      { task },
    );

    expect(ranked.map((entry) => entry.providerProfileId)).toEqual([
      PROVIDER_ONE,
      PROVIDER_TWO,
    ]);
  });
});

describe("rankEligibleProvidersForTask", () => {
  const task = {
    id: TASK_ID,
    mode: "on_site",
    primarySkillId: PRIMARY_SKILL_ID,
    categoryId: CATEGORY_ID,
    budgetMinorUnits: 100000,
  };

  function buildRows({ providers = [PROVIDER_ONE, PROVIDER_TWO] } = {}) {
    const profiles = providers.map((id, index) => ({
      id,
      displayName: `Provider ${index + 1}`,
      status: "approved",
      isAvailable: true,
    }));
    const skillsByProvider = providers.map((id, index) => ({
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
      [tasks, [{ ...task }]],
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
      [providerSkills, skillsByProvider],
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
        })),
      ],
      [
        taskAssignments,
        providers.map((id, index) => ({
          providerProfileId: id,
          agreedAmountMinorUnits: 100000,
          status: "completed",
          count: index === 0 ? 10 : 1,
        })),
      ],
      [skills, [{ id: PRIMARY_SKILL_ID, categoryId: CATEGORY_ID }]],
    ]);
  }

  it("ranks eligible providers with versioned weights", async () => {
    const result = await rankEligibleProvidersForTask(TASK_ID, {
      database: createFakeDatabase(buildRows()),
    });

    expect(result.algorithmVersion).toBe(RANKING_ALGORITHM_VERSION);
    expect(result.weights).toEqual(DEFAULT_RANKING_WEIGHTS);
    expect(result.ranked).toHaveLength(2);
    expect(result.ranked[0].providerProfileId).toBe(PROVIDER_ONE);
    expect(result.ranked[0].rank).toBe(1);
    expect(result.ranked[0].scoreBreakdown).toHaveProperty("skillRelevance");
  });

  it("returns an empty ranking when no providers are eligible", async () => {
    const result = await rankEligibleProvidersForTask(TASK_ID, {
      database: createFakeDatabase(buildRows({ providers: [] })),
    });

    expect(result.ranked).toEqual([]);
    expect(result.weights).toEqual(DEFAULT_RANKING_WEIGHTS);
  });

  it("throws when the task does not exist", async () => {
    const rows = buildRows();
    rows.set(tasks, []);

    await expect(
      rankEligibleProvidersForTask(TASK_ID, {
        database: createFakeDatabase(rows),
      }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });
});
