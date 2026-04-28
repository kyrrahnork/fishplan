import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  chunkArray,
  buildDistanceMatrixUrl,
  parseDistanceMatrixResponse,
  getDriveTimes,
  geocodeAddress,
  isTransientError,
  MAX_DESTINATIONS_PER_BATCH,
  MAX_RETRIES,
} from './googleMapsClient';

describe('googleMapsClient', () => {
  describe('chunkArray', () => {
    it('returns empty array for empty input', () => {
      expect(chunkArray([], 25)).toEqual([]);
    });

    it('returns single chunk when array is smaller than size', () => {
      const arr = [1, 2, 3];
      expect(chunkArray(arr, 25)).toEqual([[1, 2, 3]]);
    });

    it('splits array into correct number of chunks', () => {
      const arr = Array.from({ length: 60 }, (_, i) => i);
      const chunks = chunkArray(arr, 25);
      expect(chunks).toHaveLength(3);
      expect(chunks[0]).toHaveLength(25);
      expect(chunks[1]).toHaveLength(25);
      expect(chunks[2]).toHaveLength(10);
    });

    it('handles exact multiple of chunk size', () => {
      const arr = Array.from({ length: 50 }, (_, i) => i);
      const chunks = chunkArray(arr, 25);
      expect(chunks).toHaveLength(2);
      expect(chunks[0]).toHaveLength(25);
      expect(chunks[1]).toHaveLength(25);
    });
  });

  describe('buildDistanceMatrixUrl', () => {
    it('builds correct URL with origin and destinations', () => {
      const origin = { latitude: 47.6, longitude: -122.3 };
      const destinations = [
        { id: 'a', latitude: 46.6, longitude: -120.5 },
        { id: 'b', latitude: 48.4, longitude: -121.4 },
      ];

      const url = buildDistanceMatrixUrl(origin, destinations, 'TEST_KEY');

      expect(url).toContain('origins=47.6%2C-122.3');
      expect(url).toContain('destinations=46.6%2C-120.5');
      expect(url).toContain('48.4%2C-121.4');
      expect(url).toContain('key=TEST_KEY');
      expect(url).toContain('units=imperial');
    });
  });

  describe('parseDistanceMatrixResponse', () => {
    it('parses a successful response correctly', () => {
      const response = {
        status: 'OK',
        rows: [
          {
            elements: [
              {
                status: 'OK',
                duration: { value: 5400 }, // 90 minutes
                distance: { value: 160934 }, // ~100 miles
              },
              {
                status: 'OK',
                duration: { value: 3600 }, // 60 minutes
                distance: { value: 80467 }, // ~50 miles
              },
            ],
          },
        ],
      };
      const destinations = [
        { id: 'loc-1', latitude: 46.0, longitude: -120.0 },
        { id: 'loc-2', latitude: 47.0, longitude: -121.0 },
      ];

      const results = parseDistanceMatrixResponse(response, destinations);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({
        locationId: 'loc-1',
        driveTimeMinutes: 90,
        driveDistanceMiles: 100,
      });
      expect(results[1]).toEqual({
        locationId: 'loc-2',
        driveTimeMinutes: 60,
        driveDistanceMiles: 50,
      });
    });

    it('skips destinations with non-OK element status', () => {
      const response = {
        status: 'OK',
        rows: [
          {
            elements: [
              {
                status: 'OK',
                duration: { value: 3600 },
                distance: { value: 80467 },
              },
              {
                status: 'ZERO_RESULTS',
              },
            ],
          },
        ],
      };
      const destinations = [
        { id: 'loc-1', latitude: 46.0, longitude: -120.0 },
        { id: 'loc-2', latitude: 47.0, longitude: -121.0 },
      ];

      const results = parseDistanceMatrixResponse(response, destinations);

      expect(results).toHaveLength(1);
      expect(results[0].locationId).toBe('loc-1');
    });

    it('throws on non-OK top-level status', () => {
      const response = {
        status: 'REQUEST_DENIED',
        error_message: 'Invalid API key',
        rows: [],
      };

      expect(() => parseDistanceMatrixResponse(response, [])).toThrow(
        'Distance Matrix API error: REQUEST_DENIED - Invalid API key'
      );
    });

    it('throws when no rows are returned', () => {
      const response = { status: 'OK', rows: [] };

      expect(() => parseDistanceMatrixResponse(response, [])).toThrow(
        'Distance Matrix API returned no rows'
      );
    });
  });

  describe('getDriveTimes', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv, GOOGLE_MAPS_API_KEY: 'TEST_KEY' };
    });

    afterEach(() => {
      process.env = originalEnv;
      vi.restoreAllMocks();
    });

    it('returns empty array for empty destinations', async () => {
      const result = await getDriveTimes({ latitude: 47.6, longitude: -122.3 }, []);
      expect(result).toEqual([]);
    });

    it('throws when API key is not set', async () => {
      delete process.env.GOOGLE_MAPS_API_KEY;
      await expect(
        getDriveTimes(
          { latitude: 47.6, longitude: -122.3 },
          [{ id: 'a', latitude: 46.0, longitude: -120.0 }]
        )
      ).rejects.toThrow('GOOGLE_MAPS_API_KEY environment variable is not set');
    });

    it('batches destinations and aggregates results', async () => {
      // Create 30 destinations to force 2 batches (25 + 5)
      const destinations = Array.from({ length: 30 }, (_, i) => ({
        id: `loc-${i}`,
        latitude: 46.0 + i * 0.01,
        longitude: -120.0,
      }));

      const makeMockResponse = (count) => ({
        status: 'OK',
        rows: [
          {
            elements: Array.from({ length: count }, () => ({
              status: 'OK',
              duration: { value: 3600 },
              distance: { value: 80467 },
            })),
          },
        ],
      });

      let callCount = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          callCount++;
          const count = callCount === 1 ? 25 : 5;
          return {
            ok: true,
            json: async () => makeMockResponse(count),
          };
        })
      );

      const results = await getDriveTimes(
        { latitude: 47.6, longitude: -122.3 },
        destinations
      );

      expect(fetch).toHaveBeenCalledTimes(2);
      expect(results).toHaveLength(30);
      expect(results[0].locationId).toBe('loc-0');
      expect(results[29].locationId).toBe('loc-29');
    });

    it('retries on transient 5xx errors and succeeds', async () => {
      vi.useFakeTimers();

      const successResponse = {
        status: 'OK',
        rows: [
          {
            elements: [
              {
                status: 'OK',
                duration: { value: 3600 },
                distance: { value: 80467 },
              },
            ],
          },
        ],
      };

      let callCount = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          callCount++;
          if (callCount <= 2) {
            return { ok: false, status: 500, statusText: 'Internal Server Error' };
          }
          return { ok: true, json: async () => successResponse };
        })
      );

      const promise = getDriveTimes(
        { latitude: 47.6, longitude: -122.3 },
        [{ id: 'loc-1', latitude: 46.0, longitude: -120.0 }]
      );

      // Advance through retry delays (1s, 2s)
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(2000);

      const results = await promise;
      expect(results).toHaveLength(1);
      expect(results[0].locationId).toBe('loc-1');
      expect(fetch).toHaveBeenCalledTimes(3);

      vi.useRealTimers();
    });

    it('does not retry on 4xx client errors', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 403,
          statusText: 'Forbidden',
        }))
      );

      await expect(
        getDriveTimes(
          { latitude: 47.6, longitude: -122.3 },
          [{ id: 'loc-1', latitude: 46.0, longitude: -120.0 }]
        )
      ).rejects.toThrow('HTTP 403: Forbidden');

      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('throws clear error when retries are exhausted', async () => {
      vi.useFakeTimers();

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 502,
          statusText: 'Bad Gateway',
        }))
      );

      const promise = getDriveTimes(
        { latitude: 47.6, longitude: -122.3 },
        [{ id: 'loc-1', latitude: 46.0, longitude: -120.0 }]
      ).catch((e) => e);

      // Advance through all retry delays (1s, 2s, 4s)
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(1000);
      }

      const error = await promise;
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe(
        `Google Maps API request failed after ${MAX_RETRIES + 1} attempts: HTTP 502: Bad Gateway`
      );
      expect(fetch).toHaveBeenCalledTimes(MAX_RETRIES + 1);

      vi.useRealTimers();
    });

    it('retries on network failures', async () => {
      vi.useFakeTimers();

      const successResponse = {
        status: 'OK',
        rows: [
          {
            elements: [
              {
                status: 'OK',
                duration: { value: 1800 },
                distance: { value: 40234 },
              },
            ],
          },
        ],
      };

      let callCount = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          callCount++;
          if (callCount === 1) {
            throw new Error('fetch failed');
          }
          return { ok: true, json: async () => successResponse };
        })
      );

      const promise = getDriveTimes(
        { latitude: 47.6, longitude: -122.3 },
        [{ id: 'loc-1', latitude: 46.0, longitude: -120.0 }]
      );

      await vi.advanceTimersByTimeAsync(1000);

      const results = await promise;
      expect(results).toHaveLength(1);
      expect(fetch).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });
  });

  describe('isTransientError', () => {
    it('returns true for errors without a status (network failures)', () => {
      expect(isTransientError(new Error('fetch failed'))).toBe(true);
    });

    it('returns true for 5xx server errors', () => {
      const error = new Error('Server Error');
      error.status = 500;
      expect(isTransientError(error)).toBe(true);

      const error502 = new Error('Bad Gateway');
      error502.status = 502;
      expect(isTransientError(error502)).toBe(true);

      const error503 = new Error('Service Unavailable');
      error503.status = 503;
      expect(isTransientError(error503)).toBe(true);
    });

    it('returns false for 4xx client errors', () => {
      const error400 = new Error('Bad Request');
      error400.status = 400;
      expect(isTransientError(error400)).toBe(false);

      const error403 = new Error('Forbidden');
      error403.status = 403;
      expect(isTransientError(error403)).toBe(false);

      const error404 = new Error('Not Found');
      error404.status = 404;
      expect(isTransientError(error404)).toBe(false);
    });
  });

  describe('geocodeAddress', () => {
    const originalEnv = process.env;

    beforeEach(() => {
      process.env = { ...originalEnv, GOOGLE_MAPS_API_KEY: 'TEST_KEY' };
    });

    afterEach(() => {
      process.env = originalEnv;
      vi.restoreAllMocks();
    });

    it('returns lat/lon for a valid address', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({
            status: 'OK',
            results: [
              {
                geometry: {
                  location: { lat: 47.6062, lng: -122.3321 },
                },
              },
            ],
          }),
        }))
      );

      const result = await geocodeAddress('Seattle, WA');
      expect(result).toEqual({ latitude: 47.6062, longitude: -122.3321 });
      expect(fetch).toHaveBeenCalledTimes(1);
      const calledUrl = fetch.mock.calls[0][0];
      expect(calledUrl).toContain('address=Seattle');
      expect(calledUrl).toContain('key=TEST_KEY');
    });

    it('geocodes a zip code', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({
            status: 'OK',
            results: [
              {
                geometry: {
                  location: { lat: 98101.0, lng: -122.33 },
                },
              },
            ],
          }),
        }))
      );

      const result = await geocodeAddress('98101');
      expect(result).toHaveProperty('latitude');
      expect(result).toHaveProperty('longitude');
    });

    it('throws on empty address', async () => {
      await expect(geocodeAddress('')).rejects.toThrow('Address is required for geocoding');
      await expect(geocodeAddress('   ')).rejects.toThrow('Address is required for geocoding');
      await expect(geocodeAddress(null)).rejects.toThrow('Address is required for geocoding');
      await expect(geocodeAddress(undefined)).rejects.toThrow('Address is required for geocoding');
    });

    it('throws descriptive error when address cannot be geocoded', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({
            status: 'ZERO_RESULTS',
            results: [],
          }),
        }))
      );

      await expect(geocodeAddress('xyznonexistent')).rejects.toThrow(
        'Unable to geocode address: "xyznonexistent" — no results found'
      );
    });

    it('throws on API error status', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: true,
          json: async () => ({
            status: 'REQUEST_DENIED',
            error_message: 'Invalid API key',
            results: [],
          }),
        }))
      );

      await expect(geocodeAddress('Seattle, WA')).rejects.toThrow(
        'Geocoding API error: REQUEST_DENIED - Invalid API key'
      );
    });

    it('throws when API key is not set', async () => {
      delete process.env.GOOGLE_MAPS_API_KEY;
      await expect(geocodeAddress('Seattle, WA')).rejects.toThrow(
        'GOOGLE_MAPS_API_KEY environment variable is not set'
      );
    });
  });
});
