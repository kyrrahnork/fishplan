# Requirements Document

## Introduction

The Fishing Trip Planner is a web application that helps anglers in Washington State plan fishing trips based on available time. Users provide their location and time constraints (total trip time and maximum one-way driving time), and the application identifies reachable fishing locations and determines which fish species can legally be caught at each location on the current date. The application integrates with the Google Maps Distance Matrix API for drive time calculations and the Washington Department of Fish and Wildlife (WDFW) data source for fishing regulations.

## Glossary

- **Trip_Planner_UI**: The user-facing web interface for entering trip parameters and viewing results
- **Trip_Planning_Service**: The backend orchestrator that coordinates location filtering and regulation lookups
- **Location_Service**: The service responsible for managing fishing location data and determining reachability
- **Google_Maps_Client**: The wrapper component around the Google Maps Distance Matrix API
- **Regulation_Service**: The service that retrieves and interprets WDFW fishing regulations
- **Regulation_Cache**: The storage layer for parsed WDFW regulation data
- **Location_Database**: The curated database of known Washington State fishing locations
- **Straight_Line_Pre_Filter**: The Haversine-based distance filter applied before Google Maps API calls
- **FishingLocation**: A data record representing a known fishing spot with coordinates and WDFW identifiers
- **TripRequest**: The user input containing origin, time constraints, and trip date
- **CatchableSpecies**: A fish species determined to be legally catchable at a location on a given date

## Requirements

### Requirement 1: User Location Input

**User Story:** As an angler, I want to provide my starting location, so that the app can calculate driving times to fishing spots.

#### Acceptance Criteria

1. WHEN the user opens the Trip_Planner_UI, THE Trip_Planner_UI SHALL request browser geolocation permission to determine the user's current coordinates
2. WHEN browser geolocation is denied or unavailable, THE Trip_Planner_UI SHALL prompt the user to manually enter a starting address or zip code
3. WHEN the user provides a manual address, THE Google_Maps_Client SHALL convert the address to latitude and longitude coordinates using the Geocoding API
4. THE Trip_Planning_Service SHALL validate that the provided origin coordinates fall within Washington State geographic bounds

### Requirement 2: Trip Parameter Input

**User Story:** As an angler, I want to specify my total trip time and maximum one-way driving time, so that the app only shows locations I can realistically visit.

#### Acceptance Criteria

1. THE Trip_Planner_UI SHALL accept a maximum one-way driving time input in minutes
2. THE Trip_Planner_UI SHALL accept a total trip time input in minutes
3. THE Trip_Planning_Service SHALL validate that the maximum one-way driving time is between 1 and 480 minutes
4. THE Trip_Planning_Service SHALL validate that the total trip time is greater than or equal to twice the maximum one-way driving time
5. WHEN the user provides a trip date, THE Trip_Planning_Service SHALL use that date for regulation lookups
6. WHEN no trip date is provided, THE Trip_Planning_Service SHALL default to the current date

### Requirement 3: Location Pre-Filtering

**User Story:** As a system operator, I want to minimize unnecessary Google Maps API calls, so that costs are controlled and response times are fast.

#### Acceptance Criteria

1. WHEN a trip request is received, THE Location_Service SHALL apply the Straight_Line_Pre_Filter using Haversine distance to eliminate locations that are obviously beyond driving range
2. THE Straight_Line_Pre_Filter SHALL use a multiplier of at least 1.5 times the straight-line distance equivalent of the maximum drive time to avoid false negatives
3. THE Straight_Line_Pre_Filter SHALL never exclude a location that would be within the maximum drive time by road (no false negatives)

### Requirement 4: Drive Time Calculation

**User Story:** As an angler, I want accurate driving times to fishing spots, so that I can trust the results when planning my trip.

#### Acceptance Criteria

1. WHEN candidate locations pass the pre-filter, THE Google_Maps_Client SHALL send batched requests to the Google Maps Distance Matrix API with up to 25 destinations per request
2. WHEN the Distance Matrix API returns drive times, THE Location_Service SHALL include only locations with a one-way drive time less than or equal to the user's specified maximum
3. THE Google_Maps_Client SHALL authenticate requests using a server-side API key that is never exposed to the client
4. WHEN the Google Maps API returns an error or is unreachable, THE Google_Maps_Client SHALL retry with exponential backoff
5. IF the Google Maps API remains unavailable after retries, THEN THE Trip_Planning_Service SHALL return an error indicating drive times cannot be calculated

### Requirement 5: Regulation Retrieval

**User Story:** As an angler, I want to know the current fishing regulations for each reachable location, so that I only fish where and for what is legally allowed.

#### Acceptance Criteria

1. WHEN a reachable location is identified, THE Regulation_Service SHALL query the WDFW data source for fishing regulations matching the location's WDFW location code
2. THE Regulation_Service SHALL parse regulation data to extract species name, season open date, season close date, daily limit, size restrictions, gear restrictions, and special notes
3. WHEN regulation data is available in the Regulation_Cache and is not stale, THE Regulation_Service SHALL serve the cached data instead of querying the WDFW data source
4. WHEN regulation data is fetched from the WDFW data source, THE Regulation_Service SHALL store the parsed result in the Regulation_Cache with a TTL aligned to seasonal regulation update frequency
5. THE Regulation_Service SHALL determine a species is catchable at a location only when the trip date falls within the species' open season date range at that location

### Requirement 6: Regulation Cache Management

**User Story:** As a system operator, I want regulation data to be cached, so that repeated requests do not overload the WDFW data source and response times remain fast.

#### Acceptance Criteria

1. THE Regulation_Cache SHALL store regulation data keyed by WDFW location code and effective date range
2. WHEN a cached regulation entry's effective date range no longer includes the current date, THE Regulation_Cache SHALL invalidate that entry
3. WHEN the Regulation_Cache contains a valid entry for a requested location and date, THE Regulation_Service SHALL return the cached data without querying the WDFW data source

### Requirement 7: Trip Results Assembly

**User Story:** As an angler, I want to see a combined list of reachable fishing spots and what I can catch at each one, so that I can choose the best destination for my trip.

#### Acceptance Criteria

1. THE Trip_Planning_Service SHALL merge each reachable location's drive time data with its corresponding regulation data into a TripSpot result
2. WHEN regulation data is unavailable for a reachable location, THE Trip_Planning_Service SHALL still include that location in the results with a warning that regulation data is unavailable
3. THE Trip_Planning_Service SHALL return results that include for each spot: location name, water body type, drive time, drive distance, catchable species list, and a human-readable regulation summary
4. THE Trip_Planner_UI SHALL display the list of reachable fishing spots with their catchable species and driving information
5. THE Trip_Planner_UI SHALL allow the user to sort results by drive time or filter by fish species

### Requirement 8: WDFW Data Unavailability Handling

**User Story:** As an angler, I want to still see reachable locations even when regulation data is temporarily unavailable, so that I can plan my trip and check regulations manually.

#### Acceptance Criteria

1. WHEN the WDFW data source is unreachable or returns an unexpected format, THE Regulation_Service SHALL serve stale cached data if available
2. WHEN no cached data is available and the WDFW data source is unreachable, THE Regulation_Service SHALL return an empty regulation set with an unavailability flag
3. WHEN regulation data is flagged as unavailable for any location, THE Trip_Planner_UI SHALL display a warning advising the user to check WDFW directly before fishing

### Requirement 9: No Reachable Locations Handling

**User Story:** As an angler, I want helpful feedback when no fishing spots are within my driving range, so that I can adjust my parameters.

#### Acceptance Criteria

1. WHEN no fishing locations fall within the user's maximum drive time, THE Trip_Planning_Service SHALL return an empty result set with a suggestion to increase the maximum drive time
2. WHEN no reachable locations are found, THE Trip_Planning_Service SHALL optionally include the nearest fishing location and the additional drive time required to reach it

### Requirement 10: Input Validation and Security

**User Story:** As a system operator, I want all user inputs validated and external API keys protected, so that the system is secure and resistant to abuse.

#### Acceptance Criteria

1. THE Trip_Planning_Service SHALL reject trip requests where origin coordinates fall outside Washington State geographic bounds
2. THE Trip_Planning_Service SHALL reject trip requests where the maximum one-way drive time is outside the range of 1 to 480 minutes
3. THE Trip_Planning_Service SHALL enforce rate limiting on the trip planning endpoint to prevent abuse
4. THE Google_Maps_Client SHALL store the API key server-side and never include it in client-facing responses
5. THE Regulation_Service SHALL respect WDFW robots.txt directives and rate limits when querying the data source
