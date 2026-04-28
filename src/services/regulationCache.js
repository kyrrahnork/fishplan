/**
 * In-memory cache for WDFW fishing regulation data.
 * Keyed by WDFW location code with effective date ranges.
 *
 * Requirements: 6.1, 6.2, 6.3
 */
class RegulationCache {
  constructor() {
    /** @type {Map<string, { regulations: any[], effectiveDateRange: { start: Date, end: Date } }>} */
    this._cache = new Map();
  }

  /**
   * Retrieve cached regulations for a location if the given date
   * falls within the cached entry's effective date range.
   *
   * @param {string} locationCode - WDFW location code
   * @param {Date} date - The date to check against the effective range
   * @returns {any[]|null} Cached regulations array, or null on cache miss / stale entry
   */
  get(locationCode, date) {
    const entry = this._cache.get(locationCode);
    if (!entry) {
      return null;
    }

    const time = date.getTime();
    const start = entry.effectiveDateRange.start.getTime();
    const end = entry.effectiveDateRange.end.getTime();

    if (time >= start && time <= end) {
      return entry.regulations;
    }

    // Date falls outside the effective range — invalidate stale entry
    this._cache.delete(locationCode);
    return null;
  }

  /**
   * Store parsed regulation data for a location with an effective date range.
   *
   * @param {string} locationCode - WDFW location code
   * @param {any[]} regulations - Array of parsed regulation objects
   * @param {{ start: Date, end: Date }} effectiveDateRange - The date range this data covers
   */
  set(locationCode, regulations, effectiveDateRange) {
    this._cache.set(locationCode, {
      regulations,
      effectiveDateRange: {
        start: new Date(effectiveDateRange.start),
        end: new Date(effectiveDateRange.end),
      },
    });
  }

  /**
   * Remove all entries from the cache.
   */
  clear() {
    this._cache.clear();
  }
}

module.exports = { RegulationCache };
