# Design Document: Fishing Trip Planner

## Overview

The Fishing Trip Planner is an application that helps anglers in Washington State plan fishing trips based on available time. Users enter their total trip time and maximum one-way driving time (i.e. 6 hours total, no more than 1hr drive each way), and the app identifies reachable fishing locations (rivers and lakes) using the Google Maps API. For each reachable location, the app queries Washington Department of Fish and Wildlife (WDFW) regulations to determine which fish species can legally be caught on the current date, accounting for location-specific rules and seasonal regulations. The result is a curated list of fishing spots within driving range, paired with what the user can actually fish for at each one.

This solves the common problem of manually cross-referencing drive times, location availability, and complex fishing regulations — consolidating it into a single planning workflow.

## Architecture

```mermaid
graph TD
    User[User / Browser] -->|Enter trip time & location| UI[Trip Planner UI]
    UI -->|Request reachable locations| TPS[Trip Planning Service]
    TPS -->|Get drive times to known spots| GMAPI[Google Maps Distance Matrix API]
    TPS -->|Filter by max drive time| LDB[(Location Database)]
    TPS -->|Get regulations for reachable spots| RS[Regulation Service]
    RS -->|Scrape/query current rules| WDFW[WDFW Website / Data Source]
    RS -->|Cache regulations| RC[(Regulation Cache)]
    TPS -->|Return filtered results| UI
    UI -->|Display spots + species| User
```

### Key Architectural Decisions

- **Location Database**: A curated database of known fishing locations (rivers, lakes) in Washington State with their coordinates. This avoids querying Google Maps for every possible body of water on each request.
- **Regulation Cache**: WDFW regulations change infrequently (seasonal updates). Caching regulation data reduces load on the WDFW source and improves response times.
- **Separation of Concerns**: The Trip Planning Service orchestrates the workflow, while the Regulation Service handles the complexity of parsing WDFW rules independently.

## Component Diagram

```mermaid
graph LR
    subgraph Frontend
        UI[Trip Planner UI]
    end

    subgraph Backend
        TPS[Trip Planning Service]
        LS[Location Service]
        RS[Regulation Service]
        GMS[Google Maps Client]
    end

    subgraph External
        GMAPI[Google Maps API]
        WDFW[WDFW Data Source]
    end

    subgraph Storage
        LDB[(Location DB)]
        RC[(Regulation Cache)]
    end

    UI --> TPS
    TPS --> LS
    TPS --> RS
    LS --> GMS
    LS --> LDB
    GMS --> GMAPI
    RS --> WDFW
    RS --> RC
```

## Components and Interfaces

### Component 1: Trip Planner UI

**Purpose**: Provides the user-facing interface for entering trip parameters and viewing results.

**Responsibilities**:
- Collect user's current location (via browser geolocation or manual entry)
- Accept maximum one-way driving time input
- Display a list of reachable fishing locations with catchable species
- Show driving time and distance for each location
- Allow sorting/filtering of results (e.g., by species, by drive time)

### Component 2: Trip Planning Service

**Purpose**: Central orchestrator that coordinates location filtering and regulation lookups to produce the final trip plan.

**Responsibilities**:
- Receive trip parameters from the UI (origin, max drive time)
- Request reachable locations from the Location Service
- Request fishing regulations for each reachable location from the Regulation Service
- Merge location data with regulation data
- Return the combined results to the UI
- Handle partial failures gracefully (e.g., if regulations are unavailable for one location, still return others)

### Component 3: Location Service

**Purpose**: Manages the database of fishing locations and determines which are reachable within the user's time constraint.

**Responsibilities**:
- Maintain a curated database of Washington State fishing locations (rivers, lakes) with coordinates and metadata
- Pre-filter locations by straight-line distance to reduce Google Maps API calls
- Call Google Maps Distance Matrix API to get actual driving times for candidate locations
- Return locations that fall within the user's maximum one-way drive time

### Component 4: Google Maps Client

**Purpose**: Wrapper around the Google Maps Distance Matrix API for calculating drive times.

**Responsibilities**:
- Batch requests to the Distance Matrix API (the API supports multiple destinations per call)
- Handle API rate limits and errors
- Parse API responses into internal data structures
- Manage API key authentication

### Component 5: Regulation Service

**Purpose**: Retrieves and interprets WDFW fishing regulations for specific locations and dates.

**Responsibilities**:
- Query WDFW data source for current fishing regulations
- Parse regulation data to extract species, seasons, limits, and restrictions per location
- Match regulations to specific fishing locations by name/identifier
- Cache parsed regulations with appropriate TTL (regulations change seasonally)
- Determine which species are legally catchable at a given location on the current date

### Component 6: Regulation Cache

**Purpose**: Stores parsed WDFW regulation data to avoid repeated scraping/querying.

**Responsibilities**:
- Store regulation data keyed by location and effective date range
- Invalidate stale entries when regulation seasons change
- Serve cached data when available and fresh

## Sequence Diagram: Main Trip Planning Flow

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Trip Planner UI
    participant TPS as Trip Planning Service
    participant LS as Location Service
    participant GMS as Google Maps Client
    participant GMAPI as Google Maps API
    participant RS as Regulation Service
    participant WDFW as WDFW Data Source
    participant RC as Regulation Cache

    U->>UI: Enter location + max drive time
    UI->>TPS: planTrip(origin, maxDriveMinutes)
    TPS->>LS: getReachableLocations(origin, maxDriveMinutes)
    LS->>LS: Pre-filter by straight-line distance
    LS->>GMS: getDriveTimes(origin, candidateLocations[])
    GMS->>GMAPI: Distance Matrix request (batched)
    GMAPI-->>GMS: Drive times for each destination
    GMS-->>LS: Parsed drive time results
    LS-->>TPS: Reachable locations with drive times

    loop For each reachable location
        TPS->>RS: getRegulations(locationId, currentDate)
        RS->>RC: Check cache for location
        alt Cache hit
            RC-->>RS: Cached regulations
        else Cache miss
            RS->>WDFW: Query regulations for location
            WDFW-->>RS: Raw regulation data
            RS->>RS: Parse regulations
            RS->>RC: Store in cache
        end
        RS-->>TPS: Catchable species + rules
    end

    TPS->>TPS: Merge locations with regulations
    TPS-->>UI: List of spots with species info
    UI-->>U: Display fishing trip options
```

## Data Models

### FishingLocation

Represents a known fishing spot in Washington State.

| Field | Type | Description |
|-------|------|-------------|
| id | UUID | Unique identifier |
| name | String | Location name (e.g., "Yakima River", "Lake Chelan") |
| type | Enum: RIVER, LAKE | Type of water body |
| latitude | Float | GPS latitude |
| longitude | Float | GPS longitude |
| county | String | Washington State county |
| wdfwRegionId | String | WDFW region identifier for regulation lookup |
| wdfwLocationCode | String | WDFW-specific location code for matching regulations |

### TripRequest

Input from the user to initiate a trip plan.

| Field | Type | Description |
|-------|------|-------------|
| originLatitude | Float | User's starting latitude |
| originLongitude | Float | User's starting longitude |
| totalTripTimeMinutes | Integer | Total available trip time in minutes |
| maxDriveTimeMinutes | Integer | Maximum one-way driving time in minutes |
| date | Date | Trip date (defaults to today) |

### ReachableLocation

A fishing location enriched with driving information.

| Field | Type | Description |
|-------|------|-------------|
| location | FishingLocation | The fishing spot |
| driveTimeMinutes | Integer | Actual driving time from origin |
| driveDistanceMiles | Float | Driving distance from origin |

### FishingRegulation

Parsed regulation data for a specific location and time period.

| Field | Type | Description |
|-------|------|-------------|
| locationCode | String | WDFW location code |
| species | String | Fish species name (e.g., "Rainbow Trout") |
| seasonOpen | Date | Season opening date |
| seasonClose | Date | Season closing date |
| dailyLimit | Integer | Max fish per day (0 = catch and release only) |
| minSize | Float (nullable) | Minimum size in inches, if applicable |
| maxSize | Float (nullable) | Maximum size in inches, if applicable |
| gearRestrictions | String (nullable) | Gear rules (e.g., "Selective gear rules apply") |
| specialNotes | String (nullable) | Additional restrictions or notes |

### CatchableSpecies

Species available at a specific location on the requested date.

| Field | Type | Description |
|-------|------|-------------|
| species | String | Fish species name |
| dailyLimit | Integer | Allowed daily catch |
| minSize | Float (nullable) | Minimum size requirement |
| maxSize | Float (nullable) | Maximum size requirement |
| gearRestrictions | String (nullable) | Applicable gear rules |
| specialNotes | String (nullable) | Any special notes |

### TripPlanResult

The final output returned to the user.

| Field | Type | Description |
|-------|------|-------------|
| requestDate | Date | The date used for regulation lookup |
| origin | String | User's starting location description |
| maxDriveTimeMinutes | Integer | The requested max drive time |
| spots | List of TripSpot | Reachable spots with fishing info |

### TripSpot

A single fishing destination in the trip plan results.

| Field | Type | Description |
|-------|------|-------------|
| location | FishingLocation | The fishing spot details |
| driveTimeMinutes | Integer | Drive time from origin |
| driveDistanceMiles | Float | Drive distance from origin |
| catchableSpecies | List of CatchableSpecies | What can be fished here today |
| regulationSummary | String | Human-readable regulation summary |

## Error Handling

### Google Maps API Unavailable

**Condition**: Google Maps Distance Matrix API returns errors or is unreachable.
**Response**: Return an error to the user indicating drive times cannot be calculated. Do not fall back to straight-line distance estimates as they would be misleading for trip planning.
**Recovery**: Retry with exponential backoff. If persistent, display a service unavailability message.

### WDFW Data Unavailable

**Condition**: WDFW data source is unreachable or returns unexpected format.
**Response**: Return reachable locations but flag that regulation data is unavailable. Warn the user to check WDFW directly before fishing.
**Recovery**: Serve cached regulation data if available (even if slightly stale). Log the failure for monitoring.

### No Reachable Locations

**Condition**: No fishing locations fall within the user's maximum drive time.
**Response**: Inform the user that no spots were found and suggest increasing the drive time. Optionally show the nearest location and how much additional time would be needed.

### Geolocation Failure

**Condition**: Browser geolocation is denied or unavailable.
**Response**: Prompt the user to manually enter their starting address or zip code. Use Google Maps Geocoding API to convert to coordinates.

## Testing Strategy

### Unit Testing Approach

- Test the straight-line distance pre-filter logic with known coordinates
- Test regulation parsing with sample WDFW data formats
- Test date-based season filtering (open/closed determination)
- Test drive time filtering logic (boundary conditions around max time)

### Integration Testing Approach

- Test Google Maps Client with mocked API responses
- Test Regulation Service with cached sample WDFW data
- Test end-to-end trip planning flow with stubbed external services
- Verify correct merging of location and regulation data

### Property-Based Testing Approach

- All returned locations must have drive times ≤ the requested maximum
- All returned species must have open seasons that include the requested date
- Results should be deterministic for the same inputs and date
- Pre-filter should never exclude locations that would be within drive time (no false negatives from straight-line filter)

## Performance Considerations

- **Google Maps API Batching**: The Distance Matrix API supports up to 25 destinations per request. Batch candidate locations to minimize API calls.
- **Straight-Line Pre-Filter**: Use Haversine distance to eliminate obviously-too-far locations before making API calls. Use a generous multiplier (e.g., 1.5x) on the straight-line distance to account for road routing.
- **Regulation Caching**: Cache WDFW regulation data with a TTL aligned to regulation update frequency (typically seasonal). This avoids repeated scraping on every request.
- **Parallel Requests**: Fetch regulations for multiple locations concurrently rather than sequentially.

## Security Considerations

- **API Key Protection**: Google Maps API key must be stored server-side and never exposed to the client.
- **Rate Limiting**: Implement rate limiting on the trip planning endpoint to prevent abuse and excessive Google Maps API costs.
- **Input Validation**: Validate that coordinates are within Washington State bounds and drive time is within reasonable limits (e.g., 1–480 minutes).
- **WDFW Scraping Ethics**: Respect robots.txt and rate limits when querying WDFW. Consider using official WDFW data feeds if available.

## Dependencies

| Dependency | Purpose | Notes |
|------------|---------|-------|
| Google Maps Distance Matrix API | Calculate actual driving times | Requires API key, pay-per-use pricing |
| Google Maps Geocoding API | Convert addresses to coordinates | For manual location entry fallback |
| WDFW Fishing Regulations Data | Current fishing rules by location | May require web scraping or API if available |
| Location Database | Curated WA fishing spots | Needs initial population and periodic updates |
