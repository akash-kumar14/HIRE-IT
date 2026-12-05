import { describe, expect, it } from "vitest";
import {
  EARTH_RADIUS_METERS,
  GEO_DISTANCE_UNIT,
  GeoInputError,
  boundingBoxForRadius,
  haversineDistanceMeters,
  isWithinBoundingBox,
  isWithinRadius,
  matchServiceArea,
  normalizeCoordinate,
} from "@/modules/matching/geo.js";

const AGRA = { latitude: 27.1767, longitude: 78.0081 };
const ONE_DEGREE_METERS = (EARTH_RADIUS_METERS * Math.PI) / 180;

describe("normalizeCoordinate", () => {
  it("accepts numeric strings returned by the database", () => {
    expect(
      normalizeCoordinate({ latitude: "27.1767000", longitude: "78.0081000" }),
    ).toEqual({ latitude: 27.1767, longitude: 78.0081 });
  });

  it("accepts lat/lng aliases", () => {
    expect(normalizeCoordinate({ lat: 27.1767, lng: 78.0081 })).toEqual(AGRA);
  });

  it("rejects out-of-range latitude and longitude", () => {
    expect(() => normalizeCoordinate({ latitude: 90.1, longitude: 0 })).toThrow(
      GeoInputError,
    );
    expect(() => normalizeCoordinate({ latitude: 0, longitude: -180.1 })).toThrow(
      GeoInputError,
    );
  });

  it("rejects missing and non-finite coordinates", () => {
    expect(() => normalizeCoordinate({ latitude: 1 })).toThrow(GeoInputError);
    expect(() =>
      normalizeCoordinate({ latitude: Number.NaN, longitude: 0 }),
    ).toThrow(GeoInputError);
  });
});

describe("haversineDistanceMeters", () => {
  it("returns zero for the same point", () => {
    expect(haversineDistanceMeters(AGRA, AGRA)).toBe(0);
  });

  it("matches one degree of arc at the equator", () => {
    const distance = haversineDistanceMeters(
      { latitude: 0, longitude: 0 },
      { latitude: 0, longitude: 1 },
    );

    expect(distance).toBeCloseTo(ONE_DEGREE_METERS, 1);
    expect(
      haversineDistanceMeters(
        { latitude: 0, longitude: 0 },
        { latitude: 1, longitude: 0 },
      ),
    ).toBeCloseTo(ONE_DEGREE_METERS, 1);
  });

  it("is symmetric", () => {
    const forward = haversineDistanceMeters(
      AGRA,
      { latitude: 28.6139, longitude: 77.209 },
    );
    const reverse = haversineDistanceMeters(
      { latitude: 28.6139, longitude: 77.209 },
      AGRA,
    );

    expect(forward).toBeCloseTo(reverse, 6);
    expect(forward).toBeGreaterThan(150000);
    expect(forward).toBeLessThan(200000);
  });
});

describe("isWithinRadius", () => {
  it("includes points inside the radius and excludes points outside", () => {
    const nearby = { latitude: 27.18, longitude: 78.01 };
    const far = { latitude: 28.6139, longitude: 77.209 };

    expect(isWithinRadius(AGRA, nearby, 1000)).toBe(true);
    expect(isWithinRadius(AGRA, far, 1000)).toBe(false);
  });

  it("treats the boundary as inclusive", () => {
    const distance = haversineDistanceMeters(AGRA, {
      latitude: 27.2,
      longitude: 78.03,
    });

    expect(isWithinRadius(AGRA, { latitude: 27.2, longitude: 78.03 }, distance)).toBe(
      true,
    );
  });

  it("rejects non-positive radii", () => {
    expect(() => isWithinRadius(AGRA, AGRA, 0)).toThrow(GeoInputError);
    expect(() => isWithinRadius(AGRA, AGRA, -1)).toThrow(GeoInputError);
  });
});

describe("boundingBoxForRadius", () => {
  it("contains the center and every point within the radius", () => {
    const radius = 5000;
    const box = boundingBoxForRadius(AGRA, radius);

    expect(box.unit).toBe(GEO_DISTANCE_UNIT);
    expect(isWithinBoundingBox(AGRA, box)).toBe(true);

    for (let bearing = 0; bearing < 360; bearing += 30) {
      const radians = (bearing * Math.PI) / 180;
      const offset = radius / EARTH_RADIUS_METERS;
      const point = {
        latitude: AGRA.latitude + offset * Math.cos(radians) * (180 / Math.PI),
        longitude: AGRA.longitude + offset * Math.sin(radians) * (180 / Math.PI),
      };

      expect(isWithinBoundingBox(point, box)).toBe(true);
    }
  });

  it("widens longitude near the pole", () => {
    const box = boundingBoxForRadius({ latitude: 89.9, longitude: 10 }, 50000);

    expect(box.minLongitude).toBe(-180);
    expect(box.maxLongitude).toBe(180);
  });

  it("returns the full longitude range when the box crosses the antimeridian", () => {
    const box = boundingBoxForRadius({ latitude: 0, longitude: 179.9 }, 50000);

    expect(box.minLongitude).toBe(-180);
    expect(box.maxLongitude).toBe(180);
  });

  it("rejects invalid radius and bounds", () => {
    expect(() => boundingBoxForRadius(AGRA, 0)).toThrow(GeoInputError);
    expect(() =>
      isWithinBoundingBox(AGRA, {
        minLatitude: 10,
        maxLatitude: 5,
        minLongitude: 0,
        maxLongitude: 1,
      }),
    ).toThrow(GeoInputError);
  });
});

describe("matchServiceArea", () => {
  it("reports distance and radius membership", () => {
    const inside = matchServiceArea(AGRA, {
      latitude: "27.18",
      longitude: "78.01",
      radiusMeters: 2000,
    });
    const outside = matchServiceArea(AGRA, {
      latitude: "28.6139",
      longitude: "77.2090",
      radiusMeters: 2000,
    });

    expect(inside.withinRadius).toBe(true);
    expect(inside.radiusMeters).toBe(2000);
    expect(inside.unit).toBe(GEO_DISTANCE_UNIT);
    expect(inside.distanceMeters).toBeLessThan(2000);
    expect(outside.withinRadius).toBe(false);
    expect(outside.distanceMeters).toBeGreaterThan(2000);
  });

  it("requires an area radius", () => {
    expect(() =>
      matchServiceArea(AGRA, { latitude: 27.18, longitude: 78.01 }),
    ).toThrow(GeoInputError);
  });
});
