const express = require('express');
const rateLimit = require('express-rate-limit');
const { validateTripRequest } = require('../utils/validation');
const { planTrip } = require('../services/tripPlanningService');
const { geocodeAddress } = require('../services/googleMapsClient');
const { getRegulations, loadRegulationsData } = require('../services/regulationService');

/**
 * Creates the trip planning router.
 * Accepts optional dependency overrides for testing.
 *
 * @param {object} [deps]
 * @param {Function} [deps.planTrip]
 * @param {Function} [deps.geocodeAddress]
 * @returns {express.Router}
 */
function createRouter(deps = {}) {
  const _planTrip = deps.planTrip || planTrip;
  const _geocodeAddress = deps.geocodeAddress || geocodeAddress;

  const router = express.Router();

  const planTripLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
  });

  router.post('/plan-trip', planTripLimiter, async (req, res) => {
    const result = validateTripRequest(req.body);

    if (result.errors) {
      return res.status(400).json({ errors: result.errors });
    }

    try {
      const tripPlanResult = await _planTrip(result.tripRequest);
      return res.json(tripPlanResult);
    } catch (error) {
      return res.status(500).json({ error: error.message || 'An error occurred while planning the trip.' });
    }
  });

  router.post('/geocode', async (req, res) => {
    const { address } = req.body;

    if (!address || typeof address !== 'string' || address.trim().length === 0) {
      return res.status(400).json({ error: 'Address is required.' });
    }

    try {
      const { latitude, longitude } = await _geocodeAddress(address);
      return res.json({ latitude, longitude });
    } catch (error) {
      return res.status(400).json({ error: error.message || 'Unable to geocode the provided address.' });
    }
  });

  router.get('/locations/search', (req, res) => {
    const query = (req.query.q || '').trim().toLowerCase();
    if (!query) {
      return res.status(400).json({ error: 'Search query is required (?q=...)' });
    }

    const data = loadRegulationsData();
    const matches = [];

    for (const [code, loc] of Object.entries(data.locations)) {
      if (loc.name.toLowerCase().includes(query) || code.includes(query)) {
        matches.push({
          code,
          name: loc.name,
          county: loc.county,
          type: loc.type,
          rules: loc.rules || null,
          sections: loc.sections || null,
        });
      }
    }

    return res.json({ query, results: matches });
  });

  return router;
}

// Default export: router with real dependencies (used by server.js)
module.exports = createRouter();
module.exports.createRouter = createRouter;
