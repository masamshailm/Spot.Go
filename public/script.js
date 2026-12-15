const searchInput = document.getElementById('search-input');
const searchButton = document.getElementById('search-btn');
const typeFilter = document.getElementById('type-filter');
const priceFilter = document.getElementById('price-filter');
const cardsBox = document.getElementById('cards');
const noResults = document.getElementById('no-results');
const nearButton = document.getElementById('near-btn');
const nearMessage = document.getElementById('near-message');

let allWorkspaces = [];

// Turns "Private Room:40|Shared Space:25" into a list of { type, price }
function parseRooms(text) {
  const rooms = [];
  if (!text) return rooms;

  const parts = text.split('|');
  for (let i = 0; i < parts.length; i++) {
    const pieces = parts[i].split(':');
    rooms.push({ type: pieces[0], price: Number(pieces[1]) });
  }
  return rooms;
}

fetch('/api/workspaces')
  .then(function (response) {
    return response.json();
  })
  .then(function (workspaces) {
    allWorkspaces = workspaces;

    for (let i = 0; i < workspaces.length; i++) {
      const w = workspaces[i];
      w.rooms = parseRooms(w.rooms_info);

      // Cheapest room price per hour (a place with no rooms yet has no price)
      let priceText = 'No rooms yet';
      if (w.min_price !== null) {
        priceText = 'From EGP ' + w.min_price + ' / hour';
      }

      let ratingText = 'No ratings yet';
      if (w.rating) {
        ratingText = 'Rating ' + w.rating;
      }

      // data-index remembers which workspace this card belongs to,
      // so it still works after the cards are re-ordered by distance
      // "New" badge: approved by the admin in the last 14 days
      let newBadge = '';
      if (w.approved_at && Date.now() - new Date(w.approved_at.replace(' ', 'T') + 'Z').getTime() < 14 * 24 * 3600000) {
        newBadge = '<span class="new-badge">New &#10024;</span>';
      }

      cardsBox.innerHTML += `
        <article class="card" data-index="${i}">
          ${newBadge}
          <button class="fav-btn" data-fav="${w.id}" aria-label="Save to favorites">&#9825;</button>
          <img class="card-img" src="${escapeHtml(w.image)}" alt="${escapeHtml(pick(w, 'name'))}">
          <h3><a href="workspace.html?id=${w.id}">${escapeHtml(pick(w, 'name'))}</a></h3>
          <p class="area">${escapeHtml(w.area)}</p>
          <p class="distance"></p>
          <div class="card-bottom">
            <span>${ratingText}</span>
            <span class="price">${priceText}</span>
          </div>
        </article>
      `;
    }

    loadFavorites();
  });

// ---------- Favorites (the heart on each card) ----------
let favoriteIds = [];

// Fill the hearts of the workspaces the user saved before (only when logged in)
function loadFavorites() {
  fetch('/api/my/favorites')
    .then(function (response) {
      if (response.status !== 200) return [];
      return response.json();
    })
    .then(function (favorites) {
      favoriteIds = favorites.map(function (f) {
        return f.id;
      });
      showHearts();
    });
}

function showHearts() {
  const hearts = document.querySelectorAll('.fav-btn');
  for (let i = 0; i < hearts.length; i++) {
    const saved = favoriteIds.includes(Number(hearts[i].dataset.fav));
    hearts[i].classList.toggle('saved', saved);
    hearts[i].innerHTML = saved ? '&#9829;' : '&#9825;';   // full heart or empty heart
  }
}

cardsBox.addEventListener('click', function (event) {
  const heart = event.target.closest('.fav-btn');
  if (!heart) return;

  const id = Number(heart.dataset.fav);
  const save = !favoriteIds.includes(id);

  fetch('/api/favorites/' + id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ favorite: save })
  }).then(function (response) {
    if (response.status === 401) {
      window.location.href = 'login.html?next=' + encodeURIComponent('/index.html');
      return;
    }
    if (save) {
      favoriteIds.push(id);
    } else {
      favoriteIds = favoriteIds.filter(function (x) {
        return x !== id;
      });
    }
    showHearts();
    // A new heart changes what we recommend
    if (typeof loadRecommendations === 'function') loadRecommendations();
  });
});

// ---------- Near me (GPS) ----------
// One click: the workspace cards are sorted nearest first, each card shows its distance,
// and the page scrolls down to them.
const nearAreas = document.getElementById('near-areas');

function showNearest(myLat, myLng, fromArea) {
  // 1) The distance to every workspace that has a location
  for (let i = 0; i < allWorkspaces.length; i++) {
    const w = allWorkspaces[i];
    w.distance = null;
    if (w.latitude !== null && w.longitude !== null) {
      w.distance = distanceKm(myLat, myLng, w.latitude, w.longitude);
    }
  }

  // 2) The full list: clear the search, sort nearest first, and show each distance
  searchInput.value = '';
  typeFilter.value = '';
  priceFilter.value = '';
  searchWorkspaces();
  const cards = Array.from(document.querySelectorAll('.card'));
  cards.sort(function (a, b) {
    const da = allWorkspaces[Number(a.dataset.index)].distance;
    const db = allWorkspaces[Number(b.dataset.index)].distance;
    if (da === null) return 1;
    if (db === null) return -1;
    return da - db;
  });
  for (let i = 0; i < cards.length; i++) {
    const w = allWorkspaces[Number(cards[i].dataset.index)];
    const distanceBox = cards[i].querySelector('.distance');
    distanceBox.textContent = w.distance !== null ? w.distance.toFixed(1) + ' km away' : '';
    distanceBox.classList.toggle('nearest', i === 0 && w.distance !== null);   // the closest one is green
    cardsBox.appendChild(cards[i]);
  }

  // 3) The title says the list is sorted by distance, and the page scrolls to the cards
  document.getElementById('cards-title').textContent = translateText('Nearest to you');
  nearAreas.hidden = true;
  nearMessage.textContent = fromArea
    ? 'Showing the places nearest to ' + fromArea + '.'
    : 'Showing the places nearest to you.';
  scrollToResults();
}

nearButton.addEventListener('click', function () {
  nearButton.disabled = true;
  nearButton.classList.add('loading');
  nearMessage.textContent = 'Finding your location...';

  getUserLocation(function (myLat, myLng) {
    nearButton.disabled = false;
    nearButton.classList.remove('loading');
    showNearest(myLat, myLng, null);
  }, function (errorText) {
    // No location (not allowed, or the phone opened the site without https):
    // the user picks their area, and its center is used as the location
    nearButton.disabled = false;
    nearButton.classList.remove('loading');
    nearMessage.textContent = errorText;
    showAreaChoice();
  });
});

function showAreaChoice() {
  const areas = {};
  for (let i = 0; i < allWorkspaces.length; i++) {
    const w = allWorkspaces[i];
    if (w.latitude === null) continue;
    if (!areas[w.area]) areas[w.area] = { lat: 0, lng: 0, n: 0 };
    areas[w.area].lat += w.latitude;
    areas[w.area].lng += w.longitude;
    areas[w.area].n++;
  }
  document.getElementById('area-chips').innerHTML = Object.keys(areas).sort().map(function (name) {
    const a = areas[name];
    return '<button type="button" class="area-chip" data-lat="' + (a.lat / a.n) + '" data-lng="' + (a.lng / a.n) + '" data-area="' +
      escapeHtml(name) + '">' + escapeHtml(name) + '</button>';
  }).join('');
  nearAreas.hidden = false;
  nearAreas.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

document.getElementById('area-chips').addEventListener('click', function (event) {
  const chip = event.target.closest('.area-chip');
  if (!chip) return;
  showNearest(Number(chip.dataset.lat), Number(chip.dataset.lng), translateText(chip.dataset.area));
});

// Does this workspace have at least ONE room that matches the type AND the price?
function hasMatchingRoom(w, type, maxPrice) {
  if (type === '' && maxPrice === '') return true;

  for (let i = 0; i < w.rooms.length; i++) {
    const room = w.rooms[i];
    const typeOk = type === '' || room.type === type;
    const priceOk = maxPrice === '' || room.price <= Number(maxPrice);

    if (typeOk && priceOk) return true;
  }
  return false;
}

// Edit distance (Levenshtein + swapped letters): how many single-letter changes
// (add, remove, or replace a letter, or swap two letters next to each other) turn word a into word b.
// Example: "madi" -> "maadi" = 1 (one letter added); "هيلوبليس" -> "هليوبوليس" = 2 (يل swapped + و added)
function editDistance(a, b) {
  const table = [];
  for (let i = 0; i <= a.length; i++) {
    table.push([i]);
  }
  for (let j = 1; j <= b.length; j++) {
    table[0][j] = j;
  }

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      let cost = 1;
      if (a[i - 1] === b[j - 1]) cost = 0;

      table[i][j] = Math.min(
        table[i - 1][j] + 1,        // remove a letter
        table[i][j - 1] + 1,        // add a letter
        table[i - 1][j - 1] + cost  // replace a letter (or keep it if the same)
      );

      // Two letters next to each other typed in the wrong order count as ONE mistake
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
      }
    }
  }
  return table[a.length][b.length];
}

// How many typing mistakes we forgive: longer words are allowed more
function allowedMistakes(word) {
  if (word.length >= 7) return 2;
  if (word.length >= 4) return 1;
  return 0;
}

// Does the user's word match one of the card's words
// (fully, as part of it, or with a small typing mistake)?
function wordMatches(userWord, cardWords) {
  for (let i = 0; i < cardWords.length; i++) {
    const cardWord = cardWords[i];
    if (cardWord.includes(userWord)) return true;
    if (editDistance(userWord, cardWord) <= allowedMistakes(userWord)) return true;
  }
  return false;
}

// Splits text into lowercase words (English or Arabic letters and numbers):
// "Co-working Desk" -> ["co", "working", "desk"]
function toWords(text) {
  return text.toLowerCase().split(/[^a-z0-9؀-ۿ]+/);
}

// ---------- Arabic search ----------
// Arabic phrases (2 words or more) and their English meaning.
// Written in the "normalized" form: no أ/إ/آ (only ا), ة written as ه, ى written as ي
const arabicPhrases = [
  ['وسط البلد', 'downtown'],
  ['مدينه نصر', 'nasr city'],
  ['مصر الجديده', 'heliopolis'],
  ['القاهره الجديده', 'new cairo'],
  ['جاردن سيتي', 'garden city'],
  ['6 اكتوبر', 'october']
];

// Single Arabic words (written WITHOUT "ال") and their English meaning
const arabicWords = {
  // Areas
  'معادي': 'maadi',
  'زمالك': 'zamalek',
  'دقي': 'dokki',
  'مهندسين': 'mohandessin',
  'هليوبوليس': 'heliopolis',
  'تجمع': 'new cairo',
  'اكتوبر': 'october',
  'جاردن': 'garden',
  'نصر': 'nasr',
  'مدينه': 'city',
  // Room types and common words
  'خاصه': 'private',
  'خاص': 'private',
  'غرفه': 'room',
  'اوضه': 'room',
  'اجتماعات': 'meeting',
  'اجتماع': 'meeting',
  'ميتنج': 'meeting',
  'هادي': 'quiet',
  'هادئ': 'quiet',
  'هدوء': 'quiet',
  'مكتب': 'desk',
  'ديسك': 'desk',
  'مشترك': 'shared',
  'مشتركه': 'shared',
  'ورشه': 'workshop',
  'تدريب': 'workshop',
  'كورسات': 'workshop',
  'كوورك': 'working',
  'كووركينج': 'working'
};

// Makes different ways of writing the same Arabic word look the same
function normalizeArabic(text) {
  return text
    .replace(/[ً-ْـ]/g, '')  // remove tashkeel (ـَ ـُ ـِ) and the stretch letter ـ
    .replace(/[أإآ]/g, 'ا')                 // أ إ آ -> ا
    .replace(/ة/g, 'ه')                     // ة -> ه
    .replace(/ى/g, 'ي');                    // ى -> ي
}

// Replaces the Arabic words we know with their English meaning
function translateArabic(text) {
  let result = normalizeArabic(text);

  // 1) Phrases first, e.g. "وسط البلد" -> "downtown"
  for (let i = 0; i < arabicPhrases.length; i++) {
    result = result.split(arabicPhrases[i][0]).join(' ' + arabicPhrases[i][1] + ' ');
  }

  // 2) Then single words, forgiving small typing mistakes
  const parts = result.split(/\s+/);
  for (let i = 0; i < parts.length; i++) {
    let word = parts[i];
    if (!/[؀-ۿ]/.test(word)) continue;   // not an Arabic word

    if (word.startsWith('ال') && word.length > 3) {
      word = word.slice(2);                         // "المعادي" -> "معادي"
    }

    let bestKey = null;
    let bestDistance = 100;
    for (const key in arabicWords) {
      const d = editDistance(word, key);
      if (d <= allowedMistakes(word) && d < bestDistance) {
        bestKey = key;
        bestDistance = d;
      }
    }

    if (bestKey !== null) {
      parts[i] = arabicWords[bestKey];
    }
  }

  return parts.join(' ');
}

function searchWorkspaces() {
  // The user's words (Arabic is translated first), ignoring very short ones like "in", "a", "at"
  const allWords = toWords(translateArabic(searchInput.value));
  const words = [];
  for (let i = 0; i < allWords.length; i++) {
    if (allWords[i].length >= 3) words.push(allWords[i]);
  }

  const type = typeFilter.value;
  const maxPrice = priceFilter.value;
  const cards = document.querySelectorAll('.card');

  // 1) Give every card a score = how many of the user's words it matches
  const scores = [];
  let bestScore = 0;

  for (let i = 0; i < cards.length; i++) {
    const w = allWorkspaces[Number(cards[i].dataset.index)];

    // Search in the workspace's name (English and Arabic), area, AND the names of its rooms
    // (we use the data, not the card text, so it also works when the page is in Arabic)
    let searchText = w.name + ' ' + normalizeArabic(w.name_ar || '') + ' ' + w.area;
    for (let j = 0; j < w.rooms.length; j++) {
      searchText += ' ' + w.rooms[j].type;
    }
    const cardWords = toWords(searchText);

    let score = 0;
    for (let k = 0; k < words.length; k++) {
      if (wordMatches(words[k], cardWords)) score = score + 1;
    }

    // A card that fails the dropdown filters can never be shown
    if (!hasMatchingRoom(w, type, maxPrice)) score = -1;

    scores.push(score);
    if (score > bestScore) bestScore = score;
  }

  // 2) Show only the cards with the best score
  let visibleCount = 0;

  for (let i = 0; i < cards.length; i++) {
    let show;
    if (words.length === 0) {
      show = scores[i] >= 0;   // empty search: show everything that passes the filters
    } else {
      show = bestScore > 0 && scores[i] === bestScore;
    }

    if (show) {
      cards[i].style.display = 'block';
      visibleCount = visibleCount + 1;
    } else {
      cards[i].style.display = 'none';
    }
  }

  if (visibleCount === 0) {
    noResults.style.display = 'block';
  } else {
    noResults.style.display = 'none';
  }
}

// Search, then scroll down to the results (so the user does not have to scroll to see them)
function searchAndShow() {
  searchWorkspaces();
  rememberSearch(searchInput.value);   // for "Recommended for you" (recommend.js)

  const hasQuery = searchInput.value.trim() !== '' || typeFilter.value !== '' || priceFilter.value !== '';
  document.getElementById('cards-title').textContent = translateText(hasQuery ? 'Search results' : 'Popular Workspaces');

  scrollToResults();
}

// Scrolls down to the results with our own small animation (the browser's built-in smooth scroll
// is sometimes cancelled when the cards change at the same moment). Users who turned off
// animations jump there at once.
function scrollToResults() {
  const target = document.querySelector('.popular').getBoundingClientRect().top + window.scrollY - 16;
  const start = window.scrollY;
  const distance = target - start;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(distance) < 2) {
    window.scrollTo(0, target);
    return;
  }
  const duration = 500;
  const t0 = performance.now();
  function step(now) {
    const t = Math.min(1, (now - t0) / duration);
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // slow, fast, slow
    window.scrollTo(0, start + distance * eased);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);

  // Safety: if the animation could not run (for example the tab is in the background), jump there
  setTimeout(function () {
    if (Math.abs(window.scrollY - target) > 4) window.scrollTo(0, target);
  }, duration + 250);
}

searchButton.addEventListener('click', searchAndShow);
typeFilter.addEventListener('change', searchWorkspaces);
priceFilter.addEventListener('change', searchWorkspaces);

searchInput.addEventListener('keydown', function (event) {
  if (event.key === 'Enter') {
    searchAndShow();
  }
});
