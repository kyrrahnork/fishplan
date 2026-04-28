const { FishingRegulation } = require('../models/FishingRegulation');
const { RegulationCache } = require('./regulationCache');
const path = require('path');
const fs = require('fs');

/**
 * Singleton cache instance shared across calls.
 */
const regulationCache = new RegulationCache();

/**
 * Load the static regulations dataset from regulations.json.
 * Cached in memory after first load.
 */
let regulationsData = null;
function loadRegulationsData() {
  if (!regulationsData) {
    const filePath = path.resolve(__dirname, '../data/regulations.json');
    regulationsData = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }
  return regulationsData;
}

/**
 * Fetches regulation data for a location code from the static JSON dataset.
 * Converts MM-DD season dates to full dates using the dataset's effective year.
 *
 * @param {string} locationCode - WDFW location code (matches keys in regulations.json)
 * @returns {Promise<object[]>} Regulation records for the location
 */
async function fetchWDFWData(locationCode, tripDate) {
  const data = loadRegulationsData();
  const locationData = data.locations[locationCode];

  if (!locationData) {
    return { rules: [], sections: null };
  }

  const year = tripDate ? new Date(tripDate).getFullYear() : new Date().getFullYear();

  function mapRules(rules) {
    return (rules || []).map((rule) => {
      const openMonth = parseInt(rule.seasonOpen.split('-')[0], 10);
      const closeMonth = parseInt(rule.seasonClose.split('-')[0], 10);
      let openYear = year;
      let closeYear = year;
      if (closeMonth < openMonth) {
        closeYear = year + 1;
      }
      return {
        species: rule.species,
        seasonOpen: `${openYear}-${rule.seasonOpen}`,
        seasonClose: `${closeYear}-${rule.seasonClose}`,
        dailyLimit: rule.dailyLimit,
        minSize: rule.minSize,
        maxSize: rule.maxSize,
        gearRestrictions: rule.gearRestrictions,
        specialNotes: rule.specialNotes,
      };
    });
  }

  // Handle section-based locations (rivers with multiple regulated sections)
  if (locationData.sections) {
    return {
      rules: [],
      sections: locationData.sections.map((section) => ({
        name: section.name,
        rules: mapRules(section.rules),
      })),
    };
  }

  return { rules: mapRules(locationData.rules), sections: null };
}

/**
 * Compute the effective date range for caching regulation data.
 * Aligns to seasonal boundaries: the range covers from the current date
 * to the end of the current calendar quarter.
 *
 * @param {Date} date - The reference date
 * @returns {{ start: Date, end: Date }}
 */
function computeEffectiveDateRange(date) {
  const year = date.getFullYear();
  const month = date.getMonth();
  const quarterEndMonth = Math.floor(month / 3) * 3 + 2;
  const quarterEndDay = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][quarterEndMonth];

  return {
    start: new Date(year, month, date.getDate()),
    end: new Date(year, quarterEndMonth, quarterEndDay, 23, 59, 59, 999),
  };
}

/**
 * Parse raw WDFW records into FishingRegulation model instances.
 *
 * @param {string} locationCode
 * @param {object[]} rawRecords
 * @returns {FishingRegulation[]}
 */
function parseWDFWResponse(locationCode, rawRecords) {
  return rawRecords.map(
    (r) =>
      new FishingRegulation({
        locationCode,
        species: r.species,
        seasonOpen: r.seasonOpen,
        seasonClose: r.seasonClose,
        dailyLimit: r.dailyLimit,
        minSize: r.minSize ?? null,
        maxSize: r.maxSize ?? null,
        gearRestrictions: r.gearRestrictions ?? null,
        specialNotes: r.specialNotes ?? null,
      }),
  );
}

/**
 * Determine which species are legally catchable on the given date.
 *
 * @param {FishingRegulation[]} regulations
 * @param {Date} date
 * @returns {FishingRegulation[]} Only regulations whose season includes the date
 */
function filterCatchableSpecies(regulations, date) {
  const time = date.getTime();
  return regulations.filter((reg) => {
    const open = reg.seasonOpen.getTime();
    const close = reg.seasonClose.getTime();
    return time >= open && time <= close;
  });
}

/**
 * Retrieve fishing regulations for a location on a given date.
 * Checks the cache first; on a miss, queries the WDFW data source,
 * parses the response, caches it, and filters for catchable species.
 *
 * @param {string} locationCode - WDFW location code
 * @param {Date} date - The trip date
 * @param {object} [deps] - Optional dependency overrides (for testing)
 * @param {Function} [deps.fetchWDFWData] - Override for the WDFW data fetcher
 * @param {RegulationCache} [deps.cache] - Override for the regulation cache
 * @returns {Promise<{ regulations: FishingRegulation[], catchable: FishingRegulation[] }>}
 */
async function getRegulations(locationCode, date, deps = {}) {
  const fetcher = deps.fetchWDFWData || fetchWDFWData;
  const cache = deps.cache || regulationCache;

  // 1. Check cache
  const cached = cache.get(locationCode, date);
  if (cached) {
    if (cached.sections) {
      // Section-based: filter each section's catchable species
      const sections = cached.sections.map((s) => ({
        name: s.name,
        regulations: s.regulations,
        catchable: filterCatchableSpecies(s.regulations, date),
      }));
      const allRegs = cached.sections.flatMap((s) => s.regulations);
      return { regulations: allRegs, catchable: filterCatchableSpecies(allRegs, date), sections };
    }
    return { regulations: cached.regulations, catchable: filterCatchableSpecies(cached.regulations, date), sections: null };
  }

  // 2. Cache miss – query WDFW data source
  const rawResult = await fetcher(locationCode, date);

  if (rawResult.sections) {
    // Section-based location
    const sections = rawResult.sections.map((s) => ({
      name: s.name,
      regulations: parseWDFWResponse(locationCode, s.rules),
    }));
    const allRegs = sections.flatMap((s) => s.regulations);

    // Cache the structured result
    const effectiveRange = computeEffectiveDateRange(date);
    cache.set(locationCode, { sections, regulations: allRegs }, effectiveRange);

    const result = sections.map((s) => ({
      name: s.name,
      regulations: s.regulations,
      catchable: filterCatchableSpecies(s.regulations, date),
    }));
    return { regulations: allRegs, catchable: filterCatchableSpecies(allRegs, date), sections: result };
  }

  // Flat rules location
  const regulations = parseWDFWResponse(locationCode, rawResult.rules);
  const effectiveRange = computeEffectiveDateRange(date);
  cache.set(locationCode, { regulations, sections: null }, effectiveRange);

  return { regulations, catchable: filterCatchableSpecies(regulations, date), sections: null };
}

module.exports = {
  getRegulations,
  fetchWDFWData,
  filterCatchableSpecies,
  parseWDFWResponse,
  computeEffectiveDateRange,
  loadRegulationsData,
};
