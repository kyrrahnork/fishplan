/**
 * Parsed regulation data for a specific location and time period.
 */
class FishingRegulation {
  /**
   * @param {object} params
   * @param {string} params.locationCode - WDFW location code
   * @param {string} params.species - Fish species name (e.g., "Rainbow Trout")
   * @param {Date|string} params.seasonOpen - Season opening date
   * @param {Date|string} params.seasonClose - Season closing date
   * @param {number} params.dailyLimit - Max fish per day (0 = catch and release only)
   * @param {number|null} [params.minSize] - Minimum size in inches
   * @param {number|null} [params.maxSize] - Maximum size in inches
   * @param {string|null} [params.gearRestrictions] - Gear rules
   * @param {string|null} [params.specialNotes] - Additional restrictions or notes
   */
  constructor({ locationCode, species, seasonOpen, seasonClose, dailyLimit, minSize = null, maxSize = null, gearRestrictions = null, specialNotes = null }) {
    this.locationCode = locationCode;
    this.species = species;
    this.seasonOpen = new Date(seasonOpen);
    this.seasonClose = new Date(seasonClose);
    this.dailyLimit = dailyLimit;
    this.minSize = minSize;
    this.maxSize = maxSize;
    this.gearRestrictions = gearRestrictions;
    this.specialNotes = specialNotes;
  }
}

module.exports = { FishingRegulation };
