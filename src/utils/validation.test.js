import { describe, it, expect } from 'vitest';
const { validateTripRequest, WA_BOUNDS } = require('./validation');
const { TripRequest } = require('../models/TripRequest');

describe('validateTripRequest', () => {
  const validBody = {
    originLatitude: 47.6,
    originLongitude: -122.3,
    totalTripTimeMinutes: 360,
    maxDriveTimeMinutes: 120,
    date: '2025-07-15',
  };

  it('returns a TripRequest for valid input', () => {
    const result = validateTripRequest(validBody);
    expect(result.errors).toBeUndefined();
    expect(result.tripRequest).toBeInstanceOf(TripRequest);
    expect(result.tripRequest.originLatitude).toBe(47.6);
    expect(result.tripRequest.maxDriveTimeMinutes).toBe(120);
  });

  it('defaults date to current date when not provided', () => {
    const { date, ...noDate } = validBody;
    const result = validateTripRequest(noDate);
    expect(result.errors).toBeUndefined();
    expect(result.tripRequest.date).toBeInstanceOf(Date);
  });

  // --- Origin coordinate validation ---
  it('rejects latitude below WA bounds', () => {
    const result = validateTripRequest({ ...validBody, originLatitude: 44.0 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('originLatitude must be within Washington State bounds')])
    );
  });

  it('rejects latitude above WA bounds', () => {
    const result = validateTripRequest({ ...validBody, originLatitude: 50.0 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('originLatitude must be within Washington State bounds')])
    );
  });

  it('rejects longitude outside WA bounds', () => {
    const result = validateTripRequest({ ...validBody, originLongitude: -115.0 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('originLongitude must be within Washington State bounds')])
    );
  });

  it('rejects missing originLatitude', () => {
    const { originLatitude, ...body } = validBody;
    const result = validateTripRequest(body);
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('originLatitude is required')])
    );
  });

  // --- maxDriveTimeMinutes validation ---
  it('rejects maxDriveTimeMinutes of 0', () => {
    const result = validateTripRequest({ ...validBody, maxDriveTimeMinutes: 0 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('maxDriveTimeMinutes must be an integer between 1 and 480')])
    );
  });

  it('rejects maxDriveTimeMinutes above 480', () => {
    const result = validateTripRequest({ ...validBody, maxDriveTimeMinutes: 481, totalTripTimeMinutes: 1000 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('maxDriveTimeMinutes must be an integer between 1 and 480')])
    );
  });

  // --- totalTripTimeMinutes validation ---
  it('rejects totalTripTimeMinutes less than 2× maxDriveTimeMinutes', () => {
    const result = validateTripRequest({ ...validBody, maxDriveTimeMinutes: 120, totalTripTimeMinutes: 200 });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('totalTripTimeMinutes must be at least 2×')])
    );
  });

  it('accepts totalTripTimeMinutes exactly 2× maxDriveTimeMinutes', () => {
    const result = validateTripRequest({ ...validBody, maxDriveTimeMinutes: 120, totalTripTimeMinutes: 240 });
    expect(result.errors).toBeUndefined();
    expect(result.tripRequest).toBeInstanceOf(TripRequest);
  });

  // --- null / bad body ---
  it('rejects null body', () => {
    const result = validateTripRequest(null);
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('Request body must be a non-null object')])
    );
  });

  it('rejects invalid date string', () => {
    const result = validateTripRequest({ ...validBody, date: 'not-a-date' });
    expect(result.errors).toEqual(
      expect.arrayContaining([expect.stringContaining('date must be a valid date string')])
    );
  });

  it('collects multiple errors at once', () => {
    const result = validateTripRequest({
      originLatitude: 44.0,
      originLongitude: -115.0,
      maxDriveTimeMinutes: 0,
      totalTripTimeMinutes: 'abc',
    });
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });
});
