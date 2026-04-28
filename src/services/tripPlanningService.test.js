import { describe, it, expect } from 'vitest';
import { planTrip, buildRegulationSummary } from './tripPlanningService';
import { TripRequest } from '../models/TripRequest';
import { FishingLocation, WATER_BODY_TYPES } from '../models/FishingLocation';
import { FishingRegulation } from '../models/FishingRegulation';

const makeLocation = (overrides = {}) =>
  new FishingLocation({
    id: 'test-loc',
    name: 'Test River',
    type: WATER_BODY_TYPES.RIVER,
    latitude: 47.0,
    longitude: -120.0,
    county: 'Test',
    wdfwRegionId: 'R1',
    wdfwLocationCode: '100',
    ...overrides,
  });

const makeRegulation = (overrides = {}) =>
  new FishingRegulation({
    locationCode: '100',
    species: 'Rainbow Trout',
    seasonOpen: '2025-04-01',
    seasonClose: '2025-10-31',
    dailyLimit: 5,
    minSize: 8,
    maxSize: null,
    gearRestrictions: 'Selective gear rules apply',
    specialNotes: null,
    ...overrides,
  });

describe('buildRegulationSummary', () => {
  it('returns a no-species message when the list is empty', () => {
    expect(buildRegulationSummary([])).toBe(
      'No species currently in season at this location.'
    );
  });

  it('includes species name, daily limit, and min size', () => {
    const reg = makeRegulation();
    const summary = buildRegulationSummary([reg]);
    expect(summary).toContain('Rainbow Trout');
    expect(summary).toContain('daily limit 5');
    expect(summary).toContain('min 8 in.');
  });

  it('includes gear restrictions and special notes', () => {
    const reg = makeRegulation({
      gearRestrictions: 'Barbless hooks required',
      specialNotes: 'Hatchery only',
    });
    const summary = buildRegulationSummary([reg]);
    expect(summary).toContain('Barbless hooks required');
    expect(summary).toContain('Hatchery only');
  });

  it('shows size range when both min and max are set', () => {
    const reg = makeRegulation({ minSize: 12, maxSize: 24 });
    const summary = buildRegulationSummary([reg]);
    expect(summary).toContain('12–24 in.');
  });

  it('shows max size when only max is set', () => {
    const reg = makeRegulation({ minSize: null, maxSize: 36 });
    const summary = buildRegulationSummary([reg]);
    expect(summary).toContain('max 36 in.');
  });

  it('joins multiple species with semicolons', () => {
    const regs = [
      makeRegulation({ species: 'Trout', minSize: null }),
      makeRegulation({ species: 'Bass', minSize: null, gearRestrictions: null }),
    ];
    const summary = buildRegulationSummary(regs);
    expect(summary).toContain(';');
    expect(summary).toContain('Trout');
    expect(summary).toContain('Bass');
  });
});

describe('planTrip', () => {
  const tripDate = new Date('2025-07-15');

  const tripRequest = new TripRequest({
    originLatitude: 47.6,
    originLongitude: -122.3,
    totalTripTimeMinutes: 360,
    maxDriveTimeMinutes: 90,
    date: tripDate,
  });

  const loc1 = makeLocation({ id: 'loc-1', name: 'River A', wdfwLocationCode: '100' });
  const loc2 = makeLocation({ id: 'loc-2', name: 'Lake B', type: WATER_BODY_TYPES.LAKE, wdfwLocationCode: '200' });

  const reachable = [
    { location: loc1, driveTimeMinutes: 45, driveDistanceMiles: 30 },
    { location: loc2, driveTimeMinutes: 80, driveDistanceMiles: 55 },
  ];

  const reg1Catchable = [makeRegulation({ locationCode: '100', species: 'Rainbow Trout' })];
  const reg2Catchable = [makeRegulation({ locationCode: '200', species: 'Kokanee', minSize: null, gearRestrictions: null, specialNotes: null })];

  const mockGetReachableLocations = async () => reachable;

  const mockGetRegulations = async (locationCode) => {
    if (locationCode === '100') {
      return { regulations: reg1Catchable, catchable: reg1Catchable };
    }
    if (locationCode === '200') {
      return { regulations: reg2Catchable, catchable: reg2Catchable };
    }
    return { regulations: [], catchable: [] };
  };

  it('returns a TripPlanResult with correct metadata', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.requestDate).toEqual(tripDate);
    expect(result.origin).toBe('47.6, -122.3');
    expect(result.maxDriveTimeMinutes).toBe(90);
  });

  it('returns one TripSpot per reachable location', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.spots).toHaveLength(2);
    expect(result.spots[0].location.id).toBe('loc-1');
    expect(result.spots[1].location.id).toBe('loc-2');
  });

  it('merges drive time info into each TripSpot', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.spots[0].driveTimeMinutes).toBe(45);
    expect(result.spots[0].driveDistanceMiles).toBe(30);
    expect(result.spots[1].driveTimeMinutes).toBe(80);
  });

  it('attaches catchable species from regulation service', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.spots[0].catchableSpecies).toHaveLength(1);
    expect(result.spots[0].catchableSpecies[0].species).toBe('Rainbow Trout');
    expect(result.spots[1].catchableSpecies[0].species).toBe('Kokanee');
  });

  it('generates a regulation summary for each spot', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.spots[0].regulationSummary).toContain('Rainbow Trout');
    expect(result.spots[1].regulationSummary).toContain('Kokanee');
  });

  it('returns empty spots with a helpful message when no locations are reachable', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: async () => [],
      getRegulations: mockGetRegulations,
    });

    expect(result.spots).toHaveLength(0);
    expect(result.message).toBe(
      'No fishing spots found within 90 minutes of driving. Try increasing your max drive time.'
    );
  });

  it('handles locations with no catchable species', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: async () => [reachable[0]],
      getRegulations: async () => ({ regulations: [], catchable: [] }),
    });

    expect(result.spots).toHaveLength(1);
    expect(result.spots[0].catchableSpecies).toHaveLength(0);
    expect(result.spots[0].regulationSummary).toBe(
      'No species currently in season at this location.'
    );
  });

  it('fetches regulations concurrently via Promise.all', async () => {
    const callOrder = [];
    let resolveFirst;
    const firstPromise = new Promise((r) => { resolveFirst = r; });

    const slowGetRegulations = async (code) => {
      callOrder.push(code);
      if (code === '100') {
        // Delay the first call to verify both are started before either resolves
        await firstPromise;
      }
      return { regulations: [], catchable: [] };
    };

    const planPromise = planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: slowGetRegulations,
    });

    // Both calls should have been initiated before the first resolves
    // Give a tick for the Promise.all to start both
    await new Promise((r) => setTimeout(r, 10));
    expect(callOrder).toContain('100');
    expect(callOrder).toContain('200');

    resolveFirst();
    await planPromise;
  });

  it('gracefully handles regulation failure for a single location', async () => {
    const failingGetRegulations = async (code) => {
      if (code === '100') throw new Error('WDFW unreachable');
      return { regulations: reg2Catchable, catchable: reg2Catchable };
    };

    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: failingGetRegulations,
    });

    // Both locations should still be in results
    expect(result.spots).toHaveLength(2);

    // The failed location should have unavailability warning
    const failedSpot = result.spots.find((s) => s.location.id === 'loc-1');
    expect(failedSpot.catchableSpecies).toHaveLength(0);
    expect(failedSpot.regulationsUnavailable).toBe(true);
    expect(failedSpot.regulationSummary).toContain('unavailable');
    expect(failedSpot.regulationSummary).toContain('WDFW');

    // The successful location should be normal
    const okSpot = result.spots.find((s) => s.location.id === 'loc-2');
    expect(okSpot.catchableSpecies).toHaveLength(1);
    expect(okSpot.regulationsUnavailable).toBeFalsy();
  });

  it('gracefully handles regulation failure for all locations', async () => {
    const allFailGetRegulations = async () => {
      throw new Error('WDFW down');
    };

    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: allFailGetRegulations,
    });

    expect(result.spots).toHaveLength(2);
    result.spots.forEach((spot) => {
      expect(spot.catchableSpecies).toHaveLength(0);
      expect(spot.regulationsUnavailable).toBe(true);
      expect(spot.regulationSummary).toContain('unavailable');
    });
  });

  it('does not include a message field when spots are found', async () => {
    const result = await planTrip(tripRequest, {
      getReachableLocations: mockGetReachableLocations,
      getRegulations: mockGetRegulations,
    });

    expect(result.spots.length).toBeGreaterThan(0);
    expect(result.message).toBeUndefined();
  });

  it('includes maxDriveTimeMinutes in the no-results message', async () => {
    const customRequest = new TripRequest({
      originLatitude: 47.6,
      originLongitude: -122.3,
      totalTripTimeMinutes: 120,
      maxDriveTimeMinutes: 30,
      date: tripDate,
    });

    const result = await planTrip(customRequest, {
      getReachableLocations: async () => [],
      getRegulations: mockGetRegulations,
    });

    expect(result.message).toContain('30 minutes');
  });
});
