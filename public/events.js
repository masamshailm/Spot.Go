const eventList = document.getElementById('event-list');
const pageMessage = document.getElementById('page-message');
const tabButtons = document.querySelectorAll('.tab');
const catBar = document.getElementById('cat-bar');

let allEvents = [];
let categories = {};      // { "Crochet": "الكروشيه", ... }
let following = [];       // the categories I follow, like ["Crochet"]
let currentTab = 'all';
let currentCategory = ''; // '' means all categories
let currentUser = null;

// A small picture (emoji) for every category
const CATEGORY_ICONS = {
  'Glass painting': '🎨',
  'Cake decorating': '🎂',
  'Drawing': '✏️',
  'Crochet': '🧶',
  'Tech': '💻',
  'Career': '💼',
  'Study': '📚',
  'Other': '✨'
};

function prettyDate(text) {
  const date = new Date(text + 'T00:00:00');
  return date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

function showMessage(text, ok) {
  pageMessage.textContent = text;
  pageMessage.className = ok ? 'page-message ok' : 'page-message error';
}

// ---------- The category bar ----------
function renderCategories() {
  let html = '<button class="cat-chip' + (currentCategory === '' ? ' on' : '') + '" data-cat="">All</button>';

  for (const name in categories) {
    const isOn = currentCategory === name ? ' on' : '';
    const isFollowed = following.includes(name);

    html += '<span class="cat-chip' + isOn + '" data-cat="' + name + '">' +
      // The name is in its own <span>, so the Arabic translation can find it
      '<span class="cat-name">' + CATEGORY_ICONS[name] + ' <span>' + name + '</span></span>' +
      // The bell: filled and colored when I follow this category
      '<button class="cat-bell' + (isFollowed ? ' followed' : '') + '" data-follow="' + name + '" ' +
      'aria-label="Notify me about ' + name + ' events" title="Notify me">' +
      (isFollowed ? '🔔' : '🔕') + '</button>' +
      '</span>';
  }

  catBar.innerHTML = html;
}

catBar.addEventListener('click', function (event) {
  // 1) The bell: follow or stop following the category
  const bell = event.target.closest('[data-follow]');
  if (bell) {
    event.stopPropagation();
    const name = bell.dataset.follow;

    if (!currentUser) {
      window.location.href = 'login.html?next=' + encodeURIComponent('/events.html');
      return;
    }

    const follow = !following.includes(name);
    fetch('/api/category-follows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: name, follow: follow })
    }).then(function () {
      if (follow) {
        following.push(name);
        showToast('You will get a notification about new ' + name + ' events.', 'ok');
      } else {
        following = following.filter(function (c) {
          return c !== name;
        });
        showToast('You will not get notifications about ' + name + ' events.', 'info');
      }
      renderCategories();
    });
    return;
  }

  // 2) The chip: show only this category
  const chip = event.target.closest('[data-cat]');
  if (chip) {
    currentCategory = chip.dataset.cat;
    renderCategories();
    render();
  }
});

// ---------- The list of events ----------
function render() {
  let html = '';

  for (let i = 0; i < allEvents.length; i++) {
    const e = allEvents[i];
    if (currentTab === 'mine' && !e.registered) continue;
    if (currentTab === 'interested' && !e.interested) continue;
    if (currentCategory && e.category !== currentCategory) continue;

    const seatsLeft = e.capacity - e.registered_count;
    const price = e.price > 0 ? 'EGP ' + e.price : 'Free';

    // The register button depends on: am I registered? is it full?
    let button = '';
    if (e.registered) {
      button = '<span class="status status-confirmed">registered</span> ' +
        '<button class="reject-btn small-btn" data-unregister="' + e.id + '">Cancel registration</button>';
    } else if (seatsLeft <= 0) {
      button = '<span class="status status-rejected">full</span>';
    } else if (!currentUser || currentUser.role === 'user') {
      button = '<button class="book-btn small-btn" data-register="' + e.id + '">Register</button>';
    }

    // The "Interested" star (any logged-in person, or guests are sent to log in)
    const star = '<button class="interest-btn' + (e.interested ? ' on' : '') + '" data-interest="' + e.id + '">' +
      (e.interested ? '★' : '☆') + ' Interested <span class="interest-count">' + e.interested_count + '</span></button>';

    html += `
      <div class="event-card" id="event-${e.id}">
        <div class="event-date">
          <b>${new Date(e.event_date + 'T00:00:00').getDate()}</b>
          <span>${new Date(e.event_date + 'T00:00:00').toLocaleDateString(dateLocale(), { month: 'short' })}</span>
        </div>
        <div class="b-main">
          <span class="cat-badge">${CATEGORY_ICONS[e.category] || '✨'} <span>${escapeHtml(e.category || 'Other')}</span></span>
          <h3>${escapeHtml(pick(e, 'title'))}</h3>
          <div>${escapeHtml(pick(e, 'description') || '')}</div>
          <div class="area">
            <a href="workspace.html?id=${e.workspace_id}">${escapeHtml(pick(e, 'workspace'))}</a> · ${escapeHtml(e.area)}
          </div>
          <div class="area">${prettyDate(e.event_date)} · ${e.start_hour}:00 - ${e.start_hour + e.duration_hours}:00</div>
          ${star}
        </div>
        <div class="b-side">
          <b>${price}</b>
          <div class="area">${seatsLeft} seats left</div>
          <div>${button}</div>
        </div>
      </div>
    `;
  }

  if (html === '') {
    if (currentTab === 'mine') {
      html = '<p class="area">You did not register for any event yet.</p>';
    } else if (currentTab === 'interested') {
      html = '<p class="area">Tap "Interested" on an event to keep it here.</p>';
    } else {
      html = '<p class="area">No upcoming events.</p>';
    }
  }

  eventList.innerHTML = html;
}

// A recommended card links to events.html#event-5: show that event and mark it
function goToEvent() {
  if (location.hash.indexOf('#event-') !== 0) return;
  currentTab = 'all';
  currentCategory = '';
  for (let i = 0; i < tabButtons.length; i++) {
    tabButtons[i].classList.toggle('active', tabButtons[i].dataset.tab === 'all');
  }
  renderCategories();
  render();
  const card = document.getElementById(location.hash.slice(1));
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.style.outline = '3px solid #5B3FD9';
}
window.addEventListener('hashchange', goToEvent);

function load() {
  fetch('/api/events')
    .then(function (response) {
      return response.json();
    })
    .then(function (events) {
      allEvents = events;
      render();
      goToEvent();
    });
}

eventList.addEventListener('click', function (event) {
  const button = event.target.closest('button');
  if (!button) return;

  // The "Interested" star
  if (button.dataset.interest) {
    if (!currentUser) {
      window.location.href = 'login.html?next=' + encodeURIComponent('/events.html');
      return;
    }

    const e = allEvents.find(function (x) {
      return String(x.id) === button.dataset.interest;
    });
    const nowInterested = !e.interested;

    fetch('/api/events/' + e.id + '/interest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ interested: nowInterested })
    })
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        e.interested = nowInterested ? 1 : 0;
        e.interested_count = data.interested_count;
        render();
      });
    return;
  }

  let url = '';
  let okText = '';
  if (button.dataset.register) {
    url = '/api/events/' + button.dataset.register + '/register';
    okText = 'You are registered. See you there!';
  } else if (button.dataset.unregister) {
    if (!confirm('Cancel your registration?')) return;
    url = '/api/events/' + button.dataset.unregister + '/unregister';
    okText = 'Your registration was cancelled.';
  } else {
    return;
  }

  fetch(url, { method: 'POST' })
    .then(function (response) {
      if (response.status === 401) {
        window.location.href = 'login.html?next=' + encodeURIComponent('/events.html');
        return null;
      }
      return response.json();
    })
    .then(function (data) {
      if (!data) return;
      if (data.error) {
        showMessage(data.error, false);
      } else {
        showMessage(okText, true);
      }
      load();
    });
});

for (let i = 0; i < tabButtons.length; i++) {
  tabButtons[i].addEventListener('click', function () {
    for (let j = 0; j < tabButtons.length; j++) {
      tabButtons[j].classList.remove('active');
    }
    tabButtons[i].classList.add('active');
    currentTab = tabButtons[i].dataset.tab;
    render();
  });
}

// Start: who am I, the categories, the categories I follow, then the events
fetch('/api/me')
  .then(function (response) {
    return response.json();
  })
  .then(function (user) {
    currentUser = user;
    return fetch('/api/event-categories');
  })
  .then(function (response) {
    return response.json();
  })
  .then(function (list) {
    categories = list;
    if (!currentUser) return [];
    return fetch('/api/my/category-follows').then(function (response) {
      return response.json();
    });
  })
  .then(function (list) {
    following = Array.isArray(list) ? list : [];
    renderCategories();
    load();
  });
