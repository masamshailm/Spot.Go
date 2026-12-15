const mapMessage = document.getElementById('map-message');
const locateButton = document.getElementById('locate-btn');

// Leaflet map centered on Cairo. The map pictures (tiles) come from OpenStreetMap.
const map = L.map('map').setView([30.0444, 31.2357], 11);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

let places = [];   // each item: { workspace, marker }
let myMarker = null;

fetch('/api/workspaces')
  .then(function (response) {
    return response.json();
  })
  .then(function (workspaces) {
    const points = [];

    for (let i = 0; i < workspaces.length; i++) {
      const w = workspaces[i];
      if (w.latitude === null || w.longitude === null) continue;

      let priceText = 'No rooms yet';
      if (w.min_price !== null) {
        priceText = 'From EGP ' + w.min_price + ' / hour';
      }

      // The small window that opens when the pin is clicked
      const popup =
        '<b>' + escapeHtml(pick(w, 'name')) + '</b><br>' +
        escapeHtml(w.area) + '<br>' +
        priceText + '<br>' +
        '<a href="workspace.html?id=' + w.id + '">View and book</a>';

      const marker = L.marker([w.latitude, w.longitude]).addTo(map).bindPopup(popup);

      places.push({ workspace: w, marker: marker });
      points.push([w.latitude, w.longitude]);
    }

    // Zoom the map so all pins are visible
    if (points.length > 0) {
      map.fitBounds(points, { padding: [30, 30] });
    }
  });

locateButton.addEventListener('click', function () {
  mapMessage.textContent = 'Finding your location...';

  getUserLocation(function (myLat, myLng) {
    // Show the user's position as a purple circle
    if (myMarker) {
      map.removeLayer(myMarker);
    }
    myMarker = L.circleMarker([myLat, myLng], {
      radius: 9, color: '#5B3FD9', fillColor: '#5B3FD9', fillOpacity: 0.8
    }).addTo(map).bindPopup('You are here');

    // Find the nearest workspace
    let nearest = null;
    let nearestDistance = Infinity;

    for (let i = 0; i < places.length; i++) {
      const w = places[i].workspace;
      const d = distanceKm(myLat, myLng, w.latitude, w.longitude);
      if (d < nearestDistance) {
        nearestDistance = d;
        nearest = places[i];
      }
    }

    if (!nearest) {
      mapMessage.textContent = 'No workspaces found.';
      return;
    }

    map.fitBounds([[myLat, myLng], [nearest.workspace.latitude, nearest.workspace.longitude]], { padding: [60, 60] });
    nearest.marker.openPopup();

    mapMessage.textContent =
      'The nearest workspace is ' + pick(nearest.workspace, 'name') + ' (' + nearestDistance.toFixed(1) + ' km away).';
  }, function (errorText) {
    mapMessage.textContent = errorText;
  });
});
