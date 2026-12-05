export const RANKING_ALGORITHM_VERSION = "v1";

export const DEFAULT_RANKING_WEIGHTS = Object.freeze({
  skillRelevance: 0.35,
  relevantExperience: 0.2,
  availability: 0.15,
  budgetCompatibility: 0.15,
  ratingsCompletedWork: 0.1,
  locationSuitability: 0.05,
});

export const RANKING_LIMITS = Object.freeze({
  primarySkillExperienceYears: 10,
  relevantExperienceYears: 10,
  completedAssignments: 20,
  weeklySlots: 7,
});

const WEIGHT_KEYS = Object.keys(DEFAULT_RANKING_WEIGHTS);
const WEIGHT_SUM_TOLERANCE = 1e-6;
const RATING_PRIOR = 3.5;
const RATING_PRIOR_COUNT = 5;
const RATING_WEIGHT = 0.7;
const COMPLETED_WEIGHT = 0.3;
const NEUTRAL_SCORE = 0.5;

export class RankingWeightsError extends Error {
  constructor(message = "Ranking weights are invalid.") {
    super(message);
    this.name = "RankingWeightsError";
    this.code = "INVALID_RANKING_WEIGHTS";
    this.status = 422;
  }
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function normalize(value, cap) {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(cap) || cap <= 0) {
    return 0;
  }

  return clamp01(value / cap);
}

export function resolveWeights(weights = DEFAULT_RANKING_WEIGHTS) {
  if (!weights || typeof weights !== "object") {
    throw new RankingWeightsError("Ranking weights must be an object.");
  }

  const resolved = {};
  let sum = 0;

  for (const key of WEIGHT_KEYS) {
    const value = weights[key];

    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw new RankingWeightsError(`Weight "${key}" must be a non-negative number.`);
    }

    resolved[key] = value;
    sum += value;
  }

  if (Math.abs(sum - 1) > WEIGHT_SUM_TOLERANCE) {
    throw new RankingWeightsError("Ranking weights must sum to 1.");
  }

  return resolved;
}

export function skillRelevanceScore(primarySkill, limits = RANKING_LIMITS) {
  if (!primarySkill) return 0;

  const experience = normalize(
    primarySkill.yearsOfExperience,
    limits.primarySkillExperienceYears,
  );
  const primary = primarySkill.isPrimary ? 1 : 0;

  return clamp01(0.6 * experience + 0.4 * primary);
}

export function relevantExperienceScore(years, limits = RANKING_LIMITS) {
  return normalize(years, limits.relevantExperienceYears);
}

export function availabilityScore(
  { isAvailable = false, activeSlotCount = 0 } = {},
  limits = RANKING_LIMITS,
) {
  if (!isAvailable) return 0;

  const coverage = normalize(activeSlotCount, limits.weeklySlots);

  return activeSlotCount > 0 ? clamp01(NEUTRAL_SCORE + NEUTRAL_SCORE * coverage) : NEUTRAL_SCORE;
}

export function budgetCompatibilityScore(taskBudget, averageAgreedAmount) {
  if (!Number.isFinite(taskBudget) || taskBudget <= 0) return NEUTRAL_SCORE;

  if (!Number.isFinite(averageAgreedAmount) || averageAgreedAmount <= 0) {
    return NEUTRAL_SCORE;
  }

  return clamp01(taskBudget / averageAgreedAmount);
}

export function ratingsCompletedWorkScore(
  { averageRating = null, reviewCount = 0, completedAssignments = 0 } = {},
  limits = RANKING_LIMITS,
) {
  const hasRating = reviewCount > 0 && Number.isFinite(averageRating);
  const smoothedRating = hasRating
    ? (averageRating * reviewCount + RATING_PRIOR * RATING_PRIOR_COUNT) /
      (reviewCount + RATING_PRIOR_COUNT)
    : RATING_PRIOR;
  const ratingScore = clamp01(smoothedRating / 5);
  const completedScore = normalize(
    completedAssignments,
    limits.completedAssignments,
  );

  return clamp01(RATING_WEIGHT * ratingScore + COMPLETED_WEIGHT * completedScore);
}

export function locationSuitabilityScore({
  mode,
  distanceMeters = null,
  serviceAreaRadiusMeters = null,
} = {}) {
  if (mode === "remote") return 1;

  if (
    !Number.isFinite(distanceMeters) ||
    !Number.isFinite(serviceAreaRadiusMeters) ||
    serviceAreaRadiusMeters <= 0
  ) {
    return 1;
  }

  return clamp01(1 - distanceMeters / serviceAreaRadiusMeters);
}

function entry(weight, raw, detail) {
  const bounded = clamp01(raw);

  return {
    weight,
    raw: Number(bounded.toFixed(4)),
    weighted: Number((bounded * weight).toFixed(4)),
    detail,
  };
}

export function scoreCandidate(features, { task = {}, weights, limits = RANKING_LIMITS } = {}) {
  const resolved = resolveWeights(weights);

  const hasPrimarySkill = Boolean(task.primarySkillId);
  const skillRaw = hasPrimarySkill
    ? skillRelevanceScore(features.primarySkill, limits)
    : NEUTRAL_SCORE;
  const experienceRaw = relevantExperienceScore(
    features.relevantExperienceYears,
    limits,
  );
  const availabilityRaw = availabilityScore(
    {
      isAvailable: features.isAvailable,
      activeSlotCount: features.activeWeeklySlotCount,
    },
    limits,
  );
  const budgetRaw = budgetCompatibilityScore(
    task.budgetMinorUnits,
    features.averageAgreedAmountMinorUnits,
  );
  const reputationRaw = ratingsCompletedWorkScore(
    {
      averageRating: features.averageRating,
      reviewCount: features.reviewCount,
      completedAssignments: features.completedAssignments,
    },
    limits,
  );
  const locationRaw = locationSuitabilityScore({
    mode: task.mode,
    distanceMeters: features.distanceMeters,
    serviceAreaRadiusMeters: features.serviceAreaRadiusMeters,
  });

  const scoreBreakdown = {
    skillRelevance: entry(resolved.skillRelevance, skillRaw, {
      yearsOfExperience: features.primarySkill?.yearsOfExperience ?? 0,
      isPrimary: Boolean(features.primarySkill?.isPrimary),
    }),
    relevantExperience: entry(resolved.relevantExperience, experienceRaw, {
      relevantExperienceYears: features.relevantExperienceYears ?? 0,
    }),
    availability: entry(resolved.availability, availabilityRaw, {
      isAvailable: Boolean(features.isAvailable),
      activeWeeklySlotCount: features.activeWeeklySlotCount ?? 0,
    }),
    budgetCompatibility: entry(resolved.budgetCompatibility, budgetRaw, {
      taskBudgetMinorUnits: task.budgetMinorUnits ?? null,
      averageAgreedAmountMinorUnits: features.averageAgreedAmountMinorUnits ?? null,
    }),
    ratingsCompletedWork: entry(resolved.ratingsCompletedWork, reputationRaw, {
      averageRating: features.averageRating ?? null,
      reviewCount: features.reviewCount ?? 0,
      completedAssignments: features.completedAssignments ?? 0,
    }),
    locationSuitability: entry(resolved.locationSuitability, locationRaw, {
      mode: task.mode ?? null,
      distanceMeters: features.distanceMeters ?? null,
      serviceAreaRadiusMeters: features.serviceAreaRadiusMeters ?? null,
    }),
  };

  const rawScore = WEIGHT_KEYS.reduce(
    (total, key) => total + scoreBreakdown[key].weighted,
    0,
  );

  return {
    score: Number((rawScore * 100).toFixed(2)),
    scoreBreakdown,
  };
}

export function rankCandidates(
  candidates,
  { task = {}, weights, limits = RANKING_LIMITS } = {},
) {
  const resolved = resolveWeights(weights);

  return candidates
    .map((candidate) => ({
      providerProfileId: candidate.providerProfileId,
      displayName: candidate.displayName ?? null,
      ...scoreCandidate(candidate, { task, weights: resolved, limits }),
    }))
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;

      return String(left.providerProfileId).localeCompare(
        String(right.providerProfileId),
      );
    })
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}
