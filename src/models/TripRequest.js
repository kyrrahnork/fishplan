/**
 * Represents user input to initiate a trip plan.
 */
class TripRequest {
  /**
   * @param {object} params
   * @param {number} params.originLatitude - User's starting latitude
   * @param {number} params.originLongitude - User's starting longitude
   * @param {number} params.totalTripTimeMinutes - Total available trip time in minutes
   * @param {number} params.maxDriveTimeMinutes - Maximum one-way driving time in minutes
   * @param {Date|string} [params.date] - Trip date (defaults to today)
   */
  constructor({ originLatitude, originLongitude, totalTripTimeMinutes, maxDriveTimeMinutes, date }) {
    this.originLatitude = originLatitude;
    this.originLongitude = originLongitude;
    this.totalTripTimeMinutes = totalTripTimeMinutes;
    this.maxDriveTimeMinutes = maxDriveTimeMinutes;
    this.date = date ? new Date(date) : new Date();
  }
}

module.exports = { TripRequest };
