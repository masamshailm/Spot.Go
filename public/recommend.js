// "Recommended for you": workspaces and events chosen from what the user liked (hearts),
// was interested in, follows, booked, and searched for. Each card shows WHY it was chosen.
// Guests (and new users) see the top-rated places and the most popular events instead.

function recommendationCard(w) {
  const price = w.min_price !== null ? 'From EGP ' + w.min_price + ' / hour' : 'No rooms yet';
  return `
    <a class="rec-card" href="workspace.html?id=${w.id}">
      <img src="${escapeHtml(w.image || 'images/sunrise.jpg')}" alt="${escapeHtml(pick(w, 'name'))}" loading="lazy">
      <span class="rec-body">
        <b>${escapeHtml(pick(w, 'name'))}</b>
        <span class="area">${escapeHtml(w.area)}${w.rating ? ' · Rating ' + w.rating : ''}</span>
        <span class="rec-reason">${escapeHtml(pick(w, 'reason'))}</span>
        <span class="price">${price}</span>
      </span>
    </a>`;
}

function recommendedEventCard(e) {
  const date = new Date(e.event_date + 'T00:00:00').toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  return `
    <a class="rec-card rec-event" href="events.html#event-${e.id}">
      <span class="rec-date"><b>${new Date(e.event_date + 'T00:00:00').getDate()}</b>
        <small>${new Date(e.event_date + 'T00:00:00').toLocaleDateString(dateLocale(), { month: 'short' })}</small></span>
      <span class="rec-body">
        <b>${escapeHtml(pick(e, 'title'))}</b>
        <span class="area">${escapeHtml(date)} · ${escapeHtml(pick(e, 'workspace'))}</span>
        <span class="rec-reason">${escapeHtml(pick(e, 'reason'))}</span>
        <span class="price">${e.price > 0 ? 'EGP ' + e.price : 'Free'}</span>
      </span>
    </a>`;
}

function loadRecommendations() {
  const wsBox = document.getElementById('rec-workspaces');
  const evBox = document.getElementById('rec-events');
  if (!wsBox && !evBox) return;

  fetch('/api/recommendations')
    .then(function (response) { return response.json(); })
    .then(function (data) {
      const title = document.getElementById('rec-title');
      if (title) title.textContent = data.personal ? 'Recommended for you' : 'Top picks';

      if (wsBox) {
        wsBox.innerHTML = data.workspaces.map(recommendationCard).join('');
        wsBox.closest('section').hidden = data.workspaces.length === 0;
      }
      if (evBox) {
        evBox.innerHTML = data.events.map(recommendedEventCard).join('');
        evBox.closest('section').hidden = data.events.length === 0;
      }
    });
}

// Remembers a search of a logged-in user (used for the recommendations)
function rememberSearch(text) {
  const query = String(text || '').trim();
  if (query.length < 2) return;
  fetch('/api/my/searches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: query })
  }).catch(function () { /* not important if it fails */ });
}

loadRecommendations();
