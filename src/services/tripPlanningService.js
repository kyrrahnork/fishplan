const { TripSpot } = require('../models/TripSpot');
const { getReachableLocations } = require('./locationService');
const { getRegulations } = require('./regulationService');

/**
 * Generate a human-readable salmon rules summary showing dates and limits.
 *
 * @param {import('../models/FishingRegulation').FishingRegulation[]} salmonRules
 * @returns {string}
 */
function buildSalmonSummary(salmonRules) {
  return salmonRules.map((s) => {
    const open = s.seasonOpen.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const close = s.seasonClose.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const parts = [`${s.species}: ${open} – ${close}, daily limit ${s.dailyLimit}`];

    if (s.minSize != null) parts.push(`min ${s.minSize}"`);
    if (s.maxSize != null) parts.push(`max ${s.maxSize}"`);
    if (s.gearRestrictions) parts.push(s.gearRestrictions);
    if (s.specialNotes) parts.push(s.specialNotes);

    return parts.join(', ');
  }).join('; ');
}

/**
 * Generate a human-readable regulation summary for a list of catchable species.
 *
 * @param {import('../models/FishingRegulation').FishingRegulation[]} catchableSpecies
 * @returns {string}
 */
function buildRegulationSummary(catchableSpecies) {
  if (catchableSpecies.length === 0) {
    return 'No species currently in season at this location.';
  }

  const lines = catchableSpecies.map((s) => {
    const parts = [`${s.species}: daily limit ${s.dailyLimit}`];

    if (s.minSize != null && s.maxSize != null) {
      parts.push(`${s.minSize}–${s.maxSize} in.`);
    } else if (s.minSize != null) {
      parts.push(`min ${s.minSize} in.`);
    } else if (s.maxSize != null) {
      parts.push(`max ${s.maxSize} in.`);
    }

    if (s.gearRestrictions) {
      parts.push(s.gearRestrictions);
    }

    if (s.specialNotes) {
      parts.push(s.specialNotes);
    }

    return parts.join(', ');
  });

  return lines.join('; ');
}

/**
 * Orchestrate the full trip planning flow:
 *  1. Get reachable locations from the Location Service
 *  2. Fetch regulations for each reachable location concurrently
 *  3. Merge location + regulation data into TripSpot results
 *  4. Return a TripPlanResult-like object
 *
 * @param {import('../models/TripRequest').TripRequest} tripRequest
 * @param {object} [deps] - Dependency overrides for testing
 * @param {Function} [deps.getReachableLocations] - Override for location service
 * @param {Function} [deps.getRegulations] - Override for regulation service
 * @returns {Promise<{ requestDate: Date, origin: string, maxDriveTimeMinutes: number, spots: TripSpot[] }>}
 */
async function planTrip(tripRequest, deps = {}) {
  const fetchLocations = deps.getReachableLocations || getReachableLocations;
  const fetchRegulations = deps.getRegulations || getRegulations;

  const origin = {
    latitude: tripRequest.originLatitude,
    longitude: tripRequest.originLongitude,
  };

  // 1. Get reachable locations
  const reachableLocations = await fetchLocations(origin, tripRequest.maxDriveTimeMinutes);

  // 2. Fetch regulations for all reachable locations concurrently
  //    Wrap each call in try/catch so one failure doesn't break the whole request
  const regulationResults = await Promise.all(
    reachableLocations.map((rl) =>
      fetchRegulations(rl.location.wdfwLocationCode, tripRequest.date)
        .then((result) => ({ locationId: rl.location.id, result, failed: false }))
        .catch(() => ({ locationId: rl.location.id, result: null, failed: true }))
    )
  );

  // Build a lookup by location id
  const regulationMap = new Map();
  for (const entry of regulationResults) {
    regulationMap.set(entry.locationId, entry);
  }

  // 3. Merge into TripSpot results
  const spots = reachableLocations.map((rl) => {
    const entry = regulationMap.get(rl.location.id);
    const failed = entry ? entry.failed : true;

    if (failed) {
      // Graceful degradation: include location with unavailability warning
      return new TripSpot({
        location: rl.location,
        driveTimeMinutes: rl.driveTimeMinutes,
        driveDistanceMiles: rl.driveDistanceMiles,
        catchableSpecies: [],
        regulationSummary: 'Regulation data is currently unavailable for this location. Please check WDFW directly before fishing.',
        regulationsUnavailable: true,
      });
    }

    const regData = entry.result || { regulations: [], catchable: [], sections: null };
    const catchableSpecies = regData.catchable;
    const allRegulations = regData.regulations;
    const sections = regData.sections || null;
    const regulationSummary = buildRegulationSummary(catchableSpecies);

    // Always include salmon rules (even if out of season) so users can see dates
    const salmonRules = allRegulations.filter((r) =>
      /salmon|chinook|coho|sockeye|chum|pink/i.test(r.species)
    );
    const salmonInfo = salmonRules.length > 0
      ? buildSalmonSummary(salmonRules)
      : 'Salmon: Closed at this location unless opened by emergency rule.';

    return new TripSpot({
      location: rl.location,
      driveTimeMinutes: rl.driveTimeMinutes,
      driveDistanceMiles: rl.driveDistanceMiles,
      catchableSpecies,
      regulationSummary,
      salmonInfo,
      sections,
    });
  });

  // 4. Build TripPlanResult
  const result = {
    requestDate: tripRequest.date,
    origin: `${tripRequest.originLatitude}, ${tripRequest.originLongitude}`,
    maxDriveTimeMinutes: tripRequest.maxDriveTimeMinutes,
    spots,
  };

  // 5. No-results handling: add helpful message when no spots found
  if (spots.length === 0) {
    result.message = `No fishing spots found within ${tripRequest.maxDriveTimeMinutes} minutes of driving. Try increasing your max drive time.`;
  }

  return result;
}

module.exports = { planTrip, buildRegulationSummary };
