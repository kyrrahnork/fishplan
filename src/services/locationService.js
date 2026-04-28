const { haversineDistanceMiles } = require('../utils/haversine');
const { getAllLocations } = require('../data/locations');
const { getDriveTimes } = require('./googleMapsClient');

/**
 * Average assumed driving speed in miles per hour, used to convert
 * a maximum drive-time budget into an approximate straight-line distance.
 */
const AVERAGE_SPEED_MPH = 50;

/**
 * Safety multiplier applied to the straight-line distance threshold so that
 * the pre-filter never discards a location that could be reachable by road.
 * Roads are always longer than the straight-line distance, so a generous
 * multiplier avoids false negatives.
 */
const DISTANCE_MULTIPLIER = 1.5;

/**
 * Eliminates fishing locations that are obviously too far away to reach
 * within the given drive-time budget.  Uses Haversine (straight-line)
 * distance with a generous multiplier so that no reachable location is
 * accidentally excluded (no false negatives).
 *
 * @param {{ latitude: number, longitude: number }} origin
 *   The user's starting point.
 * @param {number} maxDriveTimeMinutes
 *   Maximum one-way driving time in minutes.
 * @param {import('../models/FishingLocation').FishingLocation[]} allLocations
 *   The full set of candidate fishing locations.
 * @returns {import('../models/FishingLocation').FishingLocation[]}
 *   Locations that *might* be reachable (straight-line check passed).
 */
function preFilterLocations(origin, maxDriveTimeMinutes, allLocations) {
  const maxDistanceMiles =
    (maxDriveTimeMinutes / 60) * AVERAGE_SPEED_MPH * DISTANCE_MULTIPLIER;

  return allLocations.filter((loc) => {
    const distance = haversineDistanceMiles(
      origin.latitude,
      origin.longitude,
      loc.latitude,
      loc.longitude,
    );
    return distance <= maxDistanceMiles;
  });
}

/**
 * Finds all fishing locations reachable from the given origin within the
 * specified maximum one-way drive time.
 *
 * Flow:
 *  1. Load all known fishing locations
 *  2. Pre-filter using straight-line distance to reduce API calls
 *  3. Get actual drive times via Google Maps Distance Matrix API
 *  4. Keep only locations where driveTimeMinutes <= maxDriveTimeMinutes
 *
 * @param {{ latitude: number, longitude: number }} origin
 *   The user's starting point.
 * @param {number} maxDriveTimeMinutes
 *   Maximum one-way driving time in minutes.
 * @param {object} [deps] - Optional dependency overrides (for testing).
 * @param {Function} [deps.getAllLocations] - Override for getAllLocations.
 * @param {Function} [deps.getDriveTimes] - Override for getDriveTimes.
 * @returns {Promise<Array<{ location: import('../models/FishingLocation').FishingLocation, driveTimeMinutes: number, driveDistanceMiles: number }>>}
 *   Locations reachable within the drive-time budget, enriched with driving info.
 */
async function getReachableLocations(origin, maxDriveTimeMinutes, deps = {}) {
  const locationsLoader = deps.getAllLocations || getAllLocations;
  const driveTimeFetcher = deps.getDriveTimes || getDriveTimes;

  const allLocations = locationsLoader();
  const candidates = preFilterLocations(origin, maxDriveTimeMinutes, allLocations);

  if (candidates.length === 0) {
    return [];
  }

  const driveTimeResults = await driveTimeFetcher(origin, candidates);

  // Build a lookup from locationId → drive time result for efficient matching
  const driveTimeMap = new Map();
  for (const result of driveTimeResults) {
    driveTimeMap.set(result.locationId, result);
  }

  const reachable = [];
  for (const loc of candidates) {
    const driveInfo = driveTimeMap.get(loc.id);
    if (driveInfo && driveInfo.driveTimeMinutes <= maxDriveTimeMinutes) {
      reachable.push({
        location: loc,
        driveTimeMinutes: driveInfo.driveTimeMinutes,
        driveDistanceMiles: driveInfo.driveDistanceMiles,
      });
    }
  }

  return reachable;
}

module.exports = { preFilterLocations, getReachableLocations, AVERAGE_SPEED_MPH, DISTANCE_MULTIPLIER };
