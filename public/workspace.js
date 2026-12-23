const params = new URLSearchParams(window.location.search);
const workspaceId = params.get('id');

const roomsBox = document.getElementById('rooms');
const slotsTitle = document.getElementById('slots-title');
const calendarBox = document.getElementById('month-cal');
const slotsBox = document.getElementById('slots');
const selectedText = document.getElementById('selected-slot');
const bookButton = document.getElementById('book-btn');
const slotsDate = document.getElementById('slots-date');
const cancelNoteBox = document.getElementById('cancel-note-box');
const addonsBox = document.getElementById('addons');
const favButton = document.getElementById('fav-btn');

let selectedSlots = [];
let currentRoomId = null;
let currentRoomName = '';
let currentPrice = 0;
let currentDate = '';
let availableDates = [];   // the days this room is open, like "2026-11-09"
let calendarMonth = null;  // the first day of the month shown in the calendar
let addons = [];
let currentUser = null;
let isFavorite = false;

function prettyDate(text) {
  const date = new Date(text + 'T00:00:00');
  return date.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
}

// "2026-11-09" from a Date (using the local date, not UTC)
function toDateText(date) {
  return date.getFullYear() + '-' +
    String(date.getMonth() + 1).padStart(2, '0') + '-' +
    String(date.getDate()).padStart(2, '0');
}

// ---------- Workspace details ----------
fetch('/api/workspaces/' + workspaceId)
  .then(function (response) {
    return response.json();
  })
  .then(function (w) {
    if (w.error) {
      document.getElementById('ws-name').textContent = 'Workspace not found';
      return;
    }

    document.title = pick(w, 'name') + ' - SpotGo';
    document.getElementById('ws-name').textContent = pick(w, 'name');

    let ratingText = 'No ratings yet';
    if (w.rating) {
      ratingText = 'Rating ' + w.rating;
    }
    document.getElementById('ws-area').textContent = w.area + ' · ' + ratingText;

    // Visitor counter
    document.getElementById('ws-views').textContent = 'Viewed by ' + w.views + ' visitors';

    document.getElementById('ws-img').src = w.image;
    document.getElementById('ws-img').alt = pick(w, 'name');

    document.getElementById('ws-description').textContent = pick(w, 'description') || '';
    document.getElementById('ws-address').textContent = pick(w, 'address') || 'Not available';
    document.getElementById('ws-phone').textContent = w.phone || 'Not available';

    // Refund policy, e.g. "Full refund up to 6 hours before · 50% refund up to 3 hours before · ..."
    const policy = refundPolicyText(w.cancel_hours_before);
    document.getElementById('ws-cancel').textContent = policy;
    cancelNoteBox.textContent = policy;

    document.getElementById('ws-compare').href = 'compare.html?ids=' + w.id;

    const directions = document.getElementById('ws-directions');
    if (w.latitude && w.longitude) {
      directions.href =
        'https://www.google.com/maps/search/?api=1&query=' + w.latitude + ',' + w.longitude;
    } else {
      directions.style.display = 'none';
    }

    workspaceData = w;
    galleryPhotos.unshift({ src: w.image, caption: pick(w, 'name') });
    for (let i = 0; i < (w.photos || []).length; i++) {
      galleryPhotos.splice(1 + i, 0, { src: w.photos[i].path, caption: pick(w, 'name') });
    }
    showGallery();
    showSocialLinks(w);
    acceptedMethods = String(w.payment_methods || 'cash').split(',');
    // Where to send the money for each online method (shown under the chosen method)
    payAccounts = { instapay: w.instapay_address, vodafone_cash: w.vodafone_number, bank_transfer: w.bank_account };
    showPaymentMethods();
  });

// ---------- Photo gallery ----------
// The main photo, the extra photos the owner added, then one photo for every room.
let workspaceData = null;
const galleryPhotos = [];   // [{ src, caption }]
let galleryIndex = 0;

function showGallery() {
  // The same picture can be used twice (e.g. a room photo equal to the main photo): show it once
  const seen = {};
  const photos = galleryPhotos.filter(function (p) {
    if (!p.src || seen[p.src]) return false;
    seen[p.src] = true;
    return true;
  });
  if (photos.length === 0) return;
  if (galleryIndex >= photos.length) galleryIndex = 0;

  const current = photos[galleryIndex];
  const img = document.getElementById('ws-img');
  img.src = current.src;
  img.alt = current.caption;
  document.getElementById('gallery-caption').textContent = current.caption;
  document.getElementById('gallery-count').textContent = (galleryIndex + 1) + ' / ' + photos.length;
  document.querySelectorAll('.gallery-nav').forEach(function (b) { b.hidden = photos.length < 2; });

  document.getElementById('gallery-thumbs').innerHTML = photos.length < 2 ? '' : photos.map(function (p, i) {
    return '<button type="button" class="gallery-thumb' + (i === galleryIndex ? ' active' : '') + '" data-photo="' + i + '" ' +
      'aria-label="' + escapeHtml(p.caption) + '"><img src="' + escapeHtml(p.src) + '" alt="" loading="lazy"></button>';
  }).join('');
  galleryCount = photos.length;
}
let galleryCount = 0;

document.getElementById('gallery').addEventListener('click', function (event) {
  const move = event.target.closest('.gallery-nav');
  const thumb = event.target.closest('.gallery-thumb');
  if (move) galleryIndex = (galleryIndex + Number(move.dataset.move) + galleryCount) % galleryCount;
  if (thumb) galleryIndex = Number(thumb.dataset.photo);
  if (move || thumb) {
    const img = document.getElementById('ws-img');
    img.classList.remove('photo-in');
    void img.offsetWidth;          // restart the fade animation
    img.classList.add('photo-in');
    showGallery();
  }
});

// Arrow keys also move the gallery (when it has the keyboard focus)
document.getElementById('gallery').addEventListener('keydown', function (event) {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    const forward = (event.key === 'ArrowRight') !== (document.documentElement.dir === 'rtl');
    galleryIndex = (galleryIndex + (forward ? 1 : -1) + galleryCount) % galleryCount;
    showGallery();
  }
});

// ---------- Social media (Instagram, Facebook, TikTok, WhatsApp, website) ----------

function showSocialLinks(w) {
  const links = [];
  // Only https:// links are shown (the server also checks this when the manager saves them)
  const safe = function (url) { return /^https:\/\//i.test(url || ''); };
  if (safe(w.instagram)) links.push(['instagram', w.instagram, 'Instagram']);
  if (safe(w.facebook)) links.push(['facebook', w.facebook, 'Facebook']);
  if (safe(w.tiktok)) links.push(['tiktok', w.tiktok, 'TikTok']);
  if (w.whatsapp) {
    // wa.me needs the international number: 01xxxxxxxxx in Egypt becomes 201xxxxxxxxx
    const number = String(w.whatsapp).replace(/\D/g, '').replace(/^0/, '20');
    links.push(['whatsapp', 'https://wa.me/' + number, 'WhatsApp']);
  }
  if (safe(w.website)) links.push(['website', w.website, 'Website']);

  const box = document.getElementById('ws-social');
  if (links.length === 0) {
    box.style.display = 'none';
    return;
  }
  box.innerHTML = links.map(function (l) {
    return '<a class="social-link social-' + l[0] + '" href="' + escapeHtml(l[1]) + '" target="_blank" rel="noopener noreferrer" ' +
      'aria-label="' + l[2] + '" title="' + l[2] + '">' + SOCIAL_ICONS[l[0]] + '<span>' + l[2] + '</span></a>';
  }).join('');
}

// ---------- Listen (read the workspace aloud, for blind or low-vision users) ----------
// The text is taken from the page itself, so it is already in the language the user chose.
document.getElementById('listen-btn').addEventListener('click', function () {
  if (isSpeaking()) {
    stopSpeaking();
    return;
  }
  const parts = [
    document.getElementById('ws-name').textContent,
    document.getElementById('ws-area').textContent,
    document.getElementById('ws-description').textContent,
    translateText('Address:') + ' ' + document.getElementById('ws-address').textContent,
    translateText('Phone:') + ' ' + document.getElementById('ws-phone').textContent,
    translateText('Refund policy:') + ' ' + document.getElementById('ws-cancel').textContent,
    translateText('Rooms')
  ];
  const rooms = roomsBox.querySelectorAll('.room');
  for (let i = 0; i < rooms.length; i++) {
    parts.push(rooms[i].innerText.replace(/\s+/g, ' '));
  }
  speakText(parts.join('. '), document.getElementById('listen-btn'));
});

// ---------- Payment methods ----------
let acceptedMethods = [];
let selectedMethod = null;
let payAccounts = {};

// Under the chosen method: the account to send the money to, so the customer knows it BEFORE booking.
// Cash or card at the workspace: nothing to show.
const PAY_ACCOUNT_LABELS = {
  instapay: 'InstaPay address',
  vodafone_cash: 'Vodafone Cash number',
  bank_transfer: 'Bank account'
};

function showPayAccount() {
  let box = document.getElementById('pay-account');
  if (!box) {
    box = document.createElement('div');
    box.id = 'pay-account';
    document.getElementById('pay-methods').after(box);
  }
  const account = payAccounts[selectedMethod];
  if (!account) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = '<div class="pay-detail"><span>' + PAY_ACCOUNT_LABELS[selectedMethod] + '</span><b dir="ltr">' +
    escapeHtml(account) + '</b></div>';
}

function showPaymentMethods() {
  const mustPrepay = currentUser && currentUser.must_prepay === 1;
  const box = document.getElementById('pay-methods');
  document.getElementById('prepay-note').hidden = !mustPrepay;

  let html = '';
  for (let i = 0; i < acceptedMethods.length; i++) {
    const m = acceptedMethods[i];
    const info = PAYMENT_LABELS[m];
    if (!info) continue;
    const disabled = mustPrepay && !info.online;
    html += '<label class="pay-option' + (disabled ? ' disabled' : '') + '">' +
      '<input type="radio" name="pay" value="' + m + '"' + (disabled ? ' disabled' : '') + '>' +
      '<span class="pay-icon" aria-hidden="true">' + info.icon + '</span>' +
      '<span><b>' + info.label + '</b><small>' + (info.online ? 'Pay now and upload the receipt' : 'Pay when you arrive') + '</small></span>' +
      '</label>';
  }
  box.innerHTML = html;

  // Choose the first method that can be used
  const first = box.querySelector('input:not([disabled])');
  if (first) {
    first.checked = true;
    selectedMethod = first.value;
  }
  showPayAccount();
}

document.getElementById('pay-methods').addEventListener('change', function (event) {
  if (event.target.name === 'pay') {
    selectedMethod = event.target.value;
    showPayAccount();
  }
});

// ---------- Rooms ----------
fetch('/api/workspaces/' + workspaceId + '/rooms')
  .then(function (response) {
    return response.json();
  })
  .then(function (rooms) {
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];

      // Every room shows its own photo (rooms without a photo show the workspace photo)
      const photo = r.image || (workspaceData && workspaceData.image) || 'images/sunrise.jpg';
      roomsBox.innerHTML += `
        <div class="room room-with-photo" tabindex="0">
          <img class="room-photo" src="${escapeHtml(photo)}" alt="${escapeHtml(r.type)}" loading="lazy">
          <div class="room-text">
            <b>${escapeHtml(r.type)}</b><br>
            <span class="area">Capacity: ${r.capacity} people</span>
          </div>
          <span class="room-price">EGP ${r.price_per_hour} / hour</span>
        </div>
      `;
    }

    // Every room's photo is also added to the gallery, with the room type as its caption
    for (let i = 0; i < rooms.length; i++) {
      if (rooms[i].image) galleryPhotos.push({ src: rooms[i].image, caption: translateText(rooms[i].type) });
    }
    if (galleryPhotos.length > 0) showGallery();

    const roomElements = roomsBox.querySelectorAll('.room');

    for (let i = 0; i < roomElements.length; i++) {
      roomElements[i].addEventListener('click', function () {
        for (let j = 0; j < roomElements.length; j++) {
          roomElements[j].classList.remove('active');
        }
        roomElements[i].classList.add('active');
        chooseRoom(rooms[i].id, rooms[i].type, rooms[i].price_per_hour);
      });
    }

    if (rooms.length > 0) {
      roomElements[0].classList.add('active');
      chooseRoom(rooms[0].id, rooms[0].type, rooms[0].price_per_hour);
    }
  });

function chooseRoom(roomId, roomName, price) {
  currentRoomId = roomId;
  currentRoomName = roomName;
  currentPrice = price;
  selectedSlots = [];
  updateSelection();
  slotsTitle.textContent = 'Available time slots (' + roomName + ')';

  fetch('/api/rooms/' + roomId + '/dates')
    .then(function (response) {
      return response.json();
    })
    .then(function (dates) {
      availableDates = dates;   // [{ date: "2026-11-14", free: 6 }, ...]

      // The first day that still has free time slots (late at night, today may have none)
      const firstFree = dates.find(function (d) {
        return d.free > 0;
      });

      if (!firstFree) {
        calendarBox.innerHTML = '<p class="area">No available days.</p>';
        slotsBox.innerHTML = '';
        return;
      }

      // Show the month of that day, and choose it
      const first = new Date(firstFree.date + 'T00:00:00');
      calendarMonth = new Date(first.getFullYear(), first.getMonth(), 1);
      currentDate = firstFree.date;
      renderCalendar();
      showSlots(firstFree.date);
    });
}

// ---------- Monthly calendar ----------
// Draws one month. Every open day shows how many time slots are free:
//   free > 0  -> can be clicked
//   free = 0  -> "Full" (cannot be clicked)
//   not open  -> grey (in the past, or not open for booking yet)
// The week starts on Saturday, like in Egypt.
function renderCalendar() {
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const today = toDateText(new Date());

  // Can we go to the previous / next month? Only if there are open days there.
  const firstOpen = availableDates[0].date.slice(0, 7);                         // "2026-11"
  const lastOpen = availableDates[availableDates.length - 1].date.slice(0, 7);
  const shownMonth = toDateText(calendarMonth).slice(0, 7);
  const canGoBack = shownMonth > firstOpen;
  const canGoForward = shownMonth < lastOpen;

  const monthName = calendarMonth.toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });

  let html = `
    <div class="cal-top">
      <button class="cal-nav" data-move="-1" ${canGoBack ? '' : 'disabled'} aria-label="Previous month">&lsaquo;</button>
      <b>${monthName}</b>
      <button class="cal-nav" data-move="1" ${canGoForward ? '' : 'disabled'} aria-label="Next month">&rsaquo;</button>
    </div>
    <div class="cal-grid">
  `;

  // Names of the week days, starting on Saturday. 2022-12-31 was a Saturday.
  for (let d = 0; d < 7; d++) {
    const dayName = new Date(2022, 11, 31 + d).toLocaleDateString(dateLocale(), { weekday: 'short' });
    html += '<span class="cal-day-name">' + dayName + '</span>';
  }

  // Empty boxes before the 1st day (so the 1st is under the right week day).
  // getDay(): Sunday = 0 ... Saturday = 6. Our week starts on Saturday, so we shift by one.
  const firstWeekDay = (new Date(year, month, 1).getDay() + 1) % 7;
  for (let i = 0; i < firstWeekDay; i++) {
    html += '<span></span>';
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let day = 1; day <= daysInMonth; day++) {
    const text = toDateText(new Date(year, month, day));
    const info = availableDates.find(function (d) {
      return d.date === text;
    });

    let classes = 'cal-day';
    if (text === currentDate) classes += ' active';
    if (text === today) classes += ' today';

    if (info && info.free > 0) {
      html += '<button class="' + classes + '" data-date="' + text + '">' + day +
        '<small>' + info.free + ' free</small></button>';
    } else if (info) {
      html += '<button class="' + classes + ' full" disabled>' + day + '<small>Full</small></button>';
    } else {
      html += '<button class="' + classes + '" disabled>' + day + '</button>';
    }
  }

  html += '</div>';

  html += `
    <div class="cal-legend">
      <span><i class="dot free"></i>Available</span>
      <span><i class="dot full"></i>Full</span>
      <span><i class="dot picked"></i>Selected</span>
    </div>
  `;

  calendarBox.innerHTML = html;
}

calendarBox.addEventListener('click', function (event) {
  const move = event.target.closest('button[data-move]');
  if (move && !move.disabled) {
    calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + Number(move.dataset.move), 1);
    renderCalendar();
    return;
  }

  const day = event.target.closest('button[data-date]');
  if (day) {
    currentDate = day.dataset.date;
    renderCalendar();
    showSlots(currentDate);
  }
});

// ---------- Time slots and total ----------
function addonsTotal() {
  let total = 0;
  const checked = addonsBox.querySelectorAll('input:checked');
  for (let i = 0; i < checked.length; i++) {
    total += Number(checked[i].dataset.price);
  }
  return total;
}

function updateSelection() {
  const chosen = slotsBox.querySelectorAll('.slot.selected');
  selectedSlots = [];

  for (let i = 0; i < chosen.length; i++) {
    selectedSlots.push({
      id: Number(chosen[i].dataset.id),
      label: chosen[i].textContent
    });
  }

  if (selectedSlots.length === 0) {
    selectedText.textContent = 'No time selected.';
    return;
  }

  const labels = [];
  for (let i = 0; i < selectedSlots.length; i++) {
    labels.push(selectedSlots[i].label);
  }

  // Total = hours x price per hour + the chosen add-ons
  const total = selectedSlots.length * currentPrice + addonsTotal();
  selectedText.textContent =
    'Selected (' + prettyDate(currentDate) + '): ' + labels.join(', ') + ' | Total: EGP ' + total;
}

function showSlots(date) {
  currentDate = date;
  slotsDate.textContent = prettyDate(date);
  selectedSlots = [];
  selectedText.textContent = 'No time selected.';

  fetch('/api/rooms/' + currentRoomId + '/slots?date=' + date)
    .then(function (response) {
      return response.json();
    })
    .then(function (slots) {
      slotsBox.innerHTML = '';

      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];

        if (s.is_booked === 1) {
          slotsBox.innerHTML += `<button class="slot busy" disabled>${s.time_label} (Busy)</button>`;
        } else if (s.is_past === 1) {
          slotsBox.innerHTML += `<button class="slot busy" disabled>${s.time_label} (Passed)</button>`;
        } else {
          slotsBox.innerHTML += `<button class="slot" data-id="${s.id}">${s.time_label}</button>`;
        }
      }

      const freeSlots = slotsBox.querySelectorAll('.slot:not(.busy)');

      for (let i = 0; i < freeSlots.length; i++) {
        freeSlots[i].addEventListener('click', function () {
          freeSlots[i].classList.toggle('selected');
          updateSelection();
        });
      }
    });
}

// ---------- Add-ons ----------
fetch('/api/workspaces/' + workspaceId + '/addons')
  .then(function (response) {
    return response.json();
  })
  .then(function (list) {
    addons = list;
    if (!Array.isArray(list) || list.length === 0) return;

    let html = '';
    for (let i = 0; i < list.length; i++) {
      html += '<label class="addon"><input type="checkbox" data-id="' + list[i].id + '" data-price="' + list[i].price + '"> ' +
        escapeHtml(pick(list[i], 'name')) + ' <b>EGP ' + list[i].price + '</b></label>';
    }
    addonsBox.innerHTML = html;
    document.getElementById('addons-box').style.display = 'block';
  });

addonsBox.addEventListener('change', updateSelection);

bookButton.addEventListener('click', function () {
  if (selectedSlots.length === 0) {
    alert('Please choose at least one time slot first.');
    return;
  }

  const slotIds = [];
  for (let i = 0; i < selectedSlots.length; i++) {
    slotIds.push(selectedSlots[i].id);
  }

  const addonIds = [];
  const checked = addonsBox.querySelectorAll('input:checked');
  for (let i = 0; i < checked.length; i++) {
    addonIds.push(Number(checked[i].dataset.id));
  }

  sendBooking({ roomId: currentRoomId, slotIds: slotIds, addonIds: addonIds, paymentMethod: selectedMethod });
});

// Sends the booking to the server.
// Not logged in? We SAVE the choices first, then go to the login page.
// After login the user comes back here and the saved booking is sent by itself,
// so they do not have to pick the day and time again.
function sendBooking(booking) {
  fetch('/api/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(booking)
  })
    .then(function (response) {
      if (response.status === 401) {
        booking.workspaceId = workspaceId;
        sessionStorage.setItem('spotgo-pending-booking', JSON.stringify(booking));
        const here = window.location.pathname + window.location.search;
        window.location.href = 'login.html?next=' + encodeURIComponent(here);
        return null;
      }
      return response.json();
    })
    .then(function (data) {
      if (!data) {
        return;
      }

      if (data.error) {
        alert(data.error);
        return;
      }

      window.location.href = 'payment.html?booking=' + data.bookingId;
    });
}

// Back from the login page: is there a saved booking for this workspace?
(function () {
  const saved = sessionStorage.getItem('spotgo-pending-booking');
  if (!saved || !getAuthToken()) {
    return;
  }
  sessionStorage.removeItem('spotgo-pending-booking');

  const booking = JSON.parse(saved);
  if (String(booking.workspaceId) !== String(workspaceId)) {
    return;
  }
  delete booking.workspaceId;
  sendBooking(booking);
})();

// ---------- Favorite button ----------
function showFavorite() {
  favButton.innerHTML = isFavorite ? '&#9829; Saved' : '&#9825; Save';
  favButton.classList.toggle('saved', isFavorite);
}

favButton.addEventListener('click', function () {
  fetch('/api/favorites/' + workspaceId, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ favorite: !isFavorite })
  }).then(function (response) {
    if (response.status === 401) {
      const here = window.location.pathname + window.location.search;
      window.location.href = 'login.html?next=' + encodeURIComponent(here);
      return;
    }
    isFavorite = !isFavorite;
    showFavorite();
  });
});

// ---------- Events in this workspace ----------
function eventTime(e) {
  return prettyDate(e.event_date) + ' · ' + e.start_hour + ':00 - ' + (e.start_hour + e.duration_hours) + ':00';
}

function loadEvents() {
  fetch('/api/workspaces/' + workspaceId + '/events')
    .then(function (response) {
      return response.json();
    })
    .then(function (events) {
      if (!Array.isArray(events) || events.length === 0) return;

      let html = '';
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        const price = e.price > 0 ? 'EGP ' + e.price : 'Free';
        html += `
          <div class="info">
            <b>${escapeHtml(pick(e, 'title'))}</b> · ${price}<br>
            <span class="area">${eventTime(e)}</span><br>
            <a href="events.html">See all events and register</a>
          </div>
        `;
      }
      document.getElementById('ws-events').innerHTML = html;
      document.getElementById('events-section').style.display = 'block';
    });
}

loadEvents();

// ---------- Reviews ----------
// The star summary: the average, and how many people gave 5, 4, 3, 2, and 1 stars.
// Example: one person gave 4 and one gave 2 -> average 3.0. A new review changes it at once.
function showRatingSummary(reviews) {
  const box = document.getElementById('rating-summary');
  if (reviews.length === 0) {
    box.innerHTML = '';
    return;
  }

  const counts = [0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (let i = 0; i < reviews.length; i++) {
    counts[reviews[i].rating]++;
    sum += reviews[i].rating;
  }
  const average = Math.round(sum / reviews.length * 10) / 10;

  let stars = '';
  for (let s = 1; s <= 5; s++) {
    // full, half, or empty star
    const fill = average >= s ? 'full' : (average >= s - 0.5 ? 'half' : 'empty');
    stars += '<span class="star ' + fill + '" aria-hidden="true">&#9733;</span>';
  }

  let bars = '';
  for (let s = 5; s >= 1; s--) {
    const percent = Math.round(counts[s] / reviews.length * 100);
    bars += `
      <div class="rating-bar">
        <span>${s} &#9733;</span>
        <span class="rating-track"><span class="rating-fill" style="--w:${percent}%"></span></span>
        <span class="area">${counts[s]}</span>
      </div>`;
  }

  box.innerHTML = `
    <div class="rating-big">
      <b>${average.toFixed(1)}</b>
      <span class="stars" role="img" aria-label="${average} / 5">${stars}</span>
      <span class="area">${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}</span>
    </div>
    <div class="rating-bars">${bars}</div>`;

  // The rating under the name follows the reviews too
  if (workspaceData) {
    document.getElementById('ws-area').textContent = workspaceData.area + ' · ' + 'Rating ' + average.toFixed(1);
  }
}

function loadReviews() {
  fetch('/api/workspaces/' + workspaceId + '/reviews')
    .then(function (response) {
      return response.json();
    })
    .then(function (reviews) {
      const box = document.getElementById('reviews');
      showRatingSummary(Array.isArray(reviews) ? reviews : []);

      if (!Array.isArray(reviews) || reviews.length === 0) {
        box.innerHTML = '<p class="area">No reviews yet.</p>';
        return;
      }

      let html = '';
      for (let i = 0; i < reviews.length; i++) {
        const r = reviews[i];

        // Logged-in users and managers can report a review to the admin
        let report = '';
        if (currentUser && currentUser.role !== 'admin') {
          report = '<button class="review-report" data-report="' + r.id + '" title="Report" aria-label="Report">' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg></button>';
        }

        let stars = '';
        for (let s = 1; s <= 5; s++) {
          stars += '<span class="' + (s <= r.rating ? 'on' : '') + '">&#9733;</span>';
        }

        const name = r.full_name || '?';
        const comment = pick(r, 'comment') || '';
        html += `
          <article class="review-card tone-${r.rating}" style="--hue:${nameHue(name)}; --i:${i}">
            <header class="review-head">
              <span class="review-avatar" aria-hidden="true">${escapeHtml(name.charAt(0).toUpperCase())}</span>
              <span class="review-who">
                <b>${escapeHtml(name)}</b>
                <span class="review-meta">
                  <span class="verified"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg>Verified visit</span>
                  <time>${escapeHtml(timeAgoText(r.created_at))}</time>
                </span>
              </span>
              ${report}
            </header>
            <div class="review-stars" role="img" aria-label="${r.rating} / 5">${stars}<span class="tone-word">${RATING_WORDS[r.rating]}</span></div>
            ${comment ? '<p class="review-text" dir="auto">' + escapeHtml(comment) + '</p>' : ''}
          </article>
        `;
      }
      box.innerHTML = '<div class="review-grid">' + html + '</div>';
    });
}

const RATING_WORDS = { 5: 'Excellent', 4: 'Good', 3: 'Okay', 2: 'Poor', 1: 'Bad' };

// Every name gets its own avatar color (the same name always gets the same color)
function nameHue(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

// "3 days ago" in English or Arabic (the browser writes it in the page language)
function timeAgoText(text) {
  if (!text) return '';
  const date = new Date(String(text).replace(' ', 'T') + 'Z');
  const seconds = (date.getTime() - Date.now()) / 1000;
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  const rtf = new Intl.RelativeTimeFormat(dateLocale(), { numeric: 'auto' });
  for (let i = 0; i < units.length; i++) {
    if (Math.abs(seconds) >= units[i][1]) return rtf.format(Math.round(seconds / units[i][1]), units[i][0]);
  }
  return rtf.format(0, 'minute');
}

// ---------- Review form: star picker and character counter ----------
const starWord = document.getElementById('star-word');
document.querySelector('.star-picker').addEventListener('change', function (event) {
  starWord.textContent = translateText(RATING_WORDS[event.target.value]);
  starWord.className = 'star-word picked tone-' + event.target.value;
});
document.getElementById('review-comment').addEventListener('input', function (event) {
  document.getElementById('char-count').textContent = event.target.value.length + ' / 500';
});

document.getElementById('reviews').addEventListener('click', function (event) {
  const button = event.target.closest('button[data-report]');
  if (!button) return;

  const reason = prompt('Why are you reporting this review?');
  if (reason === null) return;   // the user pressed Cancel

  fetch('/api/reviews/' + button.dataset.report + '/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason: reason })
  })
    .then(function (response) {
      return response.json();
    })
    .then(function (data) {
      if (data.error) {
        alert(data.error);
        return;
      }
      alert('Thank you. The admin will review your report.');
    });
});

fetch('/api/me')
  .then(function (response) {
    return response.json();
  })
  .then(function (user) {
    currentUser = user;
    if (acceptedMethods.length > 0) showPaymentMethods();   // hide cash for customers who must pay in advance

    if (user && user.role === 'user') {
      const form = document.getElementById('review-form');
      form.style.display = 'block';

      // Coming from "Write a review" in My Bookings: scroll to the form
      if (window.location.hash === '#review-form') {
        form.scrollIntoView({ block: 'center' });
      }
    }

    // Is this workspace in my favorites?
    if (user) {
      fetch('/api/my/favorites')
        .then(function (response) {
          return response.json();
        })
        .then(function (favorites) {
          isFavorite = favorites.some(function (f) {
            return String(f.id) === String(workspaceId);
          });
          showFavorite();
        });
    }

    loadReviews();
  });

document.getElementById('review-btn').addEventListener('click', function () {
  const message = document.getElementById('review-message');
  const chosen = document.querySelector('input[name="review-stars"]:checked');
  if (!chosen) {
    message.textContent = 'Please choose a rating from 1 to 5';
    return;
  }
  message.textContent = 'Sending...';

  fetch('/api/workspaces/' + workspaceId + '/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rating: chosen.value,
      comment: document.getElementById('review-comment').value
    })
  })
    .then(function (response) {
      return response.json().catch(function () {
        return { error: 'Server error (' + response.status + '). Check the terminal.' };
      });
    })
    .then(function (data) {
      if (data.error) {
        message.textContent = data.error;
        return;
      }

      message.textContent = '';
      document.getElementById('review-comment').value = '';
      document.getElementById('review-form').style.display = 'none';
      celebrate(document.getElementById('rating-summary'));
      loadReviews();
    })
    .catch(function () {
      message.textContent = 'Cannot reach the server. Is it running?';
    });
});
