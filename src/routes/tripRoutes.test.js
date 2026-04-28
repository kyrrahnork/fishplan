import { describe, it, expect, vi, beforeEach } from 'vitest';
import http from 'http';

const express = require('express');
const { createRouter } = require('./tripRoutes');

let mockPlanTrip;
let mockGeocodeAddress;

function createApp() {
  const app = express();
  app.use(express.json());
  const router = createRouter({
    planTrip: mockPlanTrip,
    geocodeAddress: mockGeocodeAddress,
  });
  app.use('/api', router);
  return app;
}

function sendRequest(app, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const port = server.address().port;
      const payload = body ? JSON.stringify(body) : '';
      const req = http.request(
        { hostname: '127.0.0.1', port, path: urlPath, method,
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => { server.close(); resolve({ status: res.statusCode, body: JSON.parse(data) }); });
        }
      );
      req.on('error', (err) => { server.close(); reject(err); });
      req.write(payload);
      req.end();
    });
  });
}

beforeEach(() => {
  mockPlanTrip = vi.fn().mockResolvedValue({
    requestDate: new Date('2025-07-01'),
    origin: '47.6, -122.3',
    maxDriveTimeMinutes: 120,
    spots: [],
  });

  mockGeocodeAddress = vi.fn().mockResolvedValue({ latitude: 47.6, longitude: -122.3 });
});

describe('POST /api/plan-trip', () => {
  const validBody = {
    originLatitude: 47.6,
    originLongitude: -122.3,
    totalTripTimeMinutes: 360,
    maxDriveTimeMinutes: 120,
  };

  it('returns 200 and calls planTrip with a valid request', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', validBody);
    expect(res.status).toBe(200);
    expect(res.body.maxDriveTimeMinutes).toBe(120);
    expect(res.body.spots).toBeDefined();
    expect(mockPlanTrip).toHaveBeenCalledOnce();
  });

  it('returns 400 when origin is outside WA bounds', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', { ...validBody, originLatitude: 30.0 });
    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
    expect(res.body.errors.length).toBeGreaterThan(0);
    expect(mockPlanTrip).not.toHaveBeenCalled();
  });

  it('returns 400 when maxDriveTimeMinutes is out of range', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', { ...validBody, maxDriveTimeMinutes: 999 });
    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });

  it('returns 400 when totalTripTimeMinutes < 2 * maxDriveTimeMinutes', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', {
      ...validBody,
      totalTripTimeMinutes: 100,
      maxDriveTimeMinutes: 120,
    });
    expect(res.status).toBe(400);
    expect(res.body.errors).toBeDefined();
  });

  it('returns 400 when required fields are missing', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', {});
    expect(res.status).toBe(400);
    expect(res.body.errors.length).toBeGreaterThan(0);
  });

  it('returns 500 when planTrip throws an error', async () => {
    mockPlanTrip.mockRejectedValueOnce(new Error('Google Maps API unavailable'));
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/plan-trip', validBody);
    expect(res.status).toBe(500);
    expect(res.body.error).toBeDefined();
  });
});

describe('POST /api/geocode', () => {
  it('returns coordinates for a valid address', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/geocode', { address: 'Seattle, WA' });
    expect(res.status).toBe(200);
    expect(res.body.latitude).toBe(47.6);
    expect(res.body.longitude).toBe(-122.3);
    expect(mockGeocodeAddress).toHaveBeenCalledWith('Seattle, WA');
  });

  it('returns 400 when address is missing', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/geocode', {});
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
    expect(mockGeocodeAddress).not.toHaveBeenCalled();
  });

  it('returns 400 when address is empty string', async () => {
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/geocode', { address: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('returns 400 when geocoding fails', async () => {
    mockGeocodeAddress.mockRejectedValueOnce(new Error('No results found'));
    const app = createApp();
    const res = await sendRequest(app, 'POST', '/api/geocode', { address: 'xyznonexistent' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });
});
