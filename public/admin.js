// ---------- Admin dashboard ----------
// 1) Number cards   2) "Needs your action"   3) Charts   4) Recent activity
// 5) Announcement form   6) Lists (users, workspaces, bookings, reports) with search and filter

const list = document.getElementById('list');
const message = document.getElementById('admin-message');
const tabButtons = document.querySelectorAll('.tab');
const searchBox = document.getElementById('list-search');
const filterBox = document.getElementById('list-filter');

let currentTab = 'users';
let rows = [];          // the items of the open list, as they came from the server
let firstLoad = true;

// The filter choices of each list: [value, text]
const FILTERS = {
  users: [['all', 'All'], ['user', 'Customers'], ['manager', 'Managers'], ['admin', 'Admins'], ['blocked', 'Blocked'],
    ['cancels', 'Cancel often'], ['prepay', 'Must pay in advance']],
  workspaces: [['all', 'All'], ['visible', 'Visible'], ['hidden', 'Hidden']],
  bookings: [['all', 'All'], ['pending', 'pending'], ['confirmed', 'confirmed'], ['cancelled', 'cancelled'],
    ['rejected', 'rejected'], ['refund', 'Refund to send']],
  reports: []
};

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

function showMessage(text) {
  message.textContent = text;
  message.style.fontWeight = 'bold';
  message.scrollIntoView({ block: 'center' });
}

function getJson(url) {
  return fetch(url).then(function (response) {
    return response.json().catch(function () {
      return null;
    });
  });
}

function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  })
    .then(function (response) {
      return response.json().catch(function () {
        return { error: 'Server error (' + response.status + ')' };
      });
    })
    .catch(function () {
      return { error: 'Cannot reach the server' };
    });
}

function handle(data) {
  if (data.error) {
    showMessage(data.error);
    return;
  }
  refresh();
}

// 1200 -> "1,200" (Arabic digits in Arabic)
function num(n) {
  return Number(n || 0).toLocaleString(dateLocale());
}

// The database saves times in UTC like "2026-11-28 13:05:00"
function toDate(text) {
  return new Date(String(text).replace(' ', 'T') + 'Z');
}

// "5 min ago", "3 hours ago", or the date
function timeAgo(text) {
  const minutes = Math.round((Date.now() - toDate(text).getTime()) / 60000);
  const ar = LANG === 'ar';
  if (minutes < 1) return ar ? 'الآن' : 'just now';
  if (minutes < 60) return ar ? 'منذ ' + minutes + ' دقيقة' : minutes + ' min ago';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return ar ? 'منذ ' + hours + ' ساعة' : hours + (hours === 1 ? ' hour ago' : ' hours ago');
  return toDate(text).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
}

// ---------- 1) Number cards ----------
function loadStats() {
  return fetch('/api/admin/stats')
    .then(function (response) {
      if (response.status === 403) {
        if (firstLoad) {
          window.location.href = 'login.html?next=' + encodeURIComponent('/admin.html');
        } else {
          showMessage('Your session has ended. Please log in again.');
        }
        return null;
      }
      return response.json();
    })
    .then(function (s) {
      firstLoad = false;
      if (!s) return false;
      document.getElementById('stat-users').textContent = num(s.users);
      document.getElementById('stat-workspaces').textContent = num(s.workspaces);
      document.getElementById('stat-bookings').textContent = num(s.bookings);
      document.getElementById('stat-income').textContent = num(s.income);
      document.getElementById('stat-reports').textContent = num(s.reports);
      document.getElementById('stat-views').textContent = num(s.views);
      document.getElementById('count-reports').textContent = '(' + s.reports + ')';
      return true;
    });
}

// ---------- 2) Needs your action + 3) Charts ----------
function loadOverview() {
  getJson('/api/admin/overview').then(function (o) {
    if (!o || o.error) return;
    showTodo(o.todo);
    showDays(o.perDay);
    showStatus(o.byStatus);
    showAreas(o.byArea);
    showTop(o.topWorkspaces);
  });
}

function showTodo(todo) {
  // [number, text, which list to open, which filter]
  const items = [
    [todo.hiddenWorkspaces, 'Workspaces waiting for approval', 'workspaces', 'hidden'],
    [todo.openReports, 'Reported reviews to check', 'reports', ''],
    [todo.frequentCancellers, 'Customers who cancel often', 'users', 'cancels'],
    [todo.refundsDue, 'Refunds the managers still have to send', 'bookings', 'refund'],
    [todo.pendingBookings, 'Bookings waiting for the manager', 'bookings', 'pending']
  ];

  let html = '';
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it[0] > 0) {
      html += `
        <button type="button" class="todo-item" data-open="${it[2]}" data-filter="${it[3]}">
          <span class="todo-count">${num(it[0])}</span>
          <span class="todo-text">${it[1]}</span>
          <span class="todo-arrow" aria-hidden="true">›</span>
        </button>`;
    }
  }

  if (!html) {
    html = '<p class="todo-clear">All clear. Nothing needs your action.</p>';
  }
  document.getElementById('todo').innerHTML = html;
}

// Booked hours per day: one column for each day
function showDays(days) {
  const box = document.getElementById('chart-days');
  if (!days.length) {
    box.innerHTML = '<p class="area">No time slots yet.</p>';
    return;
  }

  let max = 1;
  for (let i = 0; i < days.length; i++) {
    max = Math.max(max, days[i].hours);
  }

  const today = new Date().toISOString().slice(0, 10);
  let html = '<div class="col-chart">';
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const date = new Date(d.date + 'T12:00:00');
    const height = Math.round(d.hours / max * 100);
    html += `
      <div class="col${d.date === today ? ' today' : ''}" title="${escapeHtml(date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }))}: ${d.hours}">
        <span class="col-value">${num(d.hours)}</span>
        <span class="col-bar" style="--h:${height}%"></span>
        <span class="col-day">${date.toLocaleDateString(dateLocale(), { day: 'numeric' })}</span>
        <span class="col-week">${date.toLocaleDateString(dateLocale(), { weekday: 'short' })}</span>
      </div>`;
  }
  html += '</div>';
  box.innerHTML = html;
}

// Bookings by status: a ring (made with a CSS conic-gradient) and a legend
const STATUS_COLORS = {
  confirmed: '#1D9E75',
  pending: '#EF9F27',
  cancelled: '#8C88A6',
  rejected: '#D9534F'
};

function showStatus(byStatus) {
  let total = 0;
  for (let i = 0; i < byStatus.length; i++) {
    total += byStatus[i].n;
  }

  const box = document.getElementById('chart-status');
  if (!total) {
    box.innerHTML = '<p class="area">No bookings yet.</p>';
    return;
  }

  let start = 0;
  const parts = [];
  let legend = '';
  const order = ['confirmed', 'pending', 'cancelled', 'rejected'];

  for (let i = 0; i < order.length; i++) {
    const row = byStatus.find(function (s) { return s.status === order[i]; });
    const n = row ? row.n : 0;
    const end = start + n / total * 100;
    if (n > 0) {
      parts.push(STATUS_COLORS[order[i]] + ' ' + start + '% ' + end + '%');
    }
    start = end;
    legend += `
      <li><span class="dot" style="background:${STATUS_COLORS[order[i]]}"></span>
        <span>${order[i]}</span><b>${num(n)}</b>
        <small>${Math.round(n / total * 100)}%</small></li>`;
  }

  box.innerHTML = `
    <div class="ring-wrap">
      <div class="ring" style="background: conic-gradient(${parts.join(', ')})">
        <div class="ring-hole"><b>${num(total)}</b><span>Bookings</span></div>
      </div>
      <ul class="status-legend">${legend}</ul>
    </div>`;
}

// Horizontal bars: rows = [{ label, value, note }]
function barsHtml(items) {
  let max = 1;
  for (let i = 0; i < items.length; i++) {
    max = Math.max(max, items[i].value);
  }
  let html = '<div class="hbars">';
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    html += `
      <div class="hbar">
        <div class="hbar-top"><span class="hbar-label">${escapeHtml(it.label)}</span>${it.note || ''}</div>
        <div class="hbar-track"><span class="hbar-fill" style="--w:${Math.max(2, Math.round(it.value / max * 100))}%"></span></div>
      </div>`;
  }
  return html + '</div>';
}

function showAreas(byArea) {
  const items = byArea.map(function (a) {
    return { label: a.area, value: a.n, note: '<b class="hbar-num">' + num(a.n) + '</b>' };
  });
  document.getElementById('chart-areas').innerHTML = items.length ? barsHtml(items) : '<p class="area">No data yet.</p>';
}

function showTop(top) {
  const items = top.map(function (w) {
    return {
      label: pick(w, 'name'),
      value: w.bookings,
      note: '<span class="hbar-note"><b>' + num(w.bookings) + '</b> <span>Bookings</span> · <span>EGP ' + num(w.income) + '</span></span>'
    };
  });
  document.getElementById('chart-top').innerHTML = items.length ? barsHtml(items) : '<p class="area">No bookings yet.</p>';
}

// ---------- 4) Recent activity ----------
const ACTIVITY_ICONS = {
  booking: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  cancel: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
  review: '<svg viewBox="0 0 24 24"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
  report: '<svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>'
};

// One sentence for each kind of activity, in Arabic or English
function activityText(a) {
  const who = '<b>' + escapeHtml(a.who) + '</b>';
  const place = '<b>' + escapeHtml(pick(a, 'workspace')) + '</b>';
  const ar = LANG === 'ar';

  if (a.kind === 'booking') {
    return ar ? who + ' حجز في ' + place + ' (' + num(a.amount) + ' جنيه)'
      : who + ' booked ' + place + ' (EGP ' + num(a.amount) + ')';
  }
  if (a.kind === 'cancel') {
    return ar ? who + ' ألغى حجزه في ' + place
      : who + ' cancelled a booking at ' + place;
  }
  if (a.kind === 'review') {
    return ar ? who + ' قيّم ' + place + ' بـ ' + a.amount + ' / 5'
      : who + ' rated ' + place + ' ' + a.amount + ' / 5';
  }
  return ar ? who + ' أبلغ عن تقييم على ' + place
    : who + ' reported a review of ' + place;
}

function loadActivity() {
  getJson('/api/admin/activity').then(function (items) {
    const box = document.getElementById('activity');
    if (!Array.isArray(items) || !items.length) {
      box.innerHTML = '<p class="area">Nothing has happened yet.</p>';
      return;
    }

    let html = '';
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      html += `
        <div class="act act-${a.kind}">
          <span class="act-icon">${ACTIVITY_ICONS[a.kind]}</span>
          <span class="act-text">${activityText(a)}</span>
          <time class="act-time">${escapeHtml(timeAgo(a.at))}</time>
        </div>`;
    }
    box.innerHTML = html;
  });
}

// ---------- 5) Announcement ----------
document.getElementById('announce-form').addEventListener('submit', function (event) {
  event.preventDefault();
  const button = event.target.querySelector('button[type="submit"]');
  const en = document.getElementById('ann-en');
  const ar = document.getElementById('ann-ar');

  if (en.value.trim().length < 3 && ar.value.trim().length < 3) {
    showToast('Please write the announcement', 'error');
    return;
  }

  button.disabled = true;
  post('/api/admin/announce', {
    message: en.value,
    message_ar: ar.value,
    audience: document.getElementById('ann-to').value
  }).then(function (data) {
    button.disabled = false;
    if (data.error) {
      showToast(data.error, 'error');
      return;
    }
    showToast('Sent to ' + data.sent + ' users', 'ok');
    celebrate(button);
    en.value = '';
    ar.value = '';
  });
});

// ---------- 6) Lists ----------
function fillFilter() {
  const options = FILTERS[currentTab];
  filterBox.hidden = options.length === 0;
  filterBox.innerHTML = options.map(function (o) {
    return '<option value="' + o[0] + '">' + o[1] + '</option>';
  }).join('');
}

function loadList() {
  let url = '/api/admin/' + currentTab;
  // The bookings list is filtered on the server (there can be many)
  if (currentTab === 'bookings' && filterBox.value && filterBox.value !== 'all') {
    url += '?status=' + filterBox.value;
  }

  getJson(url).then(function (data) {
    rows = Array.isArray(data) ? data : [];
    renderList();
  });
}

// Does this item match the search words and the filter?
function matches(item) {
  const words = searchBox.value.trim().toLowerCase();
  const filter = filterBox.value || 'all';

  if (currentTab === 'users') {
    if (filter === 'blocked' && item.is_blocked !== 1) return false;
    if (filter === 'cancels' && item.cancels_30 < 3) return false;
    if (filter === 'prepay' && item.must_prepay !== 1) return false;
    if (['user', 'manager', 'admin'].includes(filter) && item.role !== filter) return false;
  }
  if (currentTab === 'workspaces') {
    if (filter === 'visible' && item.is_approved !== 1) return false;
    if (filter === 'hidden' && item.is_approved === 1) return false;
  }

  if (!words) return true;
  const text = [item.full_name, item.email, item.phone, item.name, item.name_ar, item.area, item.manager,
    item.customer, item.workspace, item.workspace_ar, item.author, item.reporter, item.comment, item.id]
    .join(' ').toLowerCase();
  return text.indexOf(words) !== -1;
}

function renderList() {
  const shown = rows.filter(matches);

  if (shown.length === 0) {
    list.innerHTML = currentTab === 'reports' && rows.length === 0
      ? '<p class="area">No open reports.</p>'
      : '<p class="area">Nothing matches your search.</p>';
    return;
  }

  let html = '<p class="area list-count">' + (LANG === 'ar' ? 'عدد النتائج: ' : 'Results: ') + num(shown.length) + '</p>';
  for (let i = 0; i < shown.length; i++) {
    html += ROW[currentTab](shown[i]);
  }
  list.innerHTML = html;
}

const ROW = {
  users: function (u) {
    let action = '';
    if (u.role !== 'admin') {
      action = u.is_blocked === 1
        ? '<button class="book-btn small-btn" data-user="' + u.id + '" data-blocked="false">Unblock</button>'
        : '<button class="reject-btn small-btn" data-user="' + u.id + '" data-blocked="true">Block</button>';
    }
    const state = u.is_blocked === 1
      ? '<span class="status status-rejected">blocked</span>'
      : '<span class="status status-confirmed">active</span>';

    // Customers who cancel often: warning, and "must pay online in advance"
    let cancelInfo = '';
    if (u.role === 'user' && (u.cancels_30 >= 3 || u.must_prepay === 1)) {
      cancelInfo = `
        <div class="cancel-flag">
          <span><b>${u.cancels_30}</b> <span>cancellations in 30 days</span> · <b>${u.warnings}</b> <span>warnings sent</span>
            ${u.must_prepay === 1 ? ' · <span class="status status-pending">must pay in advance</span>' : ''}</span>
          <span>
            <button class="link-btn" data-warn-user="${u.id}">Send a warning</button>
            <button class="link-btn" data-prepay-user="${u.id}" data-required="${u.must_prepay === 1 ? 'false' : 'true'}">
              ${u.must_prepay === 1 ? 'Allow paying at the workspace again' : 'Require payment in advance'}</button>
          </span>
        </div>`;
    }

    return `
      <div class="b-row">
        <span class="avatar" aria-hidden="true">${escapeHtml((u.full_name || '?').charAt(0).toUpperCase())}</span>
        <div class="b-main">
          <b>${escapeHtml(u.full_name)}</b> · <span>${escapeHtml(u.role)}</span>
          <div class="area">${escapeHtml(u.email)} · ${escapeHtml(u.phone || '')}</div>
          ${cancelInfo}
        </div>
        <div class="b-side">${state}<div>${action}</div></div>
      </div>`;
  },

  workspaces: function (w) {
    let state = '<span class="status status-pending">hidden</span>';
    let toggle = '<button class="book-btn small-btn" data-ws="' + w.id + '" data-approved="true">Approve</button>';
    if (w.is_approved === 1) {
      state = '<span class="status status-confirmed">visible</span>';
      toggle = '<button class="reject-btn small-btn" data-ws="' + w.id + '" data-approved="false">Hide</button>';
    }
    const remove = '<button class="reject-btn small-btn" data-delete="' + w.id + '">Delete</button>';

    return `
      <div class="b-row">
        <div class="b-main">
          <b>${escapeHtml(pick(w, 'name'))}</b> · <span>${escapeHtml(w.area)}</span>
          <div class="area">Manager: ${escapeHtml(w.manager)} · ${w.bookings} bookings · ${w.views} visitors</div>
        </div>
        <div class="b-side">${state}<div>${toggle} ${remove}</div></div>
      </div>`;
  },

  bookings: function (b) {
    let refund = '';
    if (b.refund_status === 'due') {
      refund = '<div class="refund-line half">Refund to send: <b>EGP ' + num(b.refund_amount) + '</b></div>';
    } else if (b.refund_status === 'refunded') {
      refund = '<div class="refund-line full">Refund sent: <b>EGP ' + num(b.refund_amount) + '</b></div>';
    }

    return `
      <div class="b-row">
        <div class="b-main">
          <b>#${b.id} · ${escapeHtml(b.customer)}</b> · <span>${escapeHtml(pick(b, 'workspace'))}</span> · <span>${escapeHtml(b.room)}</span>
          <div class="area">${escapeHtml(b.times.join(' | '))}</div>
          ${refund}
        </div>
        <div class="b-side">
          <span class="status status-${escapeHtml(b.status)}">${escapeHtml(b.status)}</span>
          <b>EGP ${num(b.total_price)}</b>
        </div>
      </div>`;
  },

  reports: function (r) {
    return `
      <div class="b-row">
        <div class="b-main">
          <b>${escapeHtml(pick(r, 'workspace'))}</b> · ${r.rating} / 5 · <span>by ${escapeHtml(r.author)}</span>
          <div>"${escapeHtml(pick(r, 'comment') || '')}"</div>
          <div class="area">Reported by ${escapeHtml(r.reporter)} (${escapeHtml(r.reporter_role)}): ${escapeHtml(r.reason)}</div>
        </div>
        <div class="b-side">
          <button class="reject-btn small-btn" data-report="${r.id}" data-action="delete">Delete review</button>
          <button class="book-btn small-btn" data-report="${r.id}" data-action="dismiss">Keep review</button>
        </div>
      </div>`;
  }
};

// Reloads everything (after an action, the numbers and charts change too)
function refresh() {
  message.textContent = '';
  loadStats().then(function (ok) {
    if (!ok) return;
    loadOverview();
    loadActivity();
    loadList();
  });
}

function openTab(name, filter) {
  for (let j = 0; j < tabButtons.length; j++) {
    tabButtons[j].classList.toggle('active', tabButtons[j].dataset.tab === name);
  }
  currentTab = name;
  searchBox.value = '';
  fillFilter();
  if (filter) filterBox.value = filter;
  list.innerHTML = '<p class="area">Loading...</p>';
  loadList();
}

for (let i = 0; i < tabButtons.length; i++) {
  tabButtons[i].addEventListener('click', function () {
    openTab(tabButtons[i].dataset.tab);
  });
}

// The side links and the number cards open the matching list
document.querySelectorAll('[data-go]').forEach(function (link) {
  link.addEventListener('click', function () {
    openTab(link.dataset.go);
  });
});

// "Needs your action" buttons open the list with the right filter, then scroll to it
document.getElementById('todo').addEventListener('click', function (event) {
  const item = event.target.closest('.todo-item');
  if (!item) return;
  openTab(item.dataset.open, item.dataset.filter);
  document.getElementById('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

searchBox.addEventListener('input', renderList);
filterBox.addEventListener('change', function () {
  if (currentTab === 'bookings') {
    loadList();
  } else {
    renderList();
  }
});

list.addEventListener('click', function (event) {
  const button = event.target.closest('button');
  if (!button) return;

  if (button.dataset.warnUser) {
    if (!confirm('Send a warning notification to this customer?')) return;
    post('/api/admin/users/' + button.dataset.warnUser + '/warn').then(function (data) {
      showToast(data.error || 'Warning sent to the customer.', data.error ? 'error' : 'ok');
      refresh();
    });
    return;
  }

  if (button.dataset.prepayUser) {
    post('/api/admin/users/' + button.dataset.prepayUser + '/prepay', {
      required: button.dataset.required === 'true'
    }).then(handle);
    return;
  }

  if (button.dataset.user) {
    post('/api/admin/users/' + button.dataset.user + '/block', {
      blocked: button.dataset.blocked === 'true'
    }).then(handle);
  }

  if (button.dataset.ws) {
    post('/api/admin/workspaces/' + button.dataset.ws + '/approve', {
      approved: button.dataset.approved === 'true'
    }).then(handle);
  }

  if (button.dataset.delete) {
    if (!confirm('Delete this workspace permanently?')) return;
    post('/api/admin/workspaces/' + button.dataset.delete + '/delete').then(handle);
  }

  if (button.dataset.report) {
    if (button.dataset.action === 'delete' && !confirm('Delete this review permanently?')) return;
    post('/api/admin/reports/' + button.dataset.report + '/resolve', {
      action: button.dataset.action
    }).then(handle);
  }
});

document.getElementById('logout-link').addEventListener('click', function (event) {
  event.preventDefault();
  fetch('/api/logout', { method: 'POST' }).then(function () {
    window.location.href = 'index.html';
  });
});

fillFilter();
refresh();
