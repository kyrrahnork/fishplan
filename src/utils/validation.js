const { TripRequest } = require('../models/TripRequest');

// Washington State geographic bounds
const WA_BOUNDS = {
  lat: { min: 45.5, max: 49.0 },
  lon: { min: -124.8, max: -116.9 },
};

/**
 * Validates the raw request body and returns either a TripRequest instance
 * or an array of descriptive error messages.
 *
 * @param {object} body - Raw request body
 * @returns {{ tripRequest: TripRequest } | { errors: string[] }}
 */
function validateTripRequest(body) {
  const errors = [];

  if (body == null || typeof body !== 'object') {
    return { errors: ['Request body must be a non-null object'] };
  }

  const { originLatitude, originLongitude, totalTripTimeMinutes, maxDriveTimeMinutes, date } = body;

  // --- Origin coordinates ---
  if (originLatitude == null || typeof originLatitude !== 'number' || Number.isNaN(originLatitude)) {
    errors.push('originLatitude is required and must be a valid number');
  } else if (originLatitude < WA_BOUNDS.lat.min || originLatitude > WA_BOUNDS.lat.max) {
    errors.push(
      `originLatitude must be within Washington State bounds (${WA_BOUNDS.lat.min}–${WA_BOUNDS.lat.max}), got ${originLatitude}`
    );
  }

  if (originLongitude == null || typeof originLongitude !== 'number' || Number.isNaN(originLongitude)) {
    errors.push('originLongitude is required and must be a valid number');
  } else if (originLongitude < WA_BOUNDS.lon.min || originLongitude > WA_BOUNDS.lon.max) {
    errors.push(
      `originLongitude must be within Washington State bounds (${WA_BOUNDS.lon.min}–${WA_BOUNDS.lon.max}), got ${originLongitude}`
    );
  }

  // --- maxDriveTimeMinutes ---
  if (maxDriveTimeMinutes == null || typeof maxDriveTimeMinutes !== 'number' || Number.isNaN(maxDriveTimeMinutes)) {
    errors.push('maxDriveTimeMinutes is required and must be a valid number');
  } else if (!Number.isInteger(maxDriveTimeMinutes) || maxDriveTimeMinutes < 1 || maxDriveTimeMinutes > 480) {
    errors.push('maxDriveTimeMinutes must be an integer between 1 and 480');
  }

  // --- totalTripTimeMinutes ---
  if (totalTripTimeMinutes == null || typeof totalTripTimeMinutes !== 'number' || Number.isNaN(totalTripTimeMinutes)) {
    errors.push('totalTripTimeMinutes is required and must be a valid number');
  } else if (!Number.isInteger(totalTripTimeMinutes)) {
    errors.push('totalTripTimeMinutes must be an integer');
  } else if (
    typeof maxDriveTimeMinutes === 'number' &&
    Number.isInteger(maxDriveTimeMinutes) &&
    maxDriveTimeMinutes >= 1 &&
    maxDriveTimeMinutes <= 480 &&
    totalTripTimeMinutes < 2 * maxDriveTimeMinutes
  ) {
    errors.push(
      `totalTripTimeMinutes must be at least 2× maxDriveTimeMinutes (${2 * maxDriveTimeMinutes}), got ${totalTripTimeMinutes}`
    );
  }

  // --- date (optional) ---
  if (date !== undefined && date !== null) {
    const parsed = new Date(date);
    if (Number.isNaN(parsed.getTime())) {
      errors.push('date must be a valid date string if provided');
    }
  }

  if (errors.length > 0) {
    return { errors };
  }

  return { tripRequest: new TripRequest({ originLatitude, originLongitude, totalTripTimeMinutes, maxDriveTimeMinutes, date }) };
}

module.exports = { validateTripRequest, WA_BOUNDS };
