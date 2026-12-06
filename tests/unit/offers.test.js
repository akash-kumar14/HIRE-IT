import { describe, expect, it } from "vitest";
import { notifications } from "@/lib/db/schema/messaging.js";
import { auditLogs } from "@/lib/db/schema/users.js";
import { providerProfiles } from "@/lib/db/schema/providers.js";
import {
  matchCandidates,
  offers,
  tasks,
} from "@/lib/db/schema/tasks.js";
import { AUDIT_ACTIONS } from "@/modules/audit/audit.service.js";
import {
  ForbiddenError,
} from "@/modules/auth/authorization.js";
import {
  OfferConflictError,
  OfferNotAllowedError,
  OfferNotEditableError,
  OfferNotFoundError,
  OfferNotWithdrawableError,
  OfferOwnTaskError,
  ProviderNotApprovedError,
  createOffer,
  getOffer,
  listTaskOffers,
  updateOffer,
  withdrawOffer,
} from "@/modules/offers/offers.service.js";
import {
  ValidationError as OfferValidationError,
  validateOfferCreate,
  validateOfferUpdate,
} from "@/modules/offers/offers.validation.js";
import { TaskNotFoundError } from "@/modules/tasks/task-drafts.service.js";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const PROVIDER_USER_ID = "33333333-3333-4333-8333-333333333333";
const PROVIDER_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_PROVIDER_ID = "55555555-5555-4555-8555-555555555555";
const TASK_ID = "66666666-6666-4666-8666-666666666666";
const OFFER_ID = "77777777-7777-4777-8777-777777777777";
const NOW = new Date("2026-12-05T10:00:00.000Z");
const FUTURE = new Date("2026-12-06T10:00:00.000Z");
const PAST = new Date("2026-12-04T10:00:00.000Z");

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

        return thenable(rows, { returning: () => Promise.resolve(rows) });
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

function approvedProfile(overrides = {}) {
  return {
    id: PROVIDER_ID,
    userId: PROVIDER_USER_ID,
    displayName: "Asha Provider",
    status: "approved",
    ...overrides,
  };
}

function matchingTask(overrides = {}) {
  return {
    id: TASK_ID,
    customerId: CUSTOMER_ID,
    status: "matching",
    currency: "INR",
    ...overrides,
  };
}

function offerRow(overrides = {}) {
  return {
    id: OFFER_ID,
    taskId: TASK_ID,
    providerProfileId: PROVIDER_ID,
    providerDisplayName: "Asha Provider",
    customerId: CUSTOMER_ID,
    status: "submitted",
    amountMinorUnits: 150000,
    currency: "INR",
    message: "I can do this.",
    validUntil: FUTURE,
    terms: {},
    agreedAmountMinorUnits: null,
    agreedCurrency: null,
    submittedAt: NOW,
    acceptedAt: null,
    declinedAt: null,
    withdrawnAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe("validateOfferCreate", () => {
  it("applies defaults and normalizes optional fields", () => {
    const input = validateOfferCreate({ amountMinorUnits: 5000 });

    expect(input).toEqual({
      amountMinorUnits: 5000,
      currency: "INR",
      message: null,
      validUntil: null,
      terms: {},
    });
  });

  it("parses valid until and trims the message", () => {
    const input = validateOfferCreate({
      amountMinorUnits: 5000,
      message: "  hello  ",
      validUntil: "2026-12-06T10:00:00.000Z",
      terms: { note: "x" },
    });

    expect(input.message).toBe("hello");
    expect(input.validUntil).toBeInstanceOf(Date);
    expect(input.terms).toEqual({ note: "x" });
  });

  it("rejects invalid amounts, currency, dates, and terms", () => {
    expect(() => validateOfferCreate({ amountMinorUnits: 0 })).toThrow(
      OfferValidationError,
    );
    expect(() => validateOfferCreate({ amountMinorUnits: 1, currency: "USD" })).toThrow(
      OfferValidationError,
    );
    expect(() =>
      validateOfferCreate({ amountMinorUnits: 1, validUntil: "not-a-date" }),
    ).toThrow(OfferValidationError);
    expect(() => validateOfferCreate({ amountMinorUnits: 1, terms: [] })).toThrow(
      OfferValidationError,
    );
    expect(() => validateOfferCreate([])).toThrow(OfferValidationError);
  });
});

describe("validateOfferUpdate", () => {
  it("requires at least one editable field", () => {
    expect(() => validateOfferUpdate({})).toThrow(OfferValidationError);
  });

  it("allows clearing message, valid until, and terms", () => {
    const input = validateOfferUpdate({
      message: null,
      validUntil: null,
      terms: null,
    });

    expect(input).toEqual({ message: null, validUntil: null, terms: {} });
  });
});

describe("createOffer", () => {
  it("creates a submitted offer, transitions the task, and audits it", async () => {
    const { database, inserted, updates } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask()]],
        [providerProfiles, [approvedProfile()]],
        [offers, []],
      ]),
    );

    const offer = await createOffer(
      { id: PROVIDER_USER_ID },
      TASK_ID,
      {
        amountMinorUnits: 150000,
        currency: "INR",
        message: "I can do this.",
        validUntil: FUTURE,
        terms: {},
      },
      { database, now: NOW },
    );

    expect(offer.status).toBe("submitted");
    expect(offer.providerDisplayName).toBe("Asha Provider");
    expect(offer.amountMinorUnits).toBe(150000);

    const insertedOffers = inserted.get(offers);
    expect(insertedOffers).toHaveLength(1);
    expect(insertedOffers[0].status).toBe("submitted");
    expect(insertedOffers[0].providerProfileId).toBe(PROVIDER_ID);

    const taskUpdate = updates.find((update) => update.table === tasks);
    expect(taskUpdate.values.status).toBe("offers_received");

    const candidateUpdate = updates.find(
      (update) => update.table === matchCandidates,
    );
    expect(candidateUpdate.values.status).toBe("offered");

    const audit = inserted.get(auditLogs);
    expect(audit).toHaveLength(1);
    expect(audit[0].action).toBe(AUDIT_ACTIONS.TASK_OFFERS_RECEIVED);
    expect(audit[0].metadata.offerId).toBe(insertedOffers[0].id);
    expect(audit[0].metadata.toStatus).toBe("offers_received");

    const notification = inserted.get(notifications);
    expect(notification).toHaveLength(1);
    expect(notification[0]).toMatchObject({
      userId: CUSTOMER_ID,
      taskId: TASK_ID,
      type: "offer_received",
      data: {
        kind: "offer",
        offerId: insertedOffers[0].id,
        providerProfileId: PROVIDER_ID,
      },
    });
  });

  it("keeps an offers_received task in place", async () => {
    const { database, updates } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask({ status: "offers_received" })]],
        [providerProfiles, [approvedProfile()]],
        [offers, []],
      ]),
    );

    await createOffer(
      { id: PROVIDER_USER_ID },
      TASK_ID,
      { amountMinorUnits: 150000, currency: "INR", message: null, validUntil: null, terms: {} },
      { database, now: NOW },
    );

    expect(updates.find((update) => update.table === tasks)).toBeUndefined();
  });

  it("rejects unapproved providers", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask()]],
        [providerProfiles, [approvedProfile({ status: "pending" })]],
      ]),
    );

    await expect(
      createOffer(
        { id: PROVIDER_USER_ID },
        TASK_ID,
        { amountMinorUnits: 150000, currency: "INR" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(ProviderNotApprovedError);
  });

  it("rejects offers on the provider's own task", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask({ customerId: PROVIDER_USER_ID })]],
        [providerProfiles, [approvedProfile()]],
      ]),
    );

    await expect(
      createOffer(
        { id: PROVIDER_USER_ID },
        TASK_ID,
        { amountMinorUnits: 150000, currency: "INR" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferOwnTaskError);
  });

  it("rejects tasks that are not open for offers", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask({ status: "assigned" })]],
        [providerProfiles, [approvedProfile()]],
      ]),
    );

    await expect(
      createOffer(
        { id: PROVIDER_USER_ID },
        TASK_ID,
        { amountMinorUnits: 150000, currency: "INR" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferNotAllowedError);
  });

  it("rejects a second submitted offer from the same provider", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask()]],
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow()]],
      ]),
    );

    await expect(
      createOffer(
        { id: PROVIDER_USER_ID },
        TASK_ID,
        { amountMinorUnits: 150000, currency: "INR" },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferConflictError);
  });

  it("rejects a valid-until date in the past", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask()]],
        [providerProfiles, [approvedProfile()]],
        [offers, []],
      ]),
    );

    await expect(
      createOffer(
        { id: PROVIDER_USER_ID },
        TASK_ID,
        { amountMinorUnits: 150000, currency: "INR", validUntil: PAST },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferValidationError);
  });
});

describe("listTaskOffers", () => {
  it("returns offers with provider names to the task owner", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [tasks, [matchingTask()]],
        [offers, [offerRow()]],
      ]),
    );

    const result = await listTaskOffers({ id: CUSTOMER_ID }, TASK_ID, {
      database,
    });

    expect(result).toHaveLength(1);
    expect(result[0].providerDisplayName).toBe("Asha Provider");
    expect(result[0].amountMinorUnits).toBe(150000);
  });

  it("rejects non-owners", async () => {
    const { database } = createFakeDatabase(
      new Map([[tasks, [matchingTask()]], [offers, [offerRow()]]]),
    );

    await expect(
      listTaskOffers({ id: OTHER_USER_ID }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws when the task is missing", async () => {
    const { database } = createFakeDatabase(new Map([[tasks, []]]));

    await expect(
      listTaskOffers({ id: CUSTOMER_ID }, TASK_ID, { database }),
    ).rejects.toBeInstanceOf(TaskNotFoundError);
  });
});

describe("getOffer", () => {
  it("lets the customer read an offer", async () => {
    const { database } = createFakeDatabase(
      new Map([[offers, [offerRow()]]]),
    );

    const result = await getOffer({ id: CUSTOMER_ID }, OFFER_ID, { database });

    expect(result.id).toBe(OFFER_ID);
    expect(result).not.toHaveProperty("customerId");
  });

  it("lets the owning provider read an offer", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [offers, [offerRow()]],
        [providerProfiles, [approvedProfile()]],
      ]),
    );

    const result = await getOffer({ id: PROVIDER_USER_ID }, OFFER_ID, {
      database,
    });

    expect(result.providerProfileId).toBe(PROVIDER_ID);
  });

  it("rejects unrelated users", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [offers, [offerRow()]],
        [
          providerProfiles,
          [approvedProfile({ id: OTHER_PROVIDER_ID, userId: OTHER_USER_ID })],
        ],
      ]),
    );

    await expect(
      getOffer({ id: OTHER_USER_ID }, OFFER_ID, { database }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("throws when the offer is missing", async () => {
    const { database } = createFakeDatabase(new Map([[offers, []]]));

    await expect(
      getOffer({ id: CUSTOMER_ID }, OFFER_ID, { database }),
    ).rejects.toBeInstanceOf(OfferNotFoundError);
  });
});

describe("updateOffer", () => {
  it("updates a submitted offer owned by the provider", async () => {
    const { database, updates } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow()]],
      ]),
    );

    const result = await updateOffer(
      { id: PROVIDER_USER_ID },
      OFFER_ID,
      { amountMinorUnits: 175000, message: "Updated" },
      { database, now: NOW },
    );

    expect(result.amountMinorUnits).toBe(175000);
    expect(result.message).toBe("Updated");
    expect(result.providerDisplayName).toBe("Asha Provider");

    const update = updates.find((entry) => entry.table === offers);
    expect(update.values.amountMinorUnits).toBe(175000);
  });

  it("rejects offers that are not submitted", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow({ status: "withdrawn" })]],
      ]),
    );

    await expect(
      updateOffer(
        { id: PROVIDER_USER_ID },
        OFFER_ID,
        { amountMinorUnits: 175000 },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferNotEditableError);
  });

  it("rejects a different provider", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [
          providerProfiles,
          [approvedProfile({ id: OTHER_PROVIDER_ID, userId: OTHER_USER_ID })],
        ],
        [offers, [offerRow()]],
      ]),
    );

    await expect(
      updateOffer(
        { id: OTHER_USER_ID },
        OFFER_ID,
        { amountMinorUnits: 175000 },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a past valid-until on update", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow()]],
      ]),
    );

    await expect(
      updateOffer(
        { id: PROVIDER_USER_ID },
        OFFER_ID,
        { validUntil: PAST },
        { database, now: NOW },
      ),
    ).rejects.toBeInstanceOf(OfferValidationError);
  });
});

describe("withdrawOffer", () => {
  it("withdraws a submitted offer", async () => {
    const { database, updates } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow()]],
      ]),
    );

    const result = await withdrawOffer({ id: PROVIDER_USER_ID }, OFFER_ID, {
      database,
      now: NOW,
    });

    expect(result.status).toBe("withdrawn");
    const update = updates.find((entry) => entry.table === offers);
    expect(update.values.status).toBe("withdrawn");
    expect(update.values.withdrawnAt).toBe(NOW);
  });

  it("is idempotent for an already withdrawn offer", async () => {
    const { database, updates } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow({ status: "withdrawn", withdrawnAt: NOW })]],
      ]),
    );

    const result = await withdrawOffer({ id: PROVIDER_USER_ID }, OFFER_ID, {
      database,
      now: NOW,
    });

    expect(result.status).toBe("withdrawn");
    expect(updates).toHaveLength(0);
  });

  it("rejects accepted offers", async () => {
    const { database } = createFakeDatabase(
      new Map([
        [providerProfiles, [approvedProfile()]],
        [offers, [offerRow({ status: "accepted" })]],
      ]),
    );

    await expect(
      withdrawOffer({ id: PROVIDER_USER_ID }, OFFER_ID, {
        database,
        now: NOW,
      }),
    ).rejects.toBeInstanceOf(OfferNotWithdrawableError);
  });
});
