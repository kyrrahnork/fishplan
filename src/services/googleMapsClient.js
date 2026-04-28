/**
 * Google Maps Distance Matrix API client.
 * Calculates drive times and distances from an origin to multiple destinations.
 */

const MAX_DESTINATIONS_PER_BATCH = 25;
const DISTANCE_MATRIX_BASE_URL = 'https://maps.googleapis.com/maps/api/distancematrix/json';
const GEOCODING_BASE_URL = 'https://maps.googleapis.com/maps/api/geocode/json';
const METERS_PER_MILE = 1609.344;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

/**
 * Fetches the Google Maps API key from environment variables.
 * @returns {string}
 * @throws {Error} if the API key is not configured
 */
function getApiKey() {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    throw new Error('GOOGLE_MAPS_API_KEY environment variable is not set');
  }
  return key;
}

/**
 * Splits an array into chunks of the given size.
 * @param {Array} array
 * @param {number} size
 * @returns {Array[]}
 */
function chunkArray(array, size) {
  const chunks = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

/**
 * Builds the Distance Matrix API URL for a given origin and batch of destinations.
 * @param {{ latitude: number, longitude: number }} origin
 * @param {Array<{ id: string, latitude: number, longitude: number }>} destinations
 * @param {string} apiKey
 * @returns {string}
 */
function buildDistanceMatrixUrl(origin, destinations, apiKey) {
  const originStr = `${origin.latitude},${origin.longitude}`;
  const destinationsStr = destinations
    .map((d) => `${d.latitude},${d.longitude}`)
    .join('|');

  const params = new URLSearchParams({
    origins: originStr,
    destinations: destinationsStr,
    units: 'imperial',
    key: apiKey,
  });

  return `${DISTANCE_MATRIX_BASE_URL}?${params.toString()}`;
}

/**
 * Parses a single Distance Matrix API response and maps results to destination IDs.
 * @param {object} responseData - Parsed JSON from the API
 * @param {Array<{ id: string }>} destinations - The destinations for this batch
 * @returns {Array<{ locationId: string, driveTimeMinutes: number, driveDistanceMiles: number }>}
 */
function parseDistanceMatrixResponse(responseData, destinations) {
  if (responseData.status !== 'OK') {
    throw new Error(`Distance Matrix API error: ${responseData.status} - ${responseData.error_message || 'Unknown error'}`);
  }

  const row = responseData.rows[0];
  if (!row) {
    throw new Error('Distance Matrix API returned no rows');
  }

  const results = [];
  for (let i = 0; i < row.elements.length; i++) {
    const element = row.elements[i];
    const destination = destinations[i];

    if (element.status !== 'OK') {
      // Skip destinations that couldn't be routed (e.g., no road access)
      continue;
    }

    results.push({
      locationId: destination.id,
      driveTimeMinutes: Math.round(element.duration.value / 60),
      driveDistanceMiles: parseFloat((element.distance.value / METERS_PER_MILE).toFixed(1)),
    });
  }

  return results;
}

/**
 * Determines whether an error is transient and should be retried.
 * Network failures and 5xx server errors are transient; 4xx client errors are not.
 * @param {Error} error
 * @returns {boolean}
 */
function isTransientError(error) {
  // Network failures (no HTTP status) are transient
  if (!error.status) {
    return true;
  }
  // 5xx server errors are transient
  return error.status >= 500 && error.status < 600;
}

/**
 * Delays execution for the specified number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches JSON from a URL with retry logic and exponential backoff.
 * Retries up to MAX_RETRIES times on transient errors (network failures, 5xx).
 * Does not retry on 4xx client errors.
 * @param {string} url
 * @returns {Promise<object>}
 */
async function fetchJson(url) {
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status}: ${response.statusText}`);
        error.status = response.status;
        throw error;
      }
      return response.json();
    } catch (error) {
      lastError = error;

      if (!isTransientError(error) || attempt === MAX_RETRIES) {
        break;
      }

      const backoffMs = BASE_DELAY_MS * Math.pow(2, attempt);
      await delay(backoffMs);
    }
  }

  throw new Error(
    `Google Maps API request failed after ${MAX_RETRIES + 1} attempts: ${lastError.message}`
  );
}

/**
 * Converts an address or zip code to latitude/longitude coordinates
 * using the Google Maps Geocoding API.
 *
 * @param {string} address - The address or zip code to geocode
 * @returns {Promise<{ latitude: number, longitude: number }>}
 * @throws {Error} if the address is empty or cannot be geocoded
 */
async function geocodeAddress(address) {
  if (!address || typeof address !== 'string' || address.trim().length === 0) {
    throw new Error('Address is required for geocoding');
  }

  const apiKey = getApiKey();
  const params = new URLSearchParams({
    address: address.trim(),
    key: apiKey,
  });

  const url = `${GEOCODING_BASE_URL}?${params.toString()}`;
  const data = await fetchJson(url);

  if (data.status === 'ZERO_RESULTS') {
    throw new Error(`Unable to geocode address: "${address}" — no results found`);
  }

  if (data.status !== 'OK') {
    throw new Error(`Geocoding API error: ${data.status} - ${data.error_message || 'Unknown error'}`);
  }

  const location = data.results[0].geometry.location;
  return {
    latitude: location.lat,
    longitude: location.lng,
  };
}

/**
 * Gets drive times and distances from an origin to multiple destinations
 * using the Google Maps Distance Matrix API.
 *
 * Destinations are batched into groups of up to 25 per API request.
 *
 * @param {{ latitude: number, longitude: number }} origin - The starting point
 * @param {Array<{ id: string, latitude: number, longitude: number }>} destinations - Fishing locations to check
 * @returns {Promise<Array<{ locationId: string, driveTimeMinutes: number, driveDistanceMiles: number }>>}
 */
async function getDriveTimes(origin, destinations) {
  if (!destinations || destinations.length === 0) {
    return [];
  }

  const apiKey = getApiKey();
  const batches = chunkArray(destinations, MAX_DESTINATIONS_PER_BATCH);
  const allResults = [];

  for (const batch of batches) {
    const url = buildDistanceMatrixUrl(origin, batch, apiKey);
    const data = await fetchJson(url);
    const batchResults = parseDistanceMatrixResponse(data, batch);
    allResults.push(...batchResults);
  }

  return allResults;
}

module.exports = {
  getDriveTimes,
  geocodeAddress,
  // Exported for testing
  chunkArray,
  buildDistanceMatrixUrl,
  parseDistanceMatrixResponse,
  isTransientError,
  MAX_DESTINATIONS_PER_BATCH,
  MAX_RETRIES,
  BASE_DELAY_MS,
};
