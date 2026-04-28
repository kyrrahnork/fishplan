/**
 * A single fishing destination in the trip plan results.
 */
class TripSpot {
  /**
   * @param {object} params
   * @param {import('./FishingLocation').FishingLocation} params.location - The fishing spot details
   * @param {number} params.driveTimeMinutes - Drive time from origin
   * @param {number} params.driveDistanceMiles - Drive distance from origin
   * @param {Array} params.catchableSpecies - Species available at this location on the trip date
   * @param {string} params.regulationSummary - Human-readable regulation summary
   * @param {boolean} [params.regulationsUnavailable] - True when regulation data could not be fetched
   * @param {string} [params.salmonInfo] - Salmon season dates and rules for this location
   * @param {Array} [params.sections] - River sections with per-section rules
   */
  constructor({ location, driveTimeMinutes, driveDistanceMiles, catchableSpecies, regulationSummary, regulationsUnavailable, salmonInfo, sections }) {
    this.location = location;
    this.driveTimeMinutes = driveTimeMinutes;
    this.driveDistanceMiles = driveDistanceMiles;
    this.catchableSpecies = catchableSpecies;
    this.regulationSummary = regulationSummary;
    this.regulationsUnavailable = regulationsUnavailable || false;
    this.salmonInfo = salmonInfo || null;
    this.sections = sections || null;
  }
}

module.exports = { TripSpot };
