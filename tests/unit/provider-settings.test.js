import { describe, expect, it } from "vitest";
import {
  availabilityExceptions,
  providerAvailability,
} from "@/lib/db/schema/bookings.js";
import {
  providerProfiles,
  providerServiceAreas,
} from "@/lib/db/schema/providers.js";
import { ProviderProfileNotFoundError } from "@/modules/providers/provider-applications.service.js";
import {
  AvailabilityExceptionNotFoundError,
  ProviderNotApprovedError,
  ServiceAreaNotFoundError,
  createOwnAvailabilityException,
  createOwnServiceArea,
  deleteOwnAvailabilityException,
  deleteOwnServiceArea,
  getOwnAvailability,
  replaceWeeklyAvailability,
  setOwnAvailability,
} from "@/modules/providers/provider-settings.service.js";
import {
  validateAvailabilityExceptionCreate,
  validateAvailabilityToggle,
  validateServiceAreaCreate,
  validateWeeklyAvailability,
} from "@/modules/providers/provider-settings.validation.js";

const USER_ID = "6e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f31";
const PROFILE_ID = "7e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f32";
const AREA_ID = "8e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f33";
const user = { id: USER_ID };

function rowsResult(rows) {
  return {
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    orderBy: () => rowsResult(rows),
    limit: () => rowsResult(rows),
    offset: () => rowsResult(rows),
  };
}

function mutationResult(rows) {
  return {
    then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
    returning: async () => rows,
  };
}

function createFakeDatabase({
  status = "approved",
  hasProfile = true,
  areas = [],
  slots = [],
  exceptions = [],
  exceptionDeleteResult = null,
  areaExists = true,
} = {}) {
  const now = new Date();
  const profile = {
    id: PROFILE_ID,
    userId: USER_ID,
    displayName: "Provider",
    status,
    isAvailable: false,
    createdAt: now,
    updatedAt: now,
  };
  const state = {
    operations: [],
    profileUpdates: [],
    areaUpdates: [],
    insertedAreas: [],
    insertedSlots: [],
    insertedExceptions: [],
  };
  const database = {
    select: (fields) => ({
      from: (table) => {
        let rows = [];

        if (table === providerProfiles) rows = hasProfile ? [profile] : [];
        if (table === providerServiceAreas) {
          rows = fields?.total ? [{ total: areas.length }] : areas;
        }
        if (table === providerAvailability) {
          rows = fields?.total ? [{ total: slots.length }] : slots;
        }
        if (table === availabilityExceptions) rows = exceptions;

        return { where: () => rowsResult(rows) };
      },
    }),
    update: (table) => ({
      set: (values) => ({
        where: () => {
          if (table === providerProfiles) {
            state.profileUpdates.push(values);
            return mutationResult([{ ...profile, ...values }]);
          }

          state.areaUpdates.push(values);
          return mutationResult([]);
        },
      }),
    }),
    delete: (table) => ({
      where: () => {
        state.operations.push("delete");

        if (table === availabilityExceptions) {
          return mutationResult(
            exceptionDeleteResult ? [exceptionDeleteResult] : [],
          );
        }

        return mutationResult([]);
      },
    }),
    insert: (table) => ({
      values: (values) => ({
        returning: async () => {
          state.operations.push("insert");
          const rows = Array.isArray(values) ? values : [values];

          if (table === providerServiceAreas) state.insertedAreas.push(...rows);
          if (table === providerAvailability) state.insertedSlots.push(...rows);
          if (table === availabilityExceptions) {
            state.insertedExceptions.push(...rows);
          }

          return rows.map((row, index) => ({
            id: `${AREA_ID.slice(0, -1)}${index}`,
            ...row,
          }));
        },
      }),
    }),
    transaction: async (callback) => callback(database),
  };

  return { database, profile, state };
}

const serviceAreaInput = {
  label: "Agra Cantt",
  latitude: "27.17667",
  longitude: "78.00807",
  radiusMeters: 5000,
  isPrimary: true,
};

const weeklyInput = {
  slots: [
    {
      dayOfWeek: 1,
      startTime: "09:00",
      endTime: "18:00",
      timezone: "Asia/Kolkata",
      isAvailable: true,
    },
  ],
};

const exceptionInput = {
  startsAt: "2026-12-10T09:00:00.000Z",
  endsAt: "2026-12-10T13:00:00.000Z",
  reason: "  Training  ",
};

describe("provider settings validation", () => {
  it("normalizes service area coordinates and booleans", () => {
    expect(validateServiceAreaCreate(serviceAreaInput)).toEqual(serviceAreaInput);
    expect(
      validateServiceAreaCreate({ ...serviceAreaInput, latitude: 27.17667, isPrimary: undefined }),
    ).toMatchObject({ latitude: "27.17667", isPrimary: false });
  });

  it("rejects invalid service areas", () => {
    expect(() =>
      validateServiceAreaCreate({ ...serviceAreaInput, radiusMeters: 0 }),
    ).toThrow("Radius must be an integer between 1 and 100000 meters.");
    expect(() =>
      validateServiceAreaCreate({ ...serviceAreaInput, latitude: 91 }),
    ).toThrow("Latitude is out of range.");
  });

  it("requires a boolean availability toggle", () => {
    expect(validateAvailabilityToggle({ isAvailable: false })).toEqual({
      isAvailable: false,
    });
    expect(() => validateAvailabilityToggle({ isAvailable: "yes" })).toThrow(
      "Is available must be a boolean.",
    );
  });

  it("validates weekly slots and rejects duplicate times", () => {
    expect(validateWeeklyAvailability(weeklyInput)).toEqual(weeklyInput);

    const slot = weeklyInput.slots[0];

    expect(() =>
      validateWeeklyAvailability({ slots: [slot, slot] }),
    ).toThrow("Duplicate weekly slots are not allowed.");
    expect(() =>
      validateWeeklyAvailability({
        slots: [{ ...slot, startTime: "18:00", endTime: "09:00" }],
      }),
    ).toThrow("End time must be after start time.");
    expect(() =>
      validateWeeklyAvailability({ slots: [{ ...slot, timezone: "Mars/Base" }] }),
    ).toThrow("Timezone must be a valid IANA timezone.");
  });

  it("validates availability exceptions as absolute windows", () => {
    expect(validateAvailabilityExceptionCreate(exceptionInput)).toEqual({
      startsAt: new Date(exceptionInput.startsAt),
      endsAt: new Date(exceptionInput.endsAt),
      isAvailable: false,
      reason: "Training",
    });
    expect(
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        isAvailable: true,
        reason: undefined,
      }),
    ).toMatchObject({ isAvailable: true, reason: null });

    expect(() => validateAvailabilityExceptionCreate({})).toThrow(
      "Starts at must be an ISO timestamp.",
    );
    expect(() =>
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        startsAt: "not-a-date",
      }),
    ).toThrow("Starts at must be an ISO timestamp.");
    expect(() =>
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        startsAt: "2099-01-05",
      }),
    ).toThrow("Starts at must be an ISO timestamp.");
    expect(() =>
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        endsAt: exceptionInput.startsAt,
      }),
    ).toThrow("Ends at must be after starts at.");
    expect(() =>
      validateAvailabilityExceptionCreate({ ...exceptionInput, reason: 42 }),
    ).toThrow("Reason must be a string.");
    expect(() =>
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        reason: "x".repeat(501),
      }),
    ).toThrow("Reason must be at most 500 characters.");
    expect(() =>
      validateAvailabilityExceptionCreate({
        ...exceptionInput,
        isAvailable: "yes",
      }),
    ).toThrow("Is available must be a boolean.");
  });
});

describe("provider settings services", () => {
  it("clears an existing primary area before inserting a new one", async () => {
    const { database, state } = createFakeDatabase();

    const created = await createOwnServiceArea(user, serviceAreaInput, { database });

    expect(created).toMatchObject({
      label: "Agra Cantt",
      latitude: "27.17667",
      isPrimary: true,
    });
    expect(state.areaUpdates).toEqual([
      { isPrimary: false, updatedAt: expect.any(Date) },
    ]);
    expect(state.insertedAreas[0]).toMatchObject({
      providerProfileId: PROFILE_ID,
      isPrimary: true,
    });
  });

  it("only deletes service areas owned by the provider", async () => {
    const { database } = createFakeDatabase({ areaExists: false });

    await expect(deleteOwnServiceArea(user, AREA_ID, { database })).rejects.toBeInstanceOf(
      ServiceAreaNotFoundError,
    );
  });

  it("refuses to enable availability before approval but allows disabling", async () => {
    const pending = createFakeDatabase({ status: "pending" });

    await expect(
      setOwnAvailability(user, { isAvailable: true }, { database: pending.database }),
    ).rejects.toBeInstanceOf(ProviderNotApprovedError);
    expect(pending.state.profileUpdates).toHaveLength(0);

    const approved = createFakeDatabase();
    await expect(
      setOwnAvailability(user, { isAvailable: false }, { database: approved.database }),
    ).resolves.toEqual({ isAvailable: false });
    expect(approved.state.profileUpdates).toEqual([{ isAvailable: false }]);
    expect(approved.state.operations).toEqual([]);
  });

  it("replaces weekly slots in one transaction and can clear them", async () => {
    const { database, state } = createFakeDatabase();

    const result = await replaceWeeklyAvailability(user, weeklyInput, { database });

    expect(state.operations).toEqual(["delete", "insert"]);
    expect(result.weeklySlots[0]).toMatchObject({
      dayOfWeek: 1,
      startTime: "09:00",
      timezone: "Asia/Kolkata",
    });

    const cleared = createFakeDatabase();
    await expect(
      replaceWeeklyAvailability(user, { slots: [] }, { database: cleared.database }),
    ).resolves.toEqual({ weeklySlots: [] });
    expect(cleared.state.operations).toEqual(["delete"]);
  });

  it("maps own availability and reports missing profiles", async () => {
    const slots = [
      {
        id: AREA_ID,
        dayOfWeek: 2,
        startTime: "10:00",
        endTime: "14:00",
        timezone: "Asia/Kolkata",
        isAvailable: true,
      },
    ];
    const exceptions = [
      {
        id: "9e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f34",
        startsAt: new Date(exceptionInput.startsAt),
        endsAt: new Date(exceptionInput.endsAt),
        isAvailable: false,
        reason: "Training",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];
    const { database } = createFakeDatabase({ slots, exceptions });

    await expect(getOwnAvailability(user, { database })).resolves.toEqual({
      isAvailable: false,
      weeklySlots: slots,
      exceptions,
    });

    const missing = createFakeDatabase({ hasProfile: false });
    await expect(getOwnAvailability(user, { database: missing.database })).rejects.toBeInstanceOf(
      ProviderProfileNotFoundError,
    );
  });

  it("creates time-off exceptions for approved providers", async () => {
    const { database, state } = createFakeDatabase();

    const created = await createOwnAvailabilityException(
      user,
      validateAvailabilityExceptionCreate(exceptionInput),
      { database },
    );

    expect(created).toMatchObject({
      startsAt: new Date(exceptionInput.startsAt),
      endsAt: new Date(exceptionInput.endsAt),
      isAvailable: false,
      reason: "Training",
    });
    expect(state.insertedExceptions[0]).toMatchObject({
      providerProfileId: PROFILE_ID,
      startsAt: new Date(exceptionInput.startsAt),
      endsAt: new Date(exceptionInput.endsAt),
      isAvailable: false,
      reason: "Training",
    });

    const pending = createFakeDatabase({ status: "pending" });

    await expect(
      createOwnAvailabilityException(
        user,
        validateAvailabilityExceptionCreate(exceptionInput),
        { database: pending.database },
      ),
    ).rejects.toBeInstanceOf(ProviderNotApprovedError);
    expect(pending.state.insertedExceptions).toHaveLength(0);
  });

  it("deletes only the provider's own exceptions", async () => {
    const exception = {
      id: "9e9c4b17-5a2d-4f68-8b10-7c6d9e2a4f34",
      startsAt: new Date(exceptionInput.startsAt),
      endsAt: new Date(exceptionInput.endsAt),
      isAvailable: false,
      reason: "Training",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const { database, state } = createFakeDatabase({
      exceptionDeleteResult: exception,
    });

    const deleted = await deleteOwnAvailabilityException(
      user,
      exception.id,
      { database },
    );

    expect(deleted.id).toBe(exception.id);
    expect(state.operations).toContain("delete");

    const missing = createFakeDatabase();
    await expect(
      deleteOwnAvailabilityException(user, exception.id, {
        database: missing.database,
      }),
    ).rejects.toBeInstanceOf(AvailabilityExceptionNotFoundError);
  });
});
