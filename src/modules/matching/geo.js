export const GEO_DISTANCE_UNIT = "meters";

export const EARTH_RADIUS_METERS = 6371008.8;

const DEGREES_PER_RADIAN = 180 / Math.PI;
const RIGHT_ANGLE_DEGREES = 90;
const STRAIGHT_ANGLE_DEGREES = 180;

export class GeoInputError extends Error {
  constructor(message) {
    super(message);
    this.name = "GeoInputError";
    this.code = "INVALID_GEO_INPUT";
    this.status = 422;
  }
}

function toFiniteNumber(value, field) {
  const number = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(number)) {
    throw new GeoInputError(`${field} must be a finite number.`);
  }

  return number;
}

function toRadians(degrees) {
  return (degrees / STRAIGHT_ANGLE_DEGREES) * Math.PI;
}

export function normalizeCoordinate(point, label = "coordinate") {
  if (!point || typeof point !== "object") {
    throw new GeoInputError(`${label} must be an object with latitude and longitude.`);
  }

  const latitude = toFiniteNumber(
    point.latitude ?? point.lat,
    `${label}.latitude`,
  );
  const longitude = toFiniteNumber(
    point.longitude ?? point.lng ?? point.lon,
    `${label}.longitude`,
  );

  if (latitude < -RIGHT_ANGLE_DEGREES || latitude > RIGHT_ANGLE_DEGREES) {
    throw new GeoInputError(`${label}.latitude must be between -90 and 90.`);
  }

  if (longitude < -STRAIGHT_ANGLE_DEGREES || longitude > STRAIGHT_ANGLE_DEGREES) {
    throw new GeoInputError(`${label}.longitude must be between -180 and 180.`);
  }

  return { latitude, longitude };
}

function requirePositiveRadius(radiusMeters) {
  const radius = toFiniteNumber(radiusMeters, "radiusMeters");

  if (radius <= 0) {
    throw new GeoInputError("radiusMeters must be greater than 0.");
  }

  return radius;
}

export function haversineDistanceMeters(from, to) {
  const start = normalizeCoordinate(from, "from");
  const end = normalizeCoordinate(to, "to");

  const deltaLatitude = toRadians(end.latitude - start.latitude);
  const deltaLongitude = toRadians(end.longitude - start.longitude);
  const startLatitude = toRadians(start.latitude);
  const endLatitude = toRadians(end.latitude);

  const sinLatitude = Math.sin(deltaLatitude / 2);
  const sinLongitude = Math.sin(deltaLongitude / 2);
  const haversine =
    sinLatitude * sinLatitude +
    Math.cos(startLatitude) *
      Math.cos(endLatitude) *
      sinLongitude *
      sinLongitude;

  return (
    2 *
    EARTH_RADIUS_METERS *
    Math.asin(Math.min(1, Math.sqrt(Math.max(0, haversine))))
  );
}

export function isWithinRadius(from, to, radiusMeters) {
  const radius = requirePositiveRadius(radiusMeters);

  return haversineDistanceMeters(from, to) <= radius;
}

export function boundingBoxForRadius(point, radiusMeters) {
  const center = normalizeCoordinate(point, "point");
  const radius = requirePositiveRadius(radiusMeters);

  const latitudeDelta = (radius / EARTH_RADIUS_METERS) * DEGREES_PER_RADIAN;
  const minLatitude = Math.max(
    -RIGHT_ANGLE_DEGREES,
    center.latitude - latitudeDelta,
  );
  const maxLatitude = Math.min(
    RIGHT_ANGLE_DEGREES,
    center.latitude + latitudeDelta,
  );

  let longitudeDelta = STRAIGHT_ANGLE_DEGREES;
  const reachesPole =
    minLatitude <= -RIGHT_ANGLE_DEGREES ||
    maxLatitude >= RIGHT_ANGLE_DEGREES;

  if (!reachesPole) {
    const farthestLatitude = Math.max(
      Math.abs(minLatitude),
      Math.abs(maxLatitude),
    );
    const cosine = Math.cos(toRadians(farthestLatitude));

    longitudeDelta =
      cosine <= 0
        ? STRAIGHT_ANGLE_DEGREES
        : (radius / (EARTH_RADIUS_METERS * cosine)) * DEGREES_PER_RADIAN;
  }

  let minLongitude = center.longitude - longitudeDelta;
  let maxLongitude = center.longitude + longitudeDelta;

  if (
    minLongitude < -STRAIGHT_ANGLE_DEGREES ||
    maxLongitude > STRAIGHT_ANGLE_DEGREES
  ) {
    minLongitude = -STRAIGHT_ANGLE_DEGREES;
    maxLongitude = STRAIGHT_ANGLE_DEGREES;
  }

  return {
    minLatitude,
    maxLatitude,
    minLongitude,
    maxLongitude,
    unit: GEO_DISTANCE_UNIT,
  };
}

export function isWithinBoundingBox(point, box) {
  const target = normalizeCoordinate(point, "point");

  if (!box || typeof box !== "object") {
    throw new GeoInputError("box must be an object with min/max bounds.");
  }

  const minLatitude = toFiniteNumber(box.minLatitude, "box.minLatitude");
  const maxLatitude = toFiniteNumber(box.maxLatitude, "box.maxLatitude");
  const minLongitude = toFiniteNumber(box.minLongitude, "box.minLongitude");
  const maxLongitude = toFiniteNumber(box.maxLongitude, "box.maxLongitude");

  if (minLatitude > maxLatitude || minLongitude > maxLongitude) {
    throw new GeoInputError("box minimum bounds must not exceed maximum bounds.");
  }

  return (
    target.latitude >= minLatitude &&
    target.latitude <= maxLatitude &&
    target.longitude >= minLongitude &&
    target.longitude <= maxLongitude
  );
}

export function matchServiceArea(point, area) {
  if (!area || typeof area !== "object") {
    throw new GeoInputError("area must be an object with coordinates and radiusMeters.");
  }

  const radiusMeters = requirePositiveRadius(area.radiusMeters);
  const distanceMeters = haversineDistanceMeters(point, area);

  return {
    distanceMeters,
    radiusMeters,
    withinRadius: distanceMeters <= radiusMeters,
    unit: GEO_DISTANCE_UNIT,
  };
}
