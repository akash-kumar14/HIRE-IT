import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
import { providerAvailability } from "@/lib/db/schema/bookings.js";
import {
  providerProfiles,
  providerSkills,
  skills,
} from "@/lib/db/schema/providers.js";
import { reviews } from "@/lib/db/schema/reviews.js";
import { taskAssignments, tasks } from "@/lib/db/schema/tasks.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";
import { findEligibleProvidersForTask } from "./eligibility.service.js";
import {
  RANKING_ALGORITHM_VERSION,
  rankCandidates,
  resolveWeights,
} from "./ranking.js";

function groupByProvider(rows) {
  const grouped = new Map();

  for (const row of rows) {
    const list = grouped.get(row.providerProfileId);

    if (list) {
      list.push(row);
    } else {
      grouped.set(row.providerProfileId, [row]);
    }
  }

  return grouped;
}

function average(values) {
  if (values.length === 0) return null;

  return values.reduce((total, value) => total + value, 0) / values.length;
}

function buildFeatures(eligible, task, data) {
  return eligible.map((entry) => {
    const providerProfileId = entry.providerProfileId;
    const providerSkillRows = data.skillsByProvider.get(providerProfileId) ?? [];
    const primarySkill = task.primarySkillId
      ? providerSkillRows.find((skill) => skill.skillId === task.primarySkillId) ??
        null
      : null;
    const relevantExperienceYears = providerSkillRows.reduce((total, skill) => {
      if (task.categoryId && skill.categoryId !== task.categoryId) return total;

      return total + (Number.isFinite(skill.yearsOfExperience) ? skill.yearsOfExperience : 0);
    }, 0);
    const slotRows = data.slotsByProvider.get(providerProfileId) ?? [];
    const ratingRows = data.ratingsByProvider.get(providerProfileId) ?? [];
    const amountRows = data.amountsByProvider.get(providerProfileId) ?? [];
    const profile = data.profileById.get(providerProfileId);

    return {
      providerProfileId,
      displayName: entry.displayName ?? profile?.displayName ?? null,
      isAvailable: profile?.isAvailable ?? false,
      activeWeeklySlotCount: slotRows.filter((slot) => slot.isAvailable).length,
      primarySkill: primarySkill
        ? {
            yearsOfExperience: primarySkill.yearsOfExperience,
            isPrimary: primarySkill.isPrimary,
          }
        : null,
      relevantExperienceYears,
      averageRating: average(ratingRows.map((row) => row.rating)),
      reviewCount: ratingRows.length,
      completedAssignments: amountRows.length,
      averageAgreedAmountMinorUnits: average(
        amountRows.map((row) => row.agreedAmountMinorUnits),
      ),
      distanceMeters: entry.distanceMeters ?? null,
      serviceAreaRadiusMeters: entry.serviceAreaRadiusMeters ?? null,
    };
  });
}

export async function rankEligibleProvidersForTask(
  taskId,
  options = {},
) {
  const { database = getDb(), now = new Date(), weights } = options;
  const resolvedWeights = resolveWeights(weights);

  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  const eligibility = await findEligibleProvidersForTask(taskId, {
    database,
    now,
  });

  if (eligibility.eligible.length === 0) {
    return {
      taskId: task.id,
      mode: task.mode,
      algorithmVersion: RANKING_ALGORITHM_VERSION,
      weights: resolvedWeights,
      ranked: [],
    };
  }

  const eligibleIds = eligibility.eligible.map((entry) => entry.providerProfileId);

  const profiles = await database
    .select({
      id: providerProfiles.id,
      displayName: providerProfiles.displayName,
      isAvailable: providerProfiles.isAvailable,
    })
    .from(providerProfiles)
    .where(inArray(providerProfiles.id, eligibleIds));
  const providerSkillRows = await database
    .select({
      providerProfileId: providerSkills.providerProfileId,
      skillId: providerSkills.skillId,
      yearsOfExperience: providerSkills.yearsOfExperience,
      isPrimary: providerSkills.isPrimary,
      categoryId: skills.categoryId,
    })
    .from(providerSkills)
    .innerJoin(skills, eq(providerSkills.skillId, skills.id))
    .where(inArray(providerSkills.providerProfileId, eligibleIds));
  const slotRows = await database
    .select({
      providerProfileId: providerAvailability.providerProfileId,
      isAvailable: providerAvailability.isAvailable,
    })
    .from(providerAvailability)
    .where(inArray(providerAvailability.providerProfileId, eligibleIds));
  const ratingRows = await database
    .select({
      providerProfileId: reviews.providerProfileId,
      rating: reviews.rating,
    })
    .from(reviews)
    .where(
      and(
        inArray(reviews.providerProfileId, eligibleIds),
        eq(reviews.status, "published"),
      ),
    );
  const amountRows = await database
    .select({
      providerProfileId: taskAssignments.providerProfileId,
      agreedAmountMinorUnits: taskAssignments.agreedAmountMinorUnits,
    })
    .from(taskAssignments)
    .where(
      and(
        inArray(taskAssignments.providerProfileId, eligibleIds),
        eq(taskAssignments.status, "completed"),
      ),
    );

  const features = buildFeatures(eligibility.eligible, task, {
    profileById: new Map(profiles.map((profile) => [profile.id, profile])),
    skillsByProvider: groupByProvider(providerSkillRows),
    slotsByProvider: groupByProvider(slotRows),
    ratingsByProvider: groupByProvider(ratingRows),
    amountsByProvider: groupByProvider(amountRows),
  });

  return {
    taskId: task.id,
    mode: task.mode,
    algorithmVersion: RANKING_ALGORITHM_VERSION,
    weights: resolvedWeights,
    ranked: rankCandidates(features, { task, weights: resolvedWeights }),
  };
}
