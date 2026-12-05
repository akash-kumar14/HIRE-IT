import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client.js";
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
import { evaluateProviderEligibility } from "./eligibility.js";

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

function selectServiceLocation(locations) {
  const serviceLocations = locations.filter(
    (location) => location.type === "service",
  );

  if (serviceLocations.length === 0) {
    return null;
  }

  const primary = serviceLocations.find((location) => location.isPrimary);

  return primary ?? serviceLocations[0];
}

async function loadTaskContext(taskId, database) {
  const [task] = await database
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!task) {
    throw new TaskNotFoundError();
  }

  const requirements = await database
    .select()
    .from(taskRequirements)
    .where(eq(taskRequirements.taskId, taskId));
  const locations = await database
    .select()
    .from(taskLocations)
    .where(eq(taskLocations.taskId, taskId));

  return {
    task,
    requirements,
    location: selectServiceLocation(locations),
  };
}

async function loadProviderData(database) {
  const profiles = await database
    .select()
    .from(providerProfiles)
    .where(eq(providerProfiles.status, "approved"));
  const providerIds = profiles.map((profile) => profile.id);

  if (providerIds.length === 0) {
    return {
      profiles,
      skillsByProvider: new Map(),
      verificationsByProvider: new Map(),
      areasByProvider: new Map(),
    };
  }

  const skills = await database
    .select()
    .from(providerSkills)
    .where(inArray(providerSkills.providerProfileId, providerIds));
  const verifications = await database
    .select()
    .from(providerVerifications)
    .where(inArray(providerVerifications.providerProfileId, providerIds));
  const areas = await database
    .select()
    .from(providerServiceAreas)
    .where(inArray(providerServiceAreas.providerProfileId, providerIds));

  return {
    profiles,
    skillsByProvider: groupByProvider(skills),
    verificationsByProvider: groupByProvider(verifications),
    areasByProvider: groupByProvider(areas),
  };
}

export async function findEligibleProvidersForTask(taskId, options = {}) {
  const { database = getDb(), now = new Date() } = options;

  const { task, requirements, location } = await loadTaskContext(
    taskId,
    database,
  );
  const { profiles, skillsByProvider, verificationsByProvider, areasByProvider } =
    await loadProviderData(database);

  const evaluations = profiles.map((profile) => {
    const evaluation = evaluateProviderEligibility({
      task,
      requirements,
      provider: {
        status: profile.status,
        skillIds: (skillsByProvider.get(profile.id) ?? []).map(
          (skill) => skill.skillId,
        ),
        verifications: verificationsByProvider.get(profile.id) ?? [],
        serviceAreas: (areasByProvider.get(profile.id) ?? []).map((area) => ({
          id: area.id,
          latitude: area.latitude,
          longitude: area.longitude,
          radiusMeters: area.radiusMeters,
        })),
      },
      location,
      now,
    });

    return {
      providerProfileId: profile.id,
      displayName: profile.displayName,
      ...evaluation,
    };
  });

  return {
    taskId: task.id,
    mode: task.mode,
    evaluated: evaluations.length,
    eligible: evaluations.filter((evaluation) => evaluation.eligible),
    excluded: evaluations.filter((evaluation) => !evaluation.eligible),
  };
}
