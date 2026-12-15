const list = document.getElementById('list');
const tabButtons = document.querySelectorAll('.tab');

let allBookings = [];
let currentTab = 'upcoming';

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function matchesTab(b, tab) {
  const active = b.status === 'pending' || b.status === 'confirmed';

  if (tab === 'upcoming') return active && !b.is_past;
  if (tab === 'past') return active && b.is_past;
  if (tab === 'cancelled') return b.status === 'cancelled' || b.status === 'rejected';
  return false;
}

// A date and time in the user's language, like "Fri, Nov 27, 6:00 PM"
function whenText(iso) {
  return new Date(iso).toLocaleString(dateLocale(), {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
  });
}

// The colored line on every upcoming booking: what you get back if you cancel NOW
function refundLine(b) {
  const r = b.refund_now;
  if (!r || b.is_past) return '';

  if (!r.paid) {
    return '<div class="refund-line free">Not paid yet: you can cancel at no cost</div>';
  }
  if (r.percent === 100) {
    return '<div class="refund-line full">Full refund if you cancel before ' + whenText(r.fullUntil) + '</div>';
  }
  if (r.percent === 50) {
    return '<div class="refund-line half">Only 50% back if you cancel now (until ' + whenText(r.halfUntil) + ')</div>';
  }
  return '<div class="refund-line none">Refund time is over: if you cancel, you will not get your money back</div>';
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
    const dateText = date.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

    // What the status badge says (past bookings get their own words)
    let statusText = b.status;
    let statusClass = b.status;
    if (b.is_past && b.status === 'confirmed') {
      statusText = 'completed';
      statusClass = 'confirmed';
    } else if (b.is_past && b.status === 'pending') {
      statusText = 'not confirmed';
      statusClass = 'rejected';
    }

    const method = PAYMENT_LABELS[b.payment_method] || PAYMENT_LABELS.instapay;
    let proofNote = '';
    if (!method.online && !b.is_past && b.status === 'pending') {
      proofNote = '<span class="area">Pay at the workspace when you arrive</span>';
    } else if (!b.is_past && b.status === 'pending' && !b.payment_proof) {
      proofNote = '<a href="payment.html?booking=' + b.id + '">Upload payment proof</a>';
    } else if (!b.is_past && b.status === 'pending') {
      proofNote = '<span class="area">Waiting for the manager to confirm</span>';
    }

    let cancel = '';
    if (!b.is_past && (b.status === 'pending' || b.status === 'confirmed')) {
      cancel = '<button class="reject-btn small-btn" data-id="' + b.id + '">Cancel</button>';
    }

    // After a completed booking, the user can review the workspace (once per booking)
    let reviewLink = '';
    if (b.is_past && b.status === 'confirmed') {
      if (b.reviewed) {
        reviewLink = '<span class="area">Reviewed</span>';
      } else {
        reviewLink = '<a href="workspace.html?id=' + b.workspace_id + '#review-form">Write a review</a>';
      }
    }

    // After a cancellation: is money coming back?
    let refundNote = '';
    if (b.status === 'cancelled' && b.refund_status === 'due') {
      refundNote = '<div class="refund due">Refund of EGP ' + b.refund_amount + ' (' + b.refund_percent + '%) is on its way</div>';
    } else if (b.status === 'cancelled' && b.refund_status === 'refunded') {
      refundNote = '<div class="refund done">Refund of EGP ' + b.refund_amount + ' was sent</div>';
    } else if (b.status === 'cancelled' && b.refund_percent !== null) {
      refundNote = '<div class="area">No refund</div>';
    }

    html += `
      <div class="b-row">
        <img class="card-img" style="width:110px;height:80px;" src="${b.image}" alt="${escapeHtml(pick(b, 'workspace'))}">
        <div class="b-main">
          <b>${escapeHtml(pick(b, 'workspace'))} · ${escapeHtml(b.room)}</b>
          <div class="area">${escapeHtml(b.times.join(', '))}</div>
          ${addonsLine(b)}
          <div class="area">Booked on ${dateText}</div>
          <div class="pay-line"><span class="pay-icon" aria-hidden="true">${method.icon}</span><span>${method.label}</span></div>
          ${refundNote}
          ${refundLine(b)}
        </div>
        <div class="b-side">
          <span class="status status-${statusClass}">${statusText}</span>
          <b>EGP ${b.total_price}</b>
          <div>${proofNote}</div>
          <div>${reviewLink}</div>
          <div>${cancel}</div>
        </div>
      </div>
    `;
  }

  if (shown === 0) {
    html = '<p class="area">Nothing here yet.</p>';
  }

  list.innerHTML = html;
}

function updateCounts() {
  const tabs = ['upcoming', 'past', 'cancelled'];
  for (let i = 0; i < tabs.length; i++) {
    let n = 0;
    for (let j = 0; j < allBookings.length; j++) {
      if (matchesTab(allBookings[j], tabs[i])) n++;
    }
    document.getElementById('count-' + tabs[i]).textContent = '(' + n + ')';
  }
}

function loadBookings() {
  fetch('/api/my/bookings')
    .then(function (response) {
      if (response.status === 401) {
        window.location.href = 'login.html?next=' + encodeURIComponent('/my-bookings.html');
        return null;
      }
      return response.json();
    })
    .then(function (bookings) {
      if (!bookings) return;
      allBookings = bookings;
      updateCounts();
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

// "in 5 hours" or "in 3 days"
function timeLeftText(hours) {
  if (hours >= 48) {
    return 'Your booking starts in ' + Math.floor(hours / 24) + ' days';
  }
  if (hours >= 1) {
    return 'Your booking starts in ' + Math.floor(hours) + ' hours';
  }
  return 'Your booking starts in less than 1 hour';
}

// ---------- The cancel screen ----------
// A window inside the page (instead of the browser's grey confirm box) that shows
// clearly how much money comes back. It returns a Promise: true = cancel, false = keep.
function askToCancel(b, p) {
  return new Promise(function (resolve) {
    // Which of the 3 steps are we in now?
    const step = !p.paid ? '' : (p.percent === 100 ? 'full' : (p.percent === 50 ? 'half' : 'none'));

    let amountBox = '';
    let warning = '';
    let goLabel = 'Cancel booking';

    if (!p.paid) {
      amountBox = '<div class="m-amount free">You have not paid yet, so cancelling costs nothing.</div>';
    } else {
      amountBox = '<div class="m-amount ' + step + '"><span>You get back</span> <b>EGP ' + p.amount +
        '</b> <span>of EGP ' + p.total + '</span></div>';

      if (p.percent === 100) {
        goLabel = 'Cancel and get EGP ' + p.amount + ' back';
      } else if (p.percent === 50) {
        goLabel = 'Cancel and get EGP ' + p.amount + ' back';
        warning = '<div class="m-warning half">⚠️ The full refund time is over. If you cancel now, you will lose EGP ' +
          (p.total - p.amount) + '.</div>';
      } else {
        goLabel = 'Cancel without refund';
        warning = '<div class="m-warning none">⛔ The refund time is over. If you cancel now, you will lose EGP ' +
          p.total + '. Your money will not come back.</div>';
      }
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="m-title">
        <h2 id="m-title">Cancel this booking?</h2>
        <p class="area">${escapeHtml(pick(b, 'workspace'))} · ${escapeHtml(b.room)}<br>${escapeHtml(b.times.join(', '))}</p>
        <p class="m-left">⏰ <span>${timeLeftText(p.hoursLeft)}</span></p>

        <div class="policy-steps">
          <div class="pstep full ${step === 'full' ? 'now' : ''}">
            <b>100%</b><span>Full refund</span><small>Until ${whenText(p.fullUntil)}</small>
          </div>
          <div class="pstep half ${step === 'half' ? 'now' : ''}">
            <b>50%</b><span>Half refund</span><small>Until ${whenText(p.halfUntil)}</small>
          </div>
          <div class="pstep none ${step === 'none' ? 'now' : ''}">
            <b>0%</b><span>No refund</span><small>After that</small>
          </div>
        </div>

        ${amountBox}
        ${warning}

        <div class="m-actions">
          <button class="book-btn" type="button" data-keep>Keep my booking</button>
          <button class="reject-btn" type="button" data-go>${goLabel}</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.querySelector('[data-keep]').focus();

    function close(answer) {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(answer);
    }

    function onKey(event) {
      if (event.key === 'Escape') close(false);   // Esc = keep the booking
    }
    document.addEventListener('keydown', onKey);

    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop || event.target.closest('[data-keep]')) close(false);
      if (event.target.closest('[data-go]')) close(true);
    });
  });
}

list.addEventListener('click', function (event) {
  const button = event.target.closest('button[data-id]');
  if (!button) return;

  const id = button.dataset.id;
  const booking = allBookings.find(function (x) {
    return String(x.id) === id;
  });

  // 1) Ask the server how much the customer will get back (it calculates it, not the page)
  fetch('/api/bookings/' + id + '/cancel-preview')
    .then(function (response) {
      return response.json();
    })
    .then(function (preview) {
      if (preview.error) {
        alert(preview.error);
        return null;
      }

      // 2) Show the cancel screen and wait for the answer
      return askToCancel(booking, preview);
    })
    .then(function (yes) {
      if (!yes) return;

      // 3) Cancel
      fetch('/api/bookings/' + id + '/cancel', { method: 'POST' })
        .then(function (response) {
          return response.json();
        })
        .then(function (data) {
          if (data.error) {
            alert(data.error);
          } else if (data.amount > 0) {
            alert('Booking cancelled. EGP ' + data.amount + ' will be refunded to you.');
          } else {
            alert('Booking cancelled.');
          }
          loadBookings();
        });
    });
});

document.getElementById('logout-link').addEventListener('click', function (event) {
  event.preventDefault();
  fetch('/api/logout', { method: 'POST' }).then(function () {
    window.location.href = 'index.html';
  });
});

loadBookings();