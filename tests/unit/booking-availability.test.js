import { describe, expect, it } from "vitest";
import {
  UNAVAILABLE_REASONS,
  evaluateBookingWindow,
} from "@/modules/bookings/booking-availability.js";

const MONDAY_WINDOW = {
  startsAt: new Date("2026-12-07T09:00:00Z"),
  endsAt: new Date("2026-12-07T10:00:00Z"),
};
const MONDAY_SLOT = {
  dayOfWeek: 1,
  startTime: "09:00",
  endTime: "11:00",
  timezone: "UTC",
  isAvailable: true,
};

describe("evaluateBookingWindow", () => {
  it("accepts a window covered by a weekly slot", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [MONDAY_SLOT],
    });

    expect(result.available).toBe(true);
  });

  it("rejects a window outside the weekly schedule", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [{ ...MONDAY_SLOT, startTime: "11:00", endTime: "12:00" }],
    });

    expect(result).toMatchObject({
      available: false,
      reason: UNAVAILABLE_REASONS.OUTSIDE_SCHEDULE,
    });
  });

  it("rejects new bookings when provider availability is disabled", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [MONDAY_SLOT],
      providerAvailable: false,
    });

    expect(result).toMatchObject({
      available: false,
      reason: UNAVAILABLE_REASONS.PROVIDER_DISABLED,
    });
  });

  it("lets an unavailable exception override the weekly schedule", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [MONDAY_SLOT],
      exceptions: [
        {
          startsAt: new Date("2026-12-07T09:30:00Z"),
          endsAt: new Date("2026-12-07T10:30:00Z"),
          isAvailable: false,
        },
      ],
    });

    expect(result).toMatchObject({
      available: false,
      reason: UNAVAILABLE_REASONS.EXCEPTION_BLOCKED,
    });
  });

  it("lets a covering available exception override the weekly schedule", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [],
      exceptions: [
        {
          startsAt: new Date("2026-12-07T08:00:00Z"),
          endsAt: new Date("2026-12-07T12:00:00Z"),
          isAvailable: true,
        },
      ],
    });

    expect(result.available).toBe(true);
  });

  it("does not treat a partial available exception as coverage", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [],
      exceptions: [
        {
          startsAt: new Date("2026-12-07T09:00:00Z"),
          endsAt: new Date("2026-12-07T09:30:00Z"),
          isAvailable: true,
        },
      ],
    });

    expect(result).toMatchObject({
      available: false,
      reason: UNAVAILABLE_REASONS.OUTSIDE_SCHEDULE,
    });
  });

  it("rejects multi-day windows", () => {
    const result = evaluateBookingWindow({
      startsAt: new Date("2026-12-07T23:00:00Z"),
      endsAt: new Date("2026-12-08T01:00:00Z"),
      timezone: "UTC",
      weeklySlots: [MONDAY_SLOT],
    });

    expect(result).toMatchObject({
      available: false,
      reason: UNAVAILABLE_REASONS.MULTI_DAY,
    });
  });

  it("uses the provider timezone when matching weekdays", () => {
    const result = evaluateBookingWindow({
      startsAt: new Date("2026-12-07T20:00:00Z"),
      endsAt: new Date("2026-12-07T20:30:00Z"),
      timezone: "Asia/Kolkata",
      weeklySlots: [
        {
          dayOfWeek: 2,
          startTime: "01:00",
          endTime: "02:00",
          timezone: "Asia/Kolkata",
          isAvailable: true,
        },
      ],
    });

    expect(result.available).toBe(true);
  });

  it("evaluates each weekly slot in its own timezone", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [
        {
          dayOfWeek: 1,
          startTime: "14:30",
          endTime: "15:30",
          timezone: "Asia/Kolkata",
          isAvailable: true,
        },
      ],
    });

    expect(result.available).toBe(true);
  });

  it("ignores slots marked unavailable", () => {
    const result = evaluateBookingWindow({
      ...MONDAY_WINDOW,
      timezone: "UTC",
      weeklySlots: [{ ...MONDAY_SLOT, isAvailable: false }],
    });

    expect(result.available).toBe(false);
  });
});
