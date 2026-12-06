const WEEKDAY_INDEX = Object.freeze({
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
});

export const UNAVAILABLE_REASONS = Object.freeze({
  PROVIDER_DISABLED: "PROVIDER_DISABLED",
  EXCEPTION_BLOCKED: "EXCEPTION_BLOCKED",
  MULTI_DAY: "MULTI_DAY",
  OUTSIDE_SCHEDULE: "OUTSIDE_SCHEDULE",
});

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = part.value;
    }
  }

  return {
    dateKey: `${values.year}-${values.month}-${values.day}`,
    dayOfWeek: WEEKDAY_INDEX[values.weekday],
    secondsOfDay:
      Number(values.hour) * 3600 + Number(values.minute) * 60 + Number(values.second),
  };
}

function timeToSeconds(value) {
  const [hours, minutes] = value.split(":").map(Number);

  return hours * 3600 + minutes * 60;
}

function overlaps(start, end, windowStart, windowEnd) {
  return start < windowEnd && end > windowStart;
}

function covers(start, end, windowStart, windowEnd) {
  return start <= windowStart && end >= windowEnd;
}

export function evaluateBookingWindow({
  startsAt,
  endsAt,
  timezone,
  weeklySlots = [],
  exceptions = [],
  providerAvailable = true,
}) {
  if (!providerAvailable) {
    return {
      available: false,
      reason: UNAVAILABLE_REASONS.PROVIDER_DISABLED,
      message: "Provider availability is currently disabled.",
    };
  }

  const blockingException = exceptions.find(
    (exception) =>
      exception.isAvailable === false &&
      overlaps(
        exception.startsAt.getTime(),
        exception.endsAt.getTime(),
        startsAt.getTime(),
        endsAt.getTime(),
      ),
  );

  if (blockingException) {
    return {
      available: false,
      reason: UNAVAILABLE_REASONS.EXCEPTION_BLOCKED,
      message: "The provider is unavailable during the requested window.",
    };
  }

  const coveringException = exceptions.find(
    (exception) =>
      exception.isAvailable === true &&
      covers(
        exception.startsAt.getTime(),
        exception.endsAt.getTime(),
        startsAt.getTime(),
        endsAt.getTime(),
      ),
  );

  if (coveringException) {
    return { available: true, reason: null, message: null };
  }

  const start = zonedParts(startsAt, timezone);
  const end = zonedParts(endsAt, timezone);

  if (start.dateKey !== end.dateKey) {
    return {
      available: false,
      reason: UNAVAILABLE_REASONS.MULTI_DAY,
      message: "Bookings must start and end on the same local day.",
    };
  }

  const covered = weeklySlots.some((slot) => {
    if (slot.isAvailable === false) {
      return false;
    }

    const slotStart = zonedParts(startsAt, slot.timezone);
    const slotEnd = zonedParts(endsAt, slot.timezone);

    if (
      slotStart.dateKey !== slotEnd.dateKey ||
      slot.dayOfWeek !== slotStart.dayOfWeek
    ) {
      return false;
    }

    return (
      slotStart.secondsOfDay >= timeToSeconds(slot.startTime) &&
      slotEnd.secondsOfDay <= timeToSeconds(slot.endTime)
    );
  });

  if (!covered) {
    return {
      available: false,
      reason: UNAVAILABLE_REASONS.OUTSIDE_SCHEDULE,
      message: "The requested window is outside the provider's weekly availability.",
    };
  }

  return { available: true, reason: null, message: null };
}
