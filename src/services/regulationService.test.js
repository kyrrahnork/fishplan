import { describe, it, expect, beforeEach } from 'vitest';
import { RegulationCache } from './regulationCache.js';
import {
  getRegulations,
  fetchWDFWData,
  filterCatchableSpecies,
  parseWDFWResponse,
  computeEffectiveDateRange,
} from './regulationService.js';
import { FishingRegulation } from '../models/FishingRegulation.js';

describe('regulationService', () => {
  describe('fetchWDFWData', () => {
    it('returns sample regulations for a known location code', async () => {
      const data = await fetchWDFWData('YAKIMA-R');
      expect(data.length).toBeGreaterThan(0);
      expect(data[0]).toHaveProperty('species');
      expect(data[0]).toHaveProperty('seasonOpen');
      expect(data[0]).toHaveProperty('dailyLimit');
    });

    it('returns an empty array for an unknown location code', async () => {
      const data = await fetchWDFWData('UNKNOWN-LOC');
      expect(data).toEqual([]);
    });

    it('returns data with a variety of species for PUGET-SOUND', async () => {
      const data = await fetchWDFWData('PUGET-SOUND');
      const speciesNames = data.map((r) => r.species);
      expect(speciesNames.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('parseWDFWResponse', () => {
    it('converts raw records into FishingRegulation instances', () => {
      const raw = [
        { species: 'Rainbow Trout', seasonOpen: '2025-04-01', seasonClose: '2025-10-31', dailyLimit: 5, minSize: 8, maxSize: null, gearRestrictions: 'Selective gear rules apply', specialNotes: null },
      ];
      const result = parseWDFWResponse('LOC-001', raw);
      expect(result).toHaveLength(1);
      expect(result[0].locationCode).toBe('LOC-001');
      expect(result[0].species).toBe('Rainbow Trout');
      expect(result[0].seasonOpen).toEqual(new Date('2025-04-01'));
      expect(result[0].dailyLimit).toBe(5);
      expect(result[0].minSize).toBe(8);
      expect(result[0].gearRestrictions).toBe('Selective gear rules apply');
    });

    it('returns an empty array for empty input', () => {
      expect(parseWDFWResponse('LOC-001', [])).toEqual([]);
    });
  });

  describe('filterCatchableSpecies', () => {
    const regs = [
      new FishingRegulation({ locationCode: 'LOC', species: 'Trout', seasonOpen: '2025-04-01', seasonClose: '2025-10-31', dailyLimit: 5 }),
      new FishingRegulation({ locationCode: 'LOC', species: 'Salmon', seasonOpen: '2025-09-01', seasonClose: '2025-10-15', dailyLimit: 1 }),
      new FishingRegulation({ locationCode: 'LOC', species: 'Bass', seasonOpen: '2025-01-01', seasonClose: '2025-03-31', dailyLimit: 10 }),
    ];

    it('returns only species whose season includes the given date', () => {
      const result = filterCatchableSpecies(regs, new Date('2025-09-15'));
      const names = result.map((r) => r.species);
      expect(names).toContain('Trout');
      expect(names).toContain('Salmon');
      expect(names).not.toContain('Bass');
    });

    it('returns empty when no species are in season', () => {
      const result = filterCatchableSpecies(regs, new Date('2025-11-15'));
      expect(result).toEqual([]);
    });

    it('includes species on the exact season open date', () => {
      const result = filterCatchableSpecies(regs, new Date('2025-04-01'));
      expect(result.map((r) => r.species)).toContain('Trout');
    });

    it('includes species on the exact season close date', () => {
      const result = filterCatchableSpecies(regs, new Date('2025-10-15'));
      expect(result.map((r) => r.species)).toContain('Salmon');
    });
  });

  describe('computeEffectiveDateRange', () => {
    it('returns a range from the given date to end of the current quarter', () => {
      const date = new Date(2025, 6, 15); // July 15, local time
      const range = computeEffectiveDateRange(date);
      expect(range.start.getFullYear()).toBe(2025);
      expect(range.start.getMonth()).toBe(6);
      expect(range.start.getDate()).toBe(15);
      // Q3 ends Sep 30
      expect(range.end.getFullYear()).toBe(2025);
      expect(range.end.getMonth()).toBe(8); // September
      expect(range.end.getDate()).toBe(30);
    });

    it('handles Q1 dates', () => {
      const date = new Date(2025, 1, 10); // Feb 10, local time
      const range = computeEffectiveDateRange(date);
      expect(range.end.getMonth()).toBe(2); // March
      expect(range.end.getDate()).toBe(31);
    });
  });

  describe('getRegulations', () => {
    let cache;

    beforeEach(() => {
      cache = new RegulationCache();
    });

    it('fetches from WDFW on cache miss and caches the result', async () => {
      let fetchCalled = false;
      const mockFetcher = async (code) => {
        fetchCalled = true;
        return [
          { species: 'Trout', seasonOpen: '2025-04-01', seasonClose: '2025-10-31', dailyLimit: 5 },
        ];
      };

      const result = await getRegulations('LOC-001', new Date('2025-07-15'), {
        fetchWDFWData: mockFetcher,
        cache,
      });

      expect(fetchCalled).toBe(true);
      expect(result.regulations).toHaveLength(1);
      expect(result.catchable).toHaveLength(1);
      expect(result.catchable[0].species).toBe('Trout');

      // Verify it was cached
      const cached = cache.get('LOC-001', new Date('2025-07-15'));
      expect(cached).toHaveLength(1);
    });

    it('serves from cache on cache hit without calling WDFW', async () => {
      const regs = [
        new FishingRegulation({ locationCode: 'LOC-001', species: 'Trout', seasonOpen: '2025-04-01', seasonClose: '2025-10-31', dailyLimit: 5 }),
      ];
      cache.set('LOC-001', regs, { start: new Date('2025-06-01'), end: new Date('2025-09-30') });

      let fetchCalled = false;
      const mockFetcher = async () => {
        fetchCalled = true;
        return [];
      };

      const result = await getRegulations('LOC-001', new Date('2025-07-15'), {
        fetchWDFWData: mockFetcher,
        cache,
      });

      expect(fetchCalled).toBe(false);
      expect(result.regulations).toHaveLength(1);
      expect(result.catchable).toHaveLength(1);
    });

    it('filters catchable species based on the trip date', async () => {
      const mockFetcher = async () => [
        { species: 'Trout', seasonOpen: '2025-04-01', seasonClose: '2025-10-31', dailyLimit: 5 },
        { species: 'Salmon', seasonOpen: '2025-09-01', seasonClose: '2025-10-15', dailyLimit: 1 },
      ];

      const result = await getRegulations('LOC-001', new Date('2025-05-15'), {
        fetchWDFWData: mockFetcher,
        cache,
      });

      expect(result.regulations).toHaveLength(2);
      expect(result.catchable).toHaveLength(1);
      expect(result.catchable[0].species).toBe('Trout');
    });

    it('returns empty catchable list when no species are in season', async () => {
      const mockFetcher = async () => [
        { species: 'Salmon', seasonOpen: '2025-09-01', seasonClose: '2025-10-15', dailyLimit: 1 },
      ];

      const result = await getRegulations('LOC-001', new Date('2025-05-15'), {
        fetchWDFWData: mockFetcher,
        cache,
      });

      expect(result.regulations).toHaveLength(1);
      expect(result.catchable).toHaveLength(0);
    });

    it('returns empty regulations for unknown location codes', async () => {
      const result = await getRegulations('UNKNOWN', new Date('2025-07-15'), { cache });
      expect(result.regulations).toEqual([]);
      expect(result.catchable).toEqual([]);
    });
  });
});
