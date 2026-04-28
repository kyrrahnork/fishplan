import { describe, it, expect } from 'vitest';
const { haversineDistanceMiles } = require('./haversine');

describe('haversineDistanceMiles', () => {
  it('returns 0 for identical points', () => {
    expect(haversineDistanceMiles(47.6, -122.3, 47.6, -122.3)).toBe(0);
  });

  it('calculates Seattle to Spokane (~225 miles)', () => {
    // Seattle (47.6062, -122.3321) to Spokane (47.6588, -117.4260)
    const dist = haversineDistanceMiles(47.6062, -122.3321, 47.6588, -117.4260);
    expect(dist).toBeGreaterThan(220);
    expect(dist).toBeLessThan(235);
  });

  it('calculates Seattle to Portland (~145 miles)', () => {
    // Seattle (47.6062, -122.3321) to Portland (45.5152, -122.6784)
    const dist = haversineDistanceMiles(47.6062, -122.3321, 45.5152, -122.6784);
    expect(dist).toBeGreaterThan(140);
    expect(dist).toBeLessThan(150);
  });

  it('is symmetric (distance A→B equals B→A)', () => {
    const ab = haversineDistanceMiles(47.6, -122.3, 46.0, -118.0);
    const ba = haversineDistanceMiles(46.0, -118.0, 47.6, -122.3);
    expect(ab).toBeCloseTo(ba, 10);
  });

  it('handles short distances accurately', () => {
    // Two points roughly 1 mile apart in Seattle area
    // 1 degree latitude ≈ 69 miles, so ~0.0145 degrees ≈ 1 mile
    const dist = haversineDistanceMiles(47.6, -122.3, 47.6145, -122.3);
    expect(dist).toBeGreaterThan(0.9);
    expect(dist).toBeLessThan(1.1);
  });
});
