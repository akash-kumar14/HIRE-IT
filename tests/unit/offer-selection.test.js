import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { providerAvailability } from "@/lib/db/schema/bookings.js";
import { idempotencyRecords } from "@/lib/db/schema/payments.js";
import {
  providerProfiles,
  providerServiceAreas,
  providerSkills,
  providerVerifications,
} from "@/lib/db/schema/providers.js";
import { reviews } from "@/lib/db/schema/reviews.js";
import {
  offers,
  taskAssignments,
  taskLocations,
  taskRequirements,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { notifications } from "@/lib/db/schema/messaging.js";
import { auditLogs } from "@/lib/db/schema/users.js";
import { AUDIT_ACTIONS } from "@/modules/audit/audit.service.js";
import { ForbiddenError } from "@/modules/auth/authorization.js";
import {
  IdempotencyInProgressError,
  IdempotencyKeyReuseError,
  OFFER_ACCEPT_SCOPE,
  OfferNotAcceptableError,
  OfferNotDeclinableError,
  OfferProviderNotEligibleError,
  TaskAlreadyAssignedError,
  acceptOffer,
  declineOffer,
} from "@/modules/offers/offer-selection.service.js";
import { OfferNotFoundError } from "@/modules/offers/offers.service.js";
import {
  IdempotencyKeyRequiredError,
  requireIdempotencyKey,
} from "@/modules/offers/offers.validation.js";
import { TaskStateTransitionError } from "@/modules/tasks/task-state-machine.js";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const PROVIDER_USER_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_PROVIDER_ID = "55555555-5555-4555-8555-555555555555";
const TASK_ID = "66666666-6666-4666-8666-666666666666";
const OFFER_ID = "77777777-7777-4777-8777-777777777777";
const OTHER_OFFER_ID = "88888888-8888-4888-8888-888888888888";
const AREA_ID = "99999999-9999-4999-8999-999999999999";
const PRIMARY_SKILL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CATEGORY_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const NOW = new Date("2026-12-05T10:00:00.000Z");
const AGRA = { latitude: 27.1767, longitude: 78.0081 };

function thenable(rows, extra = {}) {
  return {
    ...extra,
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    catch: (reject) => Promise.resolve(rows).catch(reject),
  };
}

function createFakeDatabase(rowsByTable, { insertConflict = () => false } = {}) {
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

  function insertBuilder(rows) {
    return thenable(rows, {
      returning: () => Promise.resolve(rows),
      onConflictDoNothing: () => insertBuilder(rows),
    });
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
        const rows = insertConflict(table, values)
          ? []
          : recordInsert(table, values);

        return insertBuilder(rows);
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

function fingerprint(offerId, userId) {
  return createHash("sha256")
    .update(`${OFFER_ACCEPT_SCOPE}:${offerId}:${userId}`)
    .digest("hex");
}

function buildRows({ taskStatus = "offers_received" } = {}) {
  const targetOffer = {
    id: OFFER_ID,
    taskId: TASK_ID,
    providerProfileId: PROVIDER_ID,
    status: "submitted",
    amountMinorUnits: 150000,
    currency: "INR",
    message: "I can do this.",
    validUntil: null,
    terms: { note: "agreed" },
    agreedAmountMinorUnits: null,
    agreedCurrency: null,
    submittedAt: NOW,
    acceptedAt: null,
    declinedAt: null,
    withdrawnAt: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
  const otherOffer = {
    ...targetOffer,
    id: OTHER_OFFER_ID,
    providerProfileId: OTHER_PROVIDER_ID,
  };

  return new Map([
    [
      tasks,
      [
        {
          id: TASK_ID,
          customerId: CUSTOMER_ID,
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
    [
      providerProfiles,
      [
        {
          id: PROVIDER_ID,
          userId: PROVIDER_USER_ID,
          displayName: "Asha Provider",
          status: "approved",
        },
      ],
    ],
    [
      providerSkills,
      [{ providerProfileId: PROVIDER_ID, skillId: PRIMARY_SKILL_ID }],
    ],
    [providerVerifications, []],
    [
      providerServiceAreas,
      [
        {
          id: AREA_ID,
          providerProfileId: PROVIDER_ID,
          latitude: String(AGRA.latitude),
          longitude: String(AGRA.longitude),
          radiusMeters: 5000,
        },
      ],
    ],
    [providerAvailability, []],
    [reviews, []],
    [offers, [targetOffer, otherOffer]],
    [idempotencyRecords, []],
  ]);
}

describe("requireIdempotencyKey", () => {
  function requestWith(headers) {
    return { headers: { get: (name) => headers[name] ?? null } };
  }

  it("returns a trimmed key", () => {
    expect(requireIdempotencyKey(requestWith({ "idempotency-key": "  abc  " }))).toBe(
      "abc",
    );
  });

  it("rejects missing or oversized keys", () => {
    expect(() => requireIdempotencyKey(requestWith({}))).toThrow(
      IdempotencyKeyRequiredError,
    );
    expect(() =>
      requireIdempotencyKey(requestWith({ "idempotency-key": "x".repeat(256) })),
    ).toThrow(IdempotencyKeyRequiredError);
  });
});

describe("acceptOffer", () => {
  it("assigns the offer, accepts it, declines the rest, and records idempotency", async () => {
    const { database, inserted, updates } = createFakeDatabase(buildRows());

    const result = await acceptOffer(
      { id: CUSTOMER_ID },
      OFFER_ID,
      { idempotencyKey: "accept-1" },
      { database, now: NOW },
    );

    expect(result.offer.status).toBe("accepted");
    expect(result.offer.agreedAmountMinorUnits).toBe(150000);
    expect(result.assignment.status).toBe("active");
    expect(result.assignment.offerId).toBe(OFFER_ID);
    expect(result.assignment.agreedAmountMinorUnits).toBe(150000);
    expect(result.assignment.agreedTerms).toEqual({ note: "agreed" });

    expect(inserted.get(taskAssignments)).toHaveLength(1);

    const offerUpdates = updates.filter((update) => update.table === offers);
    expect(offerUpdates.some((update) => update.values.status === "accepted")).toBe(
      true,
    );
    expect(offerUpdates.some((update) => update.values.status === "declined")).toBe(
      true,
    );

    const taskUpdate = updates.find((update) => update.table === tasks);
    expect(taskUpdate.values.status).toBe("assigned");

    const audit = inserted.get(auditLogs);
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe(AUDIT_ACTIONS.TASK_ASSIGNED);
    expect(audit[0].metadata.offerId).toBe(OFFER_ID);

    const notification = inserted.get(notifications);
    expect(notification).toHaveLength(1);
    expect(notification[0]).toMatchObject({
      userId: PROVIDER_USER_ID,
      taskId: TASK_ID,
      type: "offer_accepted",
      data: {
        kind: "offer",
        offerId: OFFER_ID,
        assignmentId: result.assignment.id,
      },
    });

    const idempotencyUpdate = updates.find(
      (update) => update.table === idempotencyRecords,
    );
    expect(idempotencyUpdate.values.status).toBe("completed");
    expect(idempotencyUpdate.values.responseCode).toBe(200);
    expect(idempotencyUpdate.values.result.assignment.offerId).toBe(OFFER_ID);
  });

  it("replays the stored result for a completed idempotency key", async () => {
    const stored = { offer: { id: OFFER_ID, status: "accepted" }, assignment: { id: "a1" } };
    const rows = buildRows();
    rows.set(idempotencyRecords, [
      {
        id: "idem-1",
        scope: OFFER_ACCEPT_SCOPE,
        idempotencyKey: "accept-1",
        requestFingerprint: fingerprint(OFFER_ID, CUSTOMER_ID),
        status: "completed",
        result: stored,
      },
    ]);
    const { database, inserted } = createFakeDatabase(rows, {
      insertConflict: (table) => table === idempotencyRecords,
    });

    const result = await acceptOffer(
      { id: CUSTOMER_ID },
      OFFER_ID,
      { idempotencyKey: "accept-1" },
      { database, now: NOW },
    );

    expect(result).toEqual(stored);
    expect(inserted.get(taskAssignments)).toBeUndefined();
  });

  it("rejects an idempotency key reused with a different fingerprint", async () => {
    const rows = buildRows();
    rows.set(idempotencyRecords, [
      {
        id: "idem-1",
        scope: OFFER_ACCEPT_SCOPE,
        idempotencyKey: "accept-1",
        requestFingerprint: "different",
        status: "completed",
        result: {},
      },
    ]);
    const { database } = createFakeDatabase(rows, {
      insertConflict: (table) => table === idempotencyRecords,
    });

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(IdempotencyKeyReuseError);
  });

  it("rejects a key that is still in progress", async () => {
    const rows = buildRows();
    rows.set(idempotencyRecords, [
      {
        id: "idem-1",
        scope: OFFER_ACCEPT_SCOPE,
        idempotencyKey: "accept-1",
        requestFingerprint: fingerprint(OFFER_ID, CUSTOMER_ID),
        status: "in_progress",
      },
    ]);
    const { database } = createFakeDatabase(rows, {
      insertConflict: (table) => table === idempotencyRecords,
    });

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(IdempotencyInProgressError);
  });

  it("requires an idempotency key", async () => {
    const { database } = createFakeDatabase(buildRows());

    await expect(
      acceptOffer({ id: CUSTOMER_ID }, OFFER_ID, {}, { database, now: NOW }),
    ).rejects.toBeInstanceOf(IdempotencyKeyRequiredError);
  });

  it("rejects a non-owner", async () => {
    const { database } = createFakeDatabase(buildRows());

    await expect(
      acceptOffer(
        { id: OTHER_USER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects offers that are not submitted", async () => {
    const rows = buildRows();
    const [target, other] = rows.get(offers);
    rows.set(offers, [{ ...target, status: "withdrawn" }, other]);
    const { database } = createFakeDatabase(rows);

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferNotAcceptableError);
  });

  it("rejects tasks that are not awaiting selection", async () => {
    const { database } = createFakeDatabase(
      buildRows({ taskStatus: "matching" }),
    );

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(TaskStateTransitionError);
  });

  it("rejects providers that are no longer eligible", async () => {
    const rows = buildRows();
    rows.set(providerProfiles, []);
    rows.set(providerSkills, []);
    rows.set(providerServiceAreas, []);
    const { database } = createFakeDatabase(rows);

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferProviderNotEligibleError);
  });

  it("rejects when another active assignment already exists", async () => {
    const { database } = createFakeDatabase(buildRows(), {
      insertConflict: (table) => table === taskAssignments,
    });

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(TaskAlreadyAssignedError);
  });

  it("throws when the offer is missing", async () => {
    const rows = buildRows();
    rows.set(offers, []);
    const { database } = createFakeDatabase(rows);

    await expect(
      acceptOffer(
        { id: CUSTOMER_ID },
        OFFER_ID,
        { idempotencyKey: "accept-1" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferNotFoundError);
  });
});

describe("declineOffer", () => {
  it("declines a submitted offer and audits it", async () => {
    const { database, inserted, updates } = createFakeDatabase(buildRows());

    const result = await declineOffer({ id: CUSTOMER_ID }, OFFER_ID, {
      database,
      now: NOW,
    });

    expect(result.status).toBe("declined");

    const offerUpdate = updates.find((update) => update.table === offers);
    expect(offerUpdate.values.status).toBe("declined");
    expect(offerUpdate.values.declinedAt).toBe(NOW);

    const audit = inserted.get(auditLogs);
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe(AUDIT_ACTIONS.OFFER_DECLINED);
    expect(audit[0].metadata.taskId).toBe(TASK_ID);
  });

  it("is idempotent for an already declined offer", async () => {
    const rows = buildRows();
    const [target, other] = rows.get(offers);
    rows.set(offers, [{ ...target, status: "declined", declinedAt: NOW }, other]);
    const { database, updates } = createFakeDatabase(rows);

    const result = await declineOffer({ id: CUSTOMER_ID }, OFFER_ID, {
      database,
      now: NOW,
    });

    expect(result.status).toBe("declined");
    expect(updates).toHaveLength(0);
  });

  it("rejects a non-owner", async () => {
    const { database } = createFakeDatabase(buildRows());

    await expect(
      declineOffer({ id: OTHER_USER_ID }, OFFER_ID, { database, now: NOW }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects accepted offers", async () => {
    const rows = buildRows();
    const [target, other] = rows.get(offers);
    rows.set(offers, [{ ...target, status: "accepted" }, other]);
    const { database } = createFakeDatabase(rows);

    await expect(
      declineOffer({ id: CUSTOMER_ID }, OFFER_ID, { database, now: NOW }),
    ).rejects.toBeInstanceOf(OfferNotDeclinableError);
  });

  it("throws when the offer is missing", async () => {
    const rows = buildRows();
    rows.set(offers, []);
    const { database } = createFakeDatabase(rows);

    await expect(
      declineOffer({ id: CUSTOMER_ID }, OFFER_ID, { database, now: NOW }),
    ).rejects.toBeInstanceOf(OfferNotFoundError);
  });
});
