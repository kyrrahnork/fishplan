/**
 * Represents a known fishing spot in Washington State.
 */

const WATER_BODY_TYPES = Object.freeze({
  RIVER: 'RIVER',
  LAKE: 'LAKE',
});

class FishingLocation {
  /**
   * @param {object} params
   * @param {string} params.id - Unique identifier
   * @param {string} params.name - Location name (e.g., "Yakima River")
   * @param {'RIVER'|'LAKE'} params.type - Type of water body
   * @param {number} params.latitude - GPS latitude
   * @param {number} params.longitude - GPS longitude
   * @param {string} params.county - Washington State county
   * @param {string} params.wdfwRegionId - WDFW region identifier
   * @param {string} params.wdfwLocationCode - WDFW-specific location code
   */
  constructor({ id, name, type, latitude, longitude, county, wdfwRegionId, wdfwLocationCode }) {
    this.id = id;
    this.name = name;
    this.type = type;
    this.latitude = latitude;
    this.longitude = longitude;
    this.county = county;
    this.wdfwRegionId = wdfwRegionId;
    this.wdfwLocationCode = wdfwLocationCode;
  }
}

module.exports = { FishingLocation, WATER_BODY_TYPES };
