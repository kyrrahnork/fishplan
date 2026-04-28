import { describe, it, expect, vi } from 'vitest';
import { preFilterLocations, getReachableLocations, AVERAGE_SPEED_MPH, DISTANCE_MULTIPLIER } from './locationService';
import { haversineDistanceMiles } from '../utils/haversine';

// Helper to build a minimal location-like object
function loc(id, latitude, longitude) {
  return { id, name: id, latitude, longitude };
}

// Seattle as a convenient origin
const SEATTLE = { latitude: 47.6062, longitude: -122.3321 };

describe('preFilterLocations', () => {
  it('returns an empty array when given no locations', () => {
    expect(preFilterLocations(SEATTLE, 60, [])).toEqual([]);
  });

  it('includes a location well within range', () => {
    const bellevue = loc('bellevue', 47.6101, -122.2015);
    const result = preFilterLocations(SEATTLE, 60, [bellevue]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('bellevue');
  });

  it('excludes a location far beyond range', () => {
    const losAngeles = loc('la', 34.0522, -118.2437);
    const result = preFilterLocations(SEATTLE, 60, [losAngeles]);
    expect(result).toHaveLength(0);
  });

  it('uses the 1.5x multiplier so borderline locations are kept', () => {
    const maxMinutes = 60;
    const thresholdMiles = (maxMinutes / 60) * AVERAGE_SPEED_MPH * DISTANCE_MULTIPLIER;

    const borderline = loc('borderline', SEATTLE.latitude + 1.08, SEATTLE.longitude);
    const dist = haversineDistanceMiles(
      SEATTLE.latitude, SEATTLE.longitude,
      borderline.latitude, borderline.longitude,
    );

    expect(dist).toBeGreaterThan(thresholdMiles * 0.9);
    expect(dist).toBeLessThanOrEqual(thresholdMiles);

    const result = preFilterLocations(SEATTLE, maxMinutes, [borderline]);
    expect(result).toHaveLength(1);
  });

  it('filters a mixed set correctly', () => {
    const close = loc('close', 47.65, -122.30);
    const far = loc('far', 34.0, -118.0);
    const medium = loc('medium', 46.6, -120.5);

    const result = preFilterLocations(SEATTLE, 180, [close, far, medium]);
    const ids = result.map((l) => l.id);
    expect(ids).toContain('close');
    expect(ids).toContain('medium');
    expect(ids).not.toContain('far');
  });
});

describe('getReachableLocations', () => {
  const bellevue = loc('bellevue', 47.6101, -122.2015);
  const yakima = loc('yakima', 46.6021, -120.5059);
  const losAngeles = loc('la', 34.0522, -118.2437);

  function makeDeps(locations, driveResults) {
    return {
      getAllLocations: () => locations,
      getDriveTimes: vi.fn(async () => driveResults),
    };
  }

  it('returns empty array when no locations exist', async () => {
    const deps = makeDeps([], []);
    const result = await getReachableLocations(SEATTLE, 60, deps);
    expect(result).toEqual([]);
    expect(deps.getDriveTimes).not.toHaveBeenCalled();
  });

  it('returns empty array when no candidates pass pre-filter', async () => {
    const deps = makeDeps([losAngeles], []);
    const result = await getReachableLocations(SEATTLE, 30, deps);
    expect(result).toEqual([]);
    expect(deps.getDriveTimes).not.toHaveBeenCalled();
  });

  it('returns locations within maxDriveTimeMinutes', async () => {
    const deps = makeDeps([bellevue, yakima], [
      { locationId: 'bellevue', driveTimeMinutes: 15, driveDistanceMiles: 10.2 },
      { locationId: 'yakima', driveTimeMinutes: 90, driveDistanceMiles: 82.5 },
    ]);

    const result = await getReachableLocations(SEATTLE, 120, deps);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      location: bellevue,
      driveTimeMinutes: 15,
      driveDistanceMiles: 10.2,
    });
    expect(result[1]).toEqual({
      location: yakima,
      driveTimeMinutes: 90,
      driveDistanceMiles: 82.5,
    });
  });

  it('filters out locations exceeding maxDriveTimeMinutes', async () => {
    const deps = makeDeps([bellevue, yakima], [
      { locationId: 'bellevue', driveTimeMinutes: 15, driveDistanceMiles: 10.2 },
      { locationId: 'yakima', driveTimeMinutes: 90, driveDistanceMiles: 82.5 },
    ]);

    const result = await getReachableLocations(SEATTLE, 60, deps);
    expect(result).toHaveLength(1);
    expect(result[0].location.id).toBe('bellevue');
  });

  it('includes location at exactly maxDriveTimeMinutes', async () => {
    const deps = makeDeps([bellevue], [
      { locationId: 'bellevue', driveTimeMinutes: 60, driveDistanceMiles: 10.2 },
    ]);

    const result = await getReachableLocations(SEATTLE, 60, deps);
    expect(result).toHaveLength(1);
    expect(result[0].driveTimeMinutes).toBe(60);
  });

  it('skips locations not returned by getDriveTimes', async () => {
    const deps = makeDeps([bellevue, yakima], [
      { locationId: 'bellevue', driveTimeMinutes: 15, driveDistanceMiles: 10.2 },
    ]);

    const result = await getReachableLocations(SEATTLE, 120, deps);
    expect(result).toHaveLength(1);
    expect(result[0].location.id).toBe('bellevue');
  });

  it('passes only pre-filtered candidates to getDriveTimes', async () => {
    const deps = makeDeps([bellevue, losAngeles], [
      { locationId: 'bellevue', driveTimeMinutes: 15, driveDistanceMiles: 10.2 },
    ]);

    await getReachableLocations(SEATTLE, 60, deps);
    // losAngeles should be pre-filtered out, only bellevue sent to API
    expect(deps.getDriveTimes).toHaveBeenCalledWith(SEATTLE, [bellevue]);
  });
});
