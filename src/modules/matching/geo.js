/**
 * Geographic matching helper for ADR-113.
 * 
 * Supports two implementations:
 * 1. PostGIS: `geography(Point, 4326)` columns with GiST indexes
 * 2. Numeric coordinates: `numeric(10,7)` lat/lng with haversine filtering
 * 
 * The choice between (1) and (2) is deferred pending Neon PostGIS verification.
 * This module currently implements option (2) as the default, schema-compatible approach.
 */

const EARTH_RADIUS_METERS = 6371000;

/**
 * Calculate haversine distance between two points in meters.
 * 
 * @param {number} lat1 - Latitude of point 1 in degrees
 * @param {number} lng1 - Longitude of point 1 in degrees
 * @param {number} lat2 - Latitude of point 2 in degrees
 * @param {number} lng2 - Longitude of point 2 in degrees
 * @returns {number} Distance in meters
 */
export function haversineDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;

  const lat1Rad = toRad(lat1);
  const lat2Rad = toRad(lat2);
  const deltaLat = toRad(lat2 - lat1);
  const deltaLng = toRad(lng2 - lng1);

  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1Rad) * Math.cos(lat2Rad) * Math.sin(deltaLng / 2) ** 2;

  const c = 2 * Math.asin(Math.min(1, Math.sqrt(a)));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Filter providers by maximum distance from a customer location.
 * 
 * @param {Array<Object>} providers - Provider objects with latitude/longitude
 * @param {number} customerLat - Customer latitude in degrees
 * @param {number} customerLng - Customer longitude in degrees
 * @param {number} maxDistanceMeters - Maximum distance in meters (e.g. 50000 for 50km)
 * @returns {Array<Object>} Filtered providers within max distance
 */
export function filterProvidersByDistance(providers, customerLat, customerLng, maxDistanceMeters) {
  return providers.filter((provider) => {
    if (provider.latitude === undefined || provider.longitude === undefined) {
      // Providers without coordinates are considered eligible (remote or pending setup)
      return true;
    }

    const distance = haversineDistanceMeters(
      customerLat,
      customerLng,
      provider.latitude,
      provider.longitude,
    );

    return distance <= maxDistanceMeters;
  });
}

/**
 * Sort providers by proximity to customer location (closest first).
 * 
 * @param {Array<Object>} providers - Provider objects with latitude/longitude
 * @param {number} customerLat - Customer latitude in degrees
 * @param {number} customerLng - Customer longitude in degrees
 * @returns {Array<Object>} Providers sorted by ascending distance
 */
export function sortProvidersByProximity(providers, customerLat, customerLng) {
  const withDistance = providers.map((provider) => {
    if (provider.latitude === undefined || provider.longitude === undefined) {
      return { ...provider, distance: null, proximity: Infinity };
    }

    const distance = haversineDistanceMeters(
      customerLat,
      customerLng,
      provider.latitude,
      provider.longitude,
    );

    return { ...provider, distance, proximity: distance };
  });

  return withDistance.sort((a, b) => {
    // null distances (no coords) sort to the end
    if (a.proximity === Infinity && b.proximity === Infinity) return 0;
    if (a.proximity === Infinity) return 1;
    if (b.proximity === Infinity) return -1;
    return a.proximity - b.proximity;
  });
}

/**
 * Generate a PostGIS-compatible query string for geographic filtering.
 * 
 * Note: This is provided for reference if PostGIS is later enabled.
 * The application currently uses numeric coordinates with haversine filtering.
 * 
 * @param {number} lat - Latitude in degrees
 * @param {number} lng - Longitude in degrees
 * @param {number} maxDistanceMeters - Maximum distance in meters
 * @returns {string} PostGIS WHERE clause fragment
 */
export function postgisDistanceFilter(lat, lng, maxDistanceMeters) {
  // If PostGIS is enabled, this would be:
  // WHERE ST_Distance_Sphere(geography(PointFromText('POINT(:lng :lat)', 4326)), geography_column) <= :maxDistanceMeters
  // For now, we return a note that PostGIS filtering would go here.
  return `-- PostGIS: ST_Distance_Sphere(geography('POINT(${lng} ${lat})'::geography), geography_column) <= ${maxDistanceMeters}`;
}

export default {
  haversineDistanceMeters,
  filterProvidersByDistance,
  sortProvidersByProximity,
  postgisDistanceFilter,
};
