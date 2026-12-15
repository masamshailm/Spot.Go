const list = document.getElementById('list');
const tabButtons = document.querySelectorAll('.tab');

let allBookings = [];
let currentTab = 'pending';

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function matchesTab(b, tab) {
  if (tab === 'all') return true;
  if (tab === 'closed') return b.status === 'rejected' || b.status === 'cancelled';
  return b.status === tab;
}

function updateStats() {
  let pending = 0;
  let closed = 0;
  let income = 0;

  for (let i = 0; i < allBookings.length; i++) {
    const b = allBookings[i];
    if (b.status === 'pending') pending++;
    if (b.status === 'rejected' || b.status === 'cancelled') closed++;
    if (b.status === 'confirmed') income += b.total_price;
  }

  document.getElementById('stat-pending').textContent = pending;
  document.getElementById('stat-total').textContent = allBookings.length;
  document.getElementById('stat-income').textContent = income;
  document.getElementById('stat-closed').textContent = closed;

  const tabs = ['pending', 'confirmed', 'closed', 'all'];
  for (let i = 0; i < tabs.length; i++) {
    let n = 0;
    for (let j = 0; j < allBookings.length; j++) {
      if (matchesTab(allBookings[j], tabs[i])) n++;
    }
    document.getElementById('count-' + tabs[i]).textContent = '(' + n + ')';
  }
}

// "Add-ons: Locker (EGP 15)" under the booking, if it has add-ons
function addonsLine(b) {
  if (!b.addons || b.addons.length === 0) return '';
  const names = [];
  for (let i = 0; i < b.addons.length; i++) {
    names.push(pick(b.addons[i], 'name') + ' (EGP ' + b.addons[i].price + ')');
  }
  return '<div class="area">Add-ons: ' + escapeHtml(names.join(', ')) + '</div>';
}

function renderList() {
  let html = '';
  let shown = 0;

  for (let i = 0; i < allBookings.length; i++) {
    const b = allBookings[i];
    if (!matchesTab(b, currentTab)) continue;
    shown++;

    const date = new Date(b.created_at.replace(' ', 'T') + 'Z');
    const weekday = date.toLocaleDateString(dateLocale(), { weekday: 'short' });
    const month = date.toLocaleDateString(dateLocale(), { month: 'short' });

    let proof = '<span class="area">No proof yet</span>';
    if (b.payment_proof) {
      // The image opens in a new tab, which has no login of its own, so the token goes in the address
      proof = '<a href="/api/bookings/' + b.id + '/proof-image?token=' + encodeURIComponent(getAuthToken() || '') +
        '" target="_blank">View payment proof</a>';
    }

    let actions = '';
    if (b.status === 'pending') {
      actions =
        '<button class="book-btn small-btn" data-id="' + b.id + '" data-status="confirmed">Confirm</button> ' +
        '<button class="reject-btn small-btn" data-id="' + b.id + '" data-status="rejected">Reject</button>';
    }

    // A cancelled booking may need a refund from the manager
    let refund = '';
    if (b.status === 'cancelled' && b.refund_status === 'due') {
      refund = '<div class="refund due">Refund due: EGP ' + b.refund_amount + ' (' + b.refund_percent + '%)</div>';
      actions = '<button class="book-btn small-btn" data-refund="' + b.id + '">Refund sent</button>';
    } else if (b.status === 'cancelled' && b.refund_status === 'refunded') {
      refund = '<div class="refund done">Refund of EGP ' + b.refund_amount + ' was sent</div>';
    }

    // How the customer pays (cash/card at the workspace has no proof to check)
    const method = PAYMENT_LABELS[b.payment_method] || PAYMENT_LABELS.instapay;
    if (!method.online) {
      proof = '<span class="area">Pays at the workspace</span>';
    }

    // A customer who cancels often: the manager can warn them or ask the admin to require payment in advance
    let cancelWarning = '';
    if (b.cancels_30 >= 3) {
      cancelWarning = `
        <div class="cancel-flag">
          <span><b>Cancels often:</b> ${b.cancels_30} cancellations in the last 30 days${b.must_prepay ? ' · must pay in advance' : ''}</span>
          <span>
            <button class="link-btn" data-warn="${b.customer_id}">Send a warning</button>
            ${b.must_prepay ? '' : '<button class="link-btn" data-ask-prepay="' + b.customer_id + '">Ask admin to require payment in advance</button>'}
          </span>
        </div>`;
    }

    html += `
      <div class="b-row">
        <div class="b-date">
          <span class="area">${weekday}</span>
          <b>${date.getDate()}</b>
          <span class="area">${month}</span>
        </div>
        <div class="b-main">
          <b>${escapeHtml(pick(b, 'workspace'))} · ${escapeHtml(b.room)}</b>
          <div class="area">${escapeHtml(b.times.join(', '))}</div>
          ${addonsLine(b)}
          <div class="area">${escapeHtml(b.full_name)} · ${escapeHtml(b.email)} · ${escapeHtml(b.phone || '')}</div>
          <div class="pay-line"><span class="pay-icon" aria-hidden="true">${method.icon}</span><span>${method.label}</span></div>
          ${cancelWarning}
          ${refund}
        </div>
        <div class="b-side">
          <span class="status status-${b.status}">${b.status}</span>
          <b>EGP ${b.total_price}</b>
          <div>${proof}</div>
          <div>${actions}</div>
        </div>
      </div>
    `;
  }

  if (shown === 0) {
    html = '<p class="area">No bookings in this tab.</p>';
  }

  list.innerHTML = html;
}

function loadBookings() {
  fetch('/api/manager/bookings')
    .then(function (response) {
      if (response.status === 403) {
        window.location.href = 'login.html?next=' + encodeURIComponent('/manager.html');
        return null;
      }
      return response.json();
    })
    .then(function (bookings) {
      if (!bookings) return;
      allBookings = bookings;
      updateStats();
      renderList();
    });
}

for (let i = 0; i < tabButtons.length; i++) {
  tabButtons[i].addEventListener('click', function () {
    for (let j = 0; j < tabButtons.length; j++) {
      tabButtons[j].classList.remove('active');
    }
    tabButtons[i].classList.add('active');
    currentTab = tabButtons[i].dataset.tab;
    renderList();
  });
}

list.addEventListener('click', function (event) {
  const warnButton = event.target.closest('button[data-warn]');
  if (warnButton) {
    if (!confirm('Send a warning notification to this customer?')) return;
    fetch('/api/manager/customers/' + warnButton.dataset.warn + '/warn', { method: 'POST' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        showToast(data.error || 'Warning sent to the customer.', data.error ? 'error' : 'ok');
      });
    return;
  }

  const askButton = event.target.closest('button[data-ask-prepay]');
  if (askButton) {
    fetch('/api/manager/customers/' + askButton.dataset.askPrepay + '/request-prepay', { method: 'POST' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        showToast(data.error || 'Your request was sent to the admin.', data.error ? 'error' : 'ok');
      });
    return;
  }

  const refundButton = event.target.closest('button[data-refund]');
  if (refundButton) {
    if (!confirm('Did you send the refund to the customer?')) return;
    fetch('/api/manager/bookings/' + refundButton.dataset.refund + '/refunded', { method: 'POST' })
      .then(loadBookings);
    return;
  }

  const button = event.target.closest('button[data-status]');
  if (!button) return;

  fetch('/api/manager/bookings/' + button.dataset.id + '/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: button.dataset.status })
  }).then(loadBookings);
});

document.getElementById('logout-link').addEventListener('click', function (event) {
  event.preventDefault();
  fetch('/api/logout', { method: 'POST' }).then(function () {
    window.location.href = 'index.html';
  });
});

fetch('/api/me')
  .then(function (response) {
    return response.json();
  })
  .then(function (user) {
    if (user) {
      document.getElementById('greeting').textContent = 'Hi, ' + user.name + '!';
    }
  });

loadBookings();