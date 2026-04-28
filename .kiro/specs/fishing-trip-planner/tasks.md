# Implementation Plan: Fishing Trip Planner

## Overview

Implement a JavaScript web application that helps Washington State anglers plan fishing trips. The app collects user location and time constraints, identifies reachable fishing locations via the Google Maps Distance Matrix API, retrieves WDFW fishing regulations for each spot, and presents a merged list of destinations with catchable species. The backend is built with Node.js/Express and the frontend uses vanilla JavaScript.

## Tasks

- [x] 1. Set up project structure and core data models
  - [x] 1.1 Initialize project and install dependencies
    - Create project directory structure: `src/`, `src/models/`, `src/services/`, `src/routes/`, `src/utils/`, `src/client/`
    - Initialize `package.json` with Node.js/Express dependencies
    - Set up Express server entry point in `src/server.js`
    - Add environment variable configuration for Google Maps API key and port
    - _Requirements: 4.3, 10.4_

  - [x] 1.2 Define core data models
    - Create `src/models/FishingLocation.js` with fields: id, name, type (RIVER/LAKE), latitude, longitude, county, wdfwRegionId, wdfwLocationCode
    - Create `src/models/TripRequest.js` with fields: originLatitude, originLongitude, totalTripTimeMinutes, maxDriveTimeMinutes, date
    - Create `src/models/FishingRegulation.js` with fields: locationCode, species, seasonOpen, seasonClose, dailyLimit, minSize, maxSize, gearRestrictions, specialNotes
    - Create `src/models/TripSpot.js` with fields: location, driveTimeMinutes, driveDistanceMiles, catchableSpecies, regulationSummary
    - _Requirements: 7.3_

  - [x] 1.3 Seed the Location Database
    - Create `src/data/locations.js` with a curated list of Washington State fishing locations (rivers and lakes) including coordinates and WDFW location codes
    - Export a function to retrieve all locations
    - _Requirements: 3.1_

- [x] 2. Implement input validation and trip request handling
  - [x] 2.1 Implement TripRequest validation
    - Create `src/utils/validation.js`
    - Validate origin coordinates fall within Washington State geographic bounds (lat ~45.5–49.0, lon ~-124.8–-116.9)
    - Validate maxDriveTimeMinutes is between 1 and 480
    - Validate totalTripTimeMinutes >= 2 * maxDriveTimeMinutes
    - Default trip date to current date if not provided
    - Return descriptive error messages for invalid inputs
    - _Requirements: 1.4, 2.3, 2.4, 2.5, 2.6, 10.1, 10.2_

  - [ ]* 2.2 Write property tests for input validation
    - **Property 1: Any coordinates outside WA bounds are always rejected**
    - **Property 2: Any maxDriveTimeMinutes outside 1–480 are always rejected**
    - **Property 3: totalTripTimeMinutes < 2 * maxDriveTimeMinutes is always rejected**
    - **Validates: Requirements 1.4, 2.3, 2.4, 10.1, 10.2**

  - [x] 2.3 Create trip planning API route
    - Create `src/routes/tripRoutes.js` with POST `/api/plan-trip` endpoint
    - Parse and validate the TripRequest body
    - Wire validation into the route, returning 400 on invalid input
    - Add rate limiting middleware on the endpoint
    - _Requirements: 2.1, 2.2, 10.3_

- [x] 3. Implement Location Service with straight-line pre-filter
  - [x] 3.1 Implement Haversine distance utility
    - Create `src/utils/haversine.js` with a function that calculates straight-line distance in miles between two lat/lon pairs
    - _Requirements: 3.1_

  - [x] 3.2 Implement straight-line pre-filter
    - Create `src/services/locationService.js`
    - Implement `preFilterLocations(origin, maxDriveTimeMinutes, allLocations)` that uses Haversine distance with a 1.5x multiplier to eliminate obviously out-of-range locations
    - Convert maxDriveTimeMinutes to an approximate distance using an average speed assumption, then apply the 1.5x multiplier
    - _Requirements: 3.1, 3.2, 3.3_

  - [ ]* 3.3 Write property tests for pre-filter
    - **Property 4: The pre-filter never excludes a location that is within the straight-line distance threshold (no false negatives)**
    - **Validates: Requirements 3.2, 3.3**

- [x] 4. Implement Google Maps Client
  - [x] 4.1 Implement Google Maps Distance Matrix client
    - Create `src/services/googleMapsClient.js`
    - Implement `getDriveTimes(origin, destinations)` that calls the Distance Matrix API
    - Batch destinations into groups of up to 25 per request
    - Parse API responses into `{ locationId, driveTimeMinutes, driveDistanceMiles }` objects
    - Authenticate using server-side API key from environment variables
    - _Requirements: 4.1, 4.3_

  - [x] 4.2 Implement retry logic with exponential backoff
    - Add retry wrapper with exponential backoff for Google Maps API calls
    - Return a clear error when retries are exhausted
    - _Requirements: 4.4, 4.5_

  - [x] 4.3 Implement Geocoding fallback for manual address entry
    - Add `geocodeAddress(address)` function to `googleMapsClient.js` that converts an address/zip code to lat/lon coordinates
    - _Requirements: 1.3_

  - [ ]* 4.4 Write unit tests for Google Maps Client
    - Test batching logic with mocked API responses
    - Test retry behavior on API errors
    - Test geocoding address conversion
    - _Requirements: 4.1, 4.4_

- [x] 5. Implement drive time filtering in Location Service
  - [x] 5.1 Complete Location Service with drive time filtering
    - Add `getReachableLocations(origin, maxDriveTimeMinutes)` to `src/services/locationService.js`
    - Orchestrate: load all locations → pre-filter → get drive times via Google Maps Client → filter by maxDriveTimeMinutes
    - Return array of ReachableLocation objects with drive time and distance
    - _Requirements: 4.2_

  - [ ]* 5.2 Write property tests for drive time filtering
    - **Property 5: All returned locations have driveTimeMinutes <= maxDriveTimeMinutes**
    - **Validates: Requirements 4.2**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement Regulation Service and Cache
  - [x] 7.1 Implement Regulation Cache
    - Create `src/services/regulationCache.js`
    - Implement in-memory cache keyed by WDFW location code and effective date range
    - Implement `get(locationCode, date)` that returns cached data if the date falls within the cached entry's effective range
    - Implement `set(locationCode, regulations, effectiveDateRange)` to store parsed regulation data
    - Implement cache invalidation when the effective date range no longer includes the current date
    - _Requirements: 6.1, 6.2, 6.3_

  - [x] 7.2 Implement Regulation Service
    - Create `src/services/regulationService.js`
    - Implement `getRegulations(locationCode, date)` that checks cache first, then queries WDFW data source on cache miss
    - Parse WDFW response to extract: species name, season open/close dates, daily limit, size restrictions, gear restrictions, special notes
    - Store parsed results in cache with TTL aligned to seasonal updates
    - Determine catchable species by checking if the trip date falls within each species' open season
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [ ]* 7.3 Write property tests for season date filtering
    - **Property 6: A species is returned as catchable only when the trip date falls within its seasonOpen–seasonClose range**
    - **Validates: Requirements 5.5**

  - [ ]* 7.4 Write unit tests for Regulation Cache
    - Test cache hit returns data without querying WDFW
    - Test cache miss triggers WDFW query
    - Test cache invalidation on expired date range
    - _Requirements: 6.1, 6.2, 6.3_

- [x] 8. Implement Trip Planning Service orchestration
  - [x] 8.1 Implement Trip Planning Service
    - Create `src/services/tripPlanningService.js`
    - Implement `planTrip(tripRequest)` that orchestrates the full flow:
      1. Call Location Service to get reachable locations
      2. For each reachable location, call Regulation Service to get catchable species
      3. Merge location data with regulation data into TripSpot results
      4. Generate human-readable regulation summaries
    - Fetch regulations for multiple locations concurrently using `Promise.all`
    - _Requirements: 7.1, 7.3_

  - [x] 8.2 Implement graceful degradation for regulation failures
    - When regulation data is unavailable for a location, include the location with an unavailability warning
    - When WDFW is unreachable, serve stale cached data if available; otherwise return empty regulation set with unavailability flag
    - _Requirements: 7.2, 8.1, 8.2_

  - [x] 8.3 Implement no-results handling
    - When no locations are reachable, return an empty result set with a suggestion to increase max drive time
    - Optionally include the nearest fishing location and the additional drive time needed
    - _Requirements: 9.1, 9.2_

  - [ ]* 8.4 Write unit tests for Trip Planning Service
    - Test merging of location and regulation data
    - Test graceful degradation when regulations are unavailable
    - Test no-results scenario returns helpful suggestion
    - _Requirements: 7.1, 7.2, 8.1, 8.2, 9.1_

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Implement Trip Planner UI
  - [x] 10.1 Create HTML page and layout
    - Create `src/client/index.html` with the trip planner form and results container
    - Include input fields for: starting location (with geolocation button), max one-way drive time, total trip time, trip date
    - Add a results section with a sortable/filterable table or card layout
    - _Requirements: 2.1, 2.2, 7.4_

  - [x] 10.2 Implement geolocation and manual address entry
    - Create `src/client/app.js`
    - Request browser geolocation on page load
    - If geolocation is denied or unavailable, show a manual address/zip code input field
    - On manual entry, call the backend geocoding endpoint to convert to coordinates
    - _Requirements: 1.1, 1.2, 1.3_

  - [x] 10.3 Implement trip planning form submission and results display
    - Submit trip parameters to POST `/api/plan-trip`
    - Render results as a list of fishing spots showing: location name, water body type, drive time, drive distance, catchable species, regulation summary
    - Display warnings when regulation data is unavailable for any location
    - Display a helpful message when no reachable locations are found
    - _Requirements: 7.4, 7.5, 8.3, 9.1_

  - [x] 10.4 Implement sorting and filtering
    - Add sort controls for drive time (ascending/descending)
    - Add a species filter dropdown populated from the results
    - _Requirements: 7.5_

- [x] 11. Wire everything together and add static file serving
  - [x] 11.1 Wire API routes and serve frontend
    - Mount trip planning routes in `src/server.js`
    - Add a geocoding endpoint (POST `/api/geocode`) that calls the Google Maps Client
    - Serve static files from `src/client/` directory
    - Add CORS and JSON body parsing middleware
    - _Requirements: 1.3, 10.4_

  - [x] 11.2 Add WDFW rate limiting and robots.txt compliance
    - Implement request throttling in the Regulation Service to respect WDFW rate limits
    - Add configurable delay between WDFW requests
    - _Requirements: 10.5_

  - [ ]* 11.3 Write integration tests for the full trip planning flow
    - Test end-to-end flow with stubbed Google Maps and WDFW responses
    - Verify correct merging of location and regulation data
    - Verify error handling when external services are unavailable
    - _Requirements: 7.1, 7.2, 8.1, 8.2_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from the design
- Unit tests validate specific examples and edge cases
- All code is JavaScript (Node.js/Express backend, vanilla JS frontend)
