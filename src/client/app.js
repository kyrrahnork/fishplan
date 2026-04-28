(function () {
  'use strict';

  // ---- State ----
  let userLat = null;
  let userLon = null;
  let currentResults = []; // raw spots from API

  // ---- DOM refs ----
  const form = document.getElementById('trip-form');
  const locationDisplay = document.getElementById('location-display');
  const geolocateBtn = document.getElementById('geolocate-btn');
  const manualLocationDiv = document.getElementById('manual-location');
  const addressInput = document.getElementById('address-input');
  const geocodeBtn = document.getElementById('geocode-btn');

  // ---- Statewide Rules Popover ----
  var rulesBtn = document.getElementById('statewide-rules-btn');
  var rulesPopover = document.getElementById('statewide-rules-popover');
  var popoverCloseBtn = document.getElementById('popover-close-btn');

  if (rulesBtn && rulesPopover) {
    rulesBtn.addEventListener('click', function () {
      rulesPopover.classList.remove('hidden');
    });
    popoverCloseBtn.addEventListener('click', function () {
      rulesPopover.classList.add('hidden');
    });
    rulesPopover.addEventListener('click', function (e) {
      if (e.target === rulesPopover) {
        rulesPopover.classList.add('hidden');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !rulesPopover.classList.contains('hidden')) {
        rulesPopover.classList.add('hidden');
      }
    });
  }

  // ---- Location Rules Lookup ----
  var locationSearchInput = document.getElementById('location-search');
  var locationSearchBtn = document.getElementById('location-search-btn');
  var lookupResults = document.getElementById('lookup-results');

  async function searchLocation() {
    var query = locationSearchInput.value.trim();
    if (!query) return;

    lookupResults.classList.remove('hidden');
    lookupResults.innerHTML = '<p style="color:var(--color-text-secondary)">Searching...</p>';

    try {
      var res = await fetch('/api/locations/search?q=' + encodeURIComponent(query));
      var data = await res.json();

      if (!data.results || data.results.length === 0) {
        lookupResults.innerHTML = '<p style="color:var(--color-text-secondary)">No locations found matching "' + escapeHtml(query) + '".</p>';
        return;
      }

      lookupResults.innerHTML = data.results.map(function (loc) {
        function renderRulesList(rules) {
          return (rules || []).map(function (r) {
            var parts = ['<strong>' + escapeHtml(r.species) + '</strong>: ' + escapeHtml(r.seasonOpen) + ' – ' + escapeHtml(r.seasonClose)];
            if (r.dailyLimit != null) parts.push('daily limit ' + r.dailyLimit);
            if (r.minSize != null) parts.push('min ' + r.minSize + '"');
            if (r.maxSize != null) parts.push('max ' + r.maxSize + '"');
            if (r.gearRestrictions) parts.push(escapeHtml(r.gearRestrictions));
            if (r.specialNotes) parts.push(escapeHtml(r.specialNotes));
            return '<li>' + parts.join(', ') + '</li>';
          }).join('');
        }

        var bodyHtml = '';
        if (loc.sections && loc.sections.length > 0) {
          bodyHtml = loc.sections.map(function (section) {
            return (
              '<div class="river-section">' +
                '<h4 class="section-name">📍 ' + escapeHtml(section.name) + '</h4>' +
                '<ul class="section-rules">' + renderRulesList(section.rules) + '</ul>' +
              '</div>'
            );
          }).join('');
        } else {
          bodyHtml = '<ul style="font-size:0.85rem;padding-left:1.25rem;color:var(--color-text-secondary)">' + renderRulesList(loc.rules) + '</ul>';
        }

        return (
          '<div class="spot-card" style="border-left-color:var(--color-primary)">' +
            '<div class="spot-card-header">' +
              '<span class="spot-name">' + escapeHtml(loc.name) + '</span>' +
              '<span class="spot-type">' + escapeHtml(loc.type) + '</span>' +
            '</div>' +
            '<div class="spot-meta"><span>📍 ' + escapeHtml(loc.county) + ' Co.</span>' +
              '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc.name + ', Washington') + '" target="_blank" rel="noopener" class="map-link">🗺️ Map</a>' +
            '</div>' +
            bodyHtml +
          '</div>'
        );
      }).join('');
    } catch (err) {
      lookupResults.innerHTML = '<p style="color:#c62828">Error searching: ' + escapeHtml(err.message) + '</p>';
    }
  }

  if (locationSearchBtn) {
    locationSearchBtn.addEventListener('click', searchLocation);
  }
  if (locationSearchInput) {
    locationSearchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        searchLocation();
      }
    });
  }

  var locationClearBtn = document.getElementById('location-clear-btn');
  if (locationClearBtn) {
    locationClearBtn.addEventListener('click', function () {
      locationSearchInput.value = '';
      lookupResults.innerHTML = '';
      lookupResults.classList.add('hidden');
    });
  }

  const locationError = document.getElementById('location-error');
  const maxDriveInput = document.getElementById('max-drive-time');
  const totalTripInput = document.getElementById('total-trip-time');
  const tripDateInput = document.getElementById('trip-date');
  const submitBtn = document.getElementById('submit-btn');
  const resultsSection = document.getElementById('results-section');
  const resultsContainer = document.getElementById('results-container');
  const sortSelect = document.getElementById('sort-select');
  const speciesFilter = document.getElementById('species-filter');
  const typeFilter = document.getElementById('type-filter');
  const loadingDiv = document.getElementById('loading');
  const globalError = document.getElementById('global-error');

  // ---- Helpers ----
  function show(el) { el.classList.remove('hidden'); }
  function hide(el) { el.classList.add('hidden'); }

  function showLocationError(msg) {
    locationError.textContent = msg;
    show(locationError);
  }

  function clearLocationError() {
    locationError.textContent = '';
    hide(locationError);
  }

  function showGlobalError(msg) {
    globalError.textContent = msg;
    show(globalError);
  }

  function clearGlobalError() {
    globalError.textContent = '';
    hide(globalError);
  }

  function setLoading(on) {
    if (on) {
      show(loadingDiv);
      submitBtn.disabled = true;
    } else {
      hide(loadingDiv);
      submitBtn.disabled = false;
    }
  }

  // ---- Geolocation (Task 10.2) ----
  function requestGeolocation() {
    if (!navigator.geolocation) {
      showManualEntry('Geolocation is not supported by your browser.');
      return;
    }

    locationDisplay.value = 'Detecting your location…';
    clearLocationError();

    navigator.geolocation.getCurrentPosition(
      function (pos) {
        userLat = pos.coords.latitude;
        userLon = pos.coords.longitude;
        locationDisplay.value = userLat.toFixed(4) + ', ' + userLon.toFixed(4);
        hide(manualLocationDiv);
        clearLocationError();
      },
      function () {
        showManualEntry('Location access denied or unavailable.');
      },
      { timeout: 10000, maximumAge: 300000 }
    );
  }

  function showManualEntry(reason) {
    locationDisplay.value = '';
    locationDisplay.placeholder = 'Enter address below';
    show(manualLocationDiv);
    if (reason) {
      showLocationError(reason + ' Please enter your address manually.');
    }
  }

  async function geocodeAddress() {
    var address = addressInput.value.trim();
    if (!address) {
      showLocationError('Please enter an address or zip code.');
      return;
    }

    clearLocationError();
    geocodeBtn.disabled = true;
    geocodeBtn.textContent = 'Looking up…';

    try {
      var res = await fetch('/api/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: address }),
      });

      if (!res.ok) {
        var errData = await res.json().catch(function () { return {}; });
        throw new Error(errData.error || 'Geocoding failed. Please try a different address.');
      }

      var data = await res.json();
      userLat = data.latitude;
      userLon = data.longitude;
      locationDisplay.value = address + ' (' + userLat.toFixed(4) + ', ' + userLon.toFixed(4) + ')';
      clearLocationError();
    } catch (err) {
      showLocationError(err.message);
    } finally {
      geocodeBtn.disabled = false;
      geocodeBtn.textContent = 'Look Up';
    }
  }

  geolocateBtn.addEventListener('click', requestGeolocation);
  geocodeBtn.addEventListener('click', geocodeAddress);

  // Also allow Enter key in address field
  addressInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      geocodeAddress();
    }
  });

  // Request geolocation on page load
  requestGeolocation();

  // ---- Form Submission & Results (Task 10.3) ----
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearGlobalError();

    // Validate location
    if (userLat == null || userLon == null) {
      showLocationError('Please provide your starting location first.');
      return;
    }

    var maxDrive = parseInt(maxDriveInput.value, 10);
    var totalTrip = parseInt(totalTripInput.value, 10);

    if (isNaN(maxDrive) || maxDrive < 1 || maxDrive > 480) {
      showGlobalError('Max drive time must be between 1 and 480 minutes.');
      return;
    }

    if (isNaN(totalTrip) || totalTrip < maxDrive * 2) {
      showGlobalError('Total trip time must be at least ' + (maxDrive * 2) + ' minutes (2× max drive time).');
      return;
    }

    var body = {
      originLatitude: userLat,
      originLongitude: userLon,
      maxDriveTimeMinutes: maxDrive,
      totalTripTimeMinutes: totalTrip,
    };

    if (tripDateInput.value) {
      body.date = tripDateInput.value;
    }

    setLoading(true);
    hide(resultsSection);

    try {
      var res = await fetch('/api/plan-trip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        var errData = await res.json().catch(function () { return {}; });
        var msg = errData.errors
          ? errData.errors.join('. ')
          : errData.error || 'Something went wrong. Please try again.';
        throw new Error(msg);
      }

      var data = await res.json();
      currentResults = data.spots || [];

      if (currentResults.length === 0) {
        renderNoResults(data.message);
      } else {
        populateSpeciesFilter(currentResults);
        renderResults();
      }

      show(resultsSection);
    } catch (err) {
      showGlobalError(err.message);
    } finally {
      setLoading(false);
    }
  });

  function renderNoResults(message) {
    resultsContainer.innerHTML =
      '<div class="no-results">' +
        '<div class="icon">🐟</div>' +
        '<p>' + escapeHtml(message || 'No fishing spots found within your driving range. Try increasing your max drive time.') + '</p>' +
      '</div>';
  }

  function renderResults() {
    var spots = getFilteredAndSortedSpots();

    if (spots.length === 0) {
      resultsContainer.innerHTML =
        '<div class="no-results"><p>No spots match the current filter.</p></div>';
      return;
    }

    resultsContainer.innerHTML = spots.map(renderSpotCard).join('');
  }

  function renderSpotCard(spot) {
    var loc = spot.location;
    var warningClass = spot.regulationsUnavailable ? ' warning' : '';

    var warningHtml = '';
    if (spot.regulationsUnavailable) {
      warningHtml =
        '<div class="regulation-warning" role="alert">' +
          '⚠️ Regulation data unavailable — check WDFW before fishing.' +
        '</div>';
    }

    var bodyHtml = '';

    if (spot.sections && spot.sections.length > 0) {
      // Section-based location (rivers with multiple regulated sections)
      bodyHtml = spot.sections.map(function (section) {
        var sectionRulesHtml = section.regulations.map(function (r) {
          var open = new Date(r.seasonOpen).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          var close = new Date(r.seasonClose).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          var parts = ['<strong>' + escapeHtml(r.species) + '</strong>: ' + open + ' – ' + close];
          if (r.dailyLimit != null) parts.push('limit ' + r.dailyLimit);
          if (r.minSize != null) parts.push('min ' + r.minSize + '"');
          if (r.maxSize != null) parts.push('max ' + r.maxSize + '"');
          if (r.gearRestrictions) parts.push(escapeHtml(r.gearRestrictions));
          if (r.specialNotes) parts.push(escapeHtml(r.specialNotes));
          return '<li>' + parts.join(', ') + '</li>';
        }).join('');

        return (
          '<div class="river-section">' +
            '<h4 class="section-name">📍 ' + escapeHtml(section.name) + '</h4>' +
            '<ul class="section-rules">' + sectionRulesHtml + '</ul>' +
          '</div>'
        );
      }).join('');
    } else {
      // Simple location (lakes, single-rule rivers)
      var speciesHtml = '';
      if (spot.catchableSpecies && spot.catchableSpecies.length > 0) {
        var tags = spot.catchableSpecies.map(function (s) {
          return '<li><span class="species-tag">' + escapeHtml(s.species) + '</span></li>';
        }).join('');
        speciesHtml =
          '<div class="spot-species">' +
            '<h4>Catchable Species</h4>' +
            '<ul class="species-list">' + tags + '</ul>' +
          '</div>';
      } else if (!spot.regulationsUnavailable) {
        speciesHtml =
          '<div class="spot-species">' +
            '<h4>Catchable Species</h4>' +
            '<p style="font-size:0.85rem;color:var(--color-text-secondary)">No species currently in season.</p>' +
          '</div>';
      }

      bodyHtml = speciesHtml +
        '<div class="spot-regulations">' +
          '<strong>Regulations:</strong> ' + escapeHtml(spot.regulationSummary) +
        '</div>' +
        '<div class="spot-salmon">' +
          '<strong>🐟 Salmon:</strong> ' + escapeHtml(spot.salmonInfo || 'No salmon rules listed for this location.') +
        '</div>';
    }

    return (
      '<article class="spot-card' + warningClass + '">' +
        '<div class="spot-card-header">' +
          '<span class="spot-name">' + escapeHtml(loc.name) + '</span>' +
          '<span class="spot-type">' + escapeHtml(loc.type) + '</span>' +
        '</div>' +
        '<div class="spot-meta">' +
          '<span>🚗 ' + spot.driveTimeMinutes + ' min</span>' +
          '<span>📏 ' + spot.driveDistanceMiles.toFixed(1) + ' mi</span>' +
          (loc.county ? '<span>📍 ' + escapeHtml(loc.county) + '</span>' : '') +
          '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc.name + ', Washington') + '" target="_blank" rel="noopener" class="map-link">🗺️ Map</a>' +
        '</div>' +
        warningHtml +
        bodyHtml +
      '</article>'
    );
  }

  function escapeHtml(str) {
    if (!str) return '';
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  // ---- Sorting & Filtering (Task 10.4) ----
  function getFilteredAndSortedSpots() {
    var spots = currentResults.slice();

    // Filter by type (lake/river)
    var selectedType = typeFilter ? typeFilter.value : '';
    if (selectedType) {
      spots = spots.filter(function (spot) {
        return spot.location && spot.location.type === selectedType;
      });
    }

    // Filter by species
    var selectedSpecies = speciesFilter.value;
    if (selectedSpecies) {
      spots = spots.filter(function (spot) {
        return spot.catchableSpecies && spot.catchableSpecies.some(function (s) {
          return s.species === selectedSpecies;
        });
      });
    }

    // Sort by drive time
    var sortDir = sortSelect.value;
    spots.sort(function (a, b) {
      return sortDir === 'asc'
        ? a.driveTimeMinutes - b.driveTimeMinutes
        : b.driveTimeMinutes - a.driveTimeMinutes;
    });

    return spots;
  }

  function populateSpeciesFilter(spots) {
    var speciesSet = new Set();
    spots.forEach(function (spot) {
      if (spot.catchableSpecies) {
        spot.catchableSpecies.forEach(function (s) {
          speciesSet.add(s.species);
        });
      }
    });

    var sorted = Array.from(speciesSet).sort();

    // Reset options
    speciesFilter.innerHTML = '<option value="">All species</option>';
    sorted.forEach(function (name) {
      var opt = document.createElement('option');
      opt.value = name;
      opt.textContent = name;
      speciesFilter.appendChild(opt);
    });
  }

  sortSelect.addEventListener('change', renderResults);
  speciesFilter.addEventListener('change', renderResults);
  if (typeFilter) {
    typeFilter.addEventListener('change', renderResults);
  }

})();
