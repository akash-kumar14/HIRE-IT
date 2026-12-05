import { effectiveVerificationStatus } from "@/modules/providers/qualification.service.js";
import { matchServiceArea } from "./geo.js";

export const ELIGIBILITY_REASON = {
  PROVIDER_NOT_APPROVED: "PROVIDER_NOT_APPROVED",
  MISSING_SKILL: "MISSING_SKILL",
  MISSING_QUALIFICATION: "MISSING_QUALIFICATION",
  EXPIRED_QUALIFICATION: "EXPIRED_QUALIFICATION",
  MISSING_SERVICE_AREA: "MISSING_SERVICE_AREA",
  OUTSIDE_SERVICE_AREA: "OUTSIDE_SERVICE_AREA",
};

function requiredSkillIds(task = {}, requirements = []) {
  const ids = new Set();

  if (task.primarySkillId) {
    ids.add(task.primarySkillId);
  }

  for (const requirement of requirements) {
    if (
      requirement.isRequired !== false &&
      requirement.type === "skill" &&
      requirement.skillId
    ) {
      ids.add(requirement.skillId);
    }
  }

  return ids;
}

function requiredQualificationIds(requirements = []) {
  const ids = new Set();

  for (const requirement of requirements) {
    if (
      requirement.isRequired !== false &&
      requirement.type === "qualification" &&
      requirement.verificationRequirementId
    ) {
      ids.add(requirement.verificationRequirementId);
    }
  }

  return ids;
}

function selectQualificationRecords(verifications, now) {
  const byRequirement = new Map();

  for (const verification of verifications) {
    const existing = byRequirement.get(verification.requirementId);

    if (!existing) {
      byRequirement.set(verification.requirementId, verification);
      continue;
    }

    const currentApproved =
      effectiveVerificationStatus(verification, now) === "approved";
    const existingApproved =
      effectiveVerificationStatus(existing, now) === "approved";

    if (currentApproved !== existingApproved) {
      if (currentApproved) {
        byRequirement.set(verification.requirementId, verification);
      }
      continue;
    }

    if (verification.verifiedAt > existing.verifiedAt) {
      byRequirement.set(verification.requirementId, verification);
    }
  }

  return byRequirement;
}

function evaluateQualifications(requirements, verifications, now) {
  const reasons = [];
  const byRequirement = selectQualificationRecords(verifications, now);

  for (const requirementId of requiredQualificationIds(requirements)) {
    const verification = byRequirement.get(requirementId);

    if (!verification) {
      reasons.push({
        code: ELIGIBILITY_REASON.MISSING_QUALIFICATION,
        verificationRequirementId: requirementId,
        message: "Provider is missing a required qualification.",
      });
      continue;
    }

    const status = effectiveVerificationStatus(verification, now);

    if (status === "expired") {
      reasons.push({
        code: ELIGIBILITY_REASON.EXPIRED_QUALIFICATION,
        verificationRequirementId: requirementId,
        message: "A required qualification has expired.",
      });
    } else if (status !== "approved") {
      reasons.push({
        code: ELIGIBILITY_REASON.MISSING_QUALIFICATION,
        verificationRequirementId: requirementId,
        status,
        message: "A required qualification is not approved.",
      });
    }
  }

  return reasons;
}

function evaluateServiceArea(mode, location, serviceAreas) {
  if (mode === "remote" || !location) {
    return {
      reasons: [],
      distanceMeters: null,
      serviceAreaId: null,
      serviceAreaRadiusMeters: null,
    };
  }

  if (serviceAreas.length === 0) {
    return {
      reasons: [
        {
          code: ELIGIBILITY_REASON.MISSING_SERVICE_AREA,
          message: "Provider has no service area for an on-site task.",
        },
      ],
      distanceMeters: null,
      serviceAreaId: null,
      serviceAreaRadiusMeters: null,
    };
  }

  let nearest = null;

  for (const area of serviceAreas) {
    const match = matchServiceArea(location, area);

    if (nearest === null || match.distanceMeters < nearest.distanceMeters) {
      nearest = {
        distanceMeters: match.distanceMeters,
        radiusMeters: match.radiusMeters,
        serviceAreaId: area.id ?? null,
      };
    }

    if (match.withinRadius) {
      return {
        reasons: [],
        distanceMeters: match.distanceMeters,
        serviceAreaId: area.id ?? null,
        serviceAreaRadiusMeters: match.radiusMeters,
      };
    }
  }

  return {
    reasons: [
      {
        code: ELIGIBILITY_REASON.OUTSIDE_SERVICE_AREA,
        message: "Task location is outside the provider's service areas.",
        distanceMeters: nearest.distanceMeters,
        nearestRadiusMeters: nearest.radiusMeters,
      },
    ],
    distanceMeters: nearest.distanceMeters,
    serviceAreaId: null,
    serviceAreaRadiusMeters: null,
  };
}

export function evaluateProviderEligibility({
  task = {},
  requirements = [],
  provider = {},
  location = null,
  now = new Date(),
} = {}) {
  const reasons = [];
  const skillIds = new Set(provider.skillIds ?? []);
  const serviceAreas = provider.serviceAreas ?? [];

  if (provider.status !== "approved") {
    reasons.push({
      code: ELIGIBILITY_REASON.PROVIDER_NOT_APPROVED,
      message: "Provider is not approved.",
    });
  }

  for (const skillId of requiredSkillIds(task, requirements)) {
    if (!skillIds.has(skillId)) {
      reasons.push({
        code: ELIGIBILITY_REASON.MISSING_SKILL,
        skillId,
        message: "Provider lacks a required skill.",
      });
    }
  }

  reasons.push(
    ...evaluateQualifications(requirements, provider.verifications ?? [], now),
  );

  const serviceArea = evaluateServiceArea(
    task.mode,
    location,
    serviceAreas,
  );

  reasons.push(...serviceArea.reasons);

  return {
    eligible: reasons.length === 0,
    reasons,
    distanceMeters: serviceArea.distanceMeters,
    serviceAreaId: serviceArea.serviceAreaId,
    serviceAreaRadiusMeters: serviceArea.serviceAreaRadiusMeters,
  };
}
