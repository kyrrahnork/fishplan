import { describe, it, expect, beforeEach } from 'vitest';
import { RegulationCache } from './regulationCache.js';

describe('RegulationCache', () => {
  let cache;

  const sampleRegulations = [
    { species: 'Rainbow Trout', dailyLimit: 5 },
    { species: 'Steelhead', dailyLimit: 2 },
  ];

  const dateRange = {
    start: new Date('2025-06-01'),
    end: new Date('2025-09-30'),
  };

  beforeEach(() => {
    cache = new RegulationCache();
  });

  it('returns null for a location that has not been cached', () => {
    expect(cache.get('LOC-001', new Date('2025-07-15'))).toBeNull();
  });

  it('returns cached regulations when date is within the effective range', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    const result = cache.get('LOC-001', new Date('2025-07-15'));
    expect(result).toEqual(sampleRegulations);
  });

  it('returns cached regulations on the start boundary of the effective range', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    const result = cache.get('LOC-001', new Date('2025-06-01'));
    expect(result).toEqual(sampleRegulations);
  });

  it('returns cached regulations on the end boundary of the effective range', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    const result = cache.get('LOC-001', new Date('2025-09-30'));
    expect(result).toEqual(sampleRegulations);
  });

  it('returns null and invalidates entry when date is before the effective range', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    expect(cache.get('LOC-001', new Date('2025-05-31'))).toBeNull();
    // Entry should be removed after invalidation
    expect(cache.get('LOC-001', new Date('2025-07-15'))).toBeNull();
  });

  it('returns null and invalidates entry when date is after the effective range', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    expect(cache.get('LOC-001', new Date('2025-10-01'))).toBeNull();
    // Entry should be removed after invalidation
    expect(cache.get('LOC-001', new Date('2025-07-15'))).toBeNull();
  });

  it('stores entries independently per location code', () => {
    const otherRegs = [{ species: 'Bass', dailyLimit: 3 }];
    const otherRange = { start: new Date('2025-03-01'), end: new Date('2025-05-31') };

    cache.set('LOC-001', sampleRegulations, dateRange);
    cache.set('LOC-002', otherRegs, otherRange);

    expect(cache.get('LOC-001', new Date('2025-07-15'))).toEqual(sampleRegulations);
    expect(cache.get('LOC-002', new Date('2025-04-15'))).toEqual(otherRegs);
  });

  it('overwrites existing entry when set is called again for the same location', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    const newRegs = [{ species: 'Chinook Salmon', dailyLimit: 1 }];
    const newRange = { start: new Date('2025-10-01'), end: new Date('2025-12-31') };
    cache.set('LOC-001', newRegs, newRange);

    // New range is Oct-Dec, so Nov should hit and July should miss
    expect(cache.get('LOC-001', new Date('2025-11-01'))).toEqual(newRegs);
    expect(cache.get('LOC-001', new Date('2025-07-15'))).toBeNull();
  });

  it('clear removes all cached entries', () => {
    cache.set('LOC-001', sampleRegulations, dateRange);
    cache.set('LOC-002', [{ species: 'Bass', dailyLimit: 3 }], dateRange);
    cache.clear();

    expect(cache.get('LOC-001', new Date('2025-07-15'))).toBeNull();
    expect(cache.get('LOC-002', new Date('2025-07-15'))).toBeNull();
  });

  it('stores copies of the date range to prevent external mutation', () => {
    const mutableRange = { start: new Date('2025-06-01'), end: new Date('2025-09-30') };
    cache.set('LOC-001', sampleRegulations, mutableRange);

    // Mutate the original range
    mutableRange.start.setFullYear(2030);

    // Cache should still work with the original dates
    expect(cache.get('LOC-001', new Date('2025-07-15'))).toEqual(sampleRegulations);
  });
});
