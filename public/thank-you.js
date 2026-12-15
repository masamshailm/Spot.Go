const bookingId = new URLSearchParams(window.location.search).get('booking');
const ticket = document.getElementById('ticket');

function prettyDate(text) {
  const date = new Date(text + 'T00:00:00');
  return date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

// One line of the ticket: a label on one side and the value on the other
function row(label, value) {
  return '<div class="ticket-row"><span>' + label + '</span><b>' + value + '</b></div>';
}

// "Hi, Student!" in the title
fetch('/api/me')
  .then(function (response) {
    return response.json();
  })
  .then(function (user) {
    if (user) {
      // "Thank you, Student!" (first name only)
      const comma = LANG === 'ar' ? '، ' : ', ';   // Arabic uses its own comma
      document.getElementById('thanks-title').textContent =
        translateText('Thank you') + comma + user.name.split(' ')[0] + '!';
    }
  });

fetch('/api/bookings/' + bookingId)
  .then(function (response) {
    if (response.status === 401) {
      window.location.href = 'login.html?next=' + encodeURIComponent('/thank-you.html?booking=' + bookingId);
      return null;
    }
    return response.json();
  })
  .then(function (b) {
    if (!b) return;

    if (b.error) {
      ticket.innerHTML = '<p class="area">' + escapeHtml(b.error) + '</p>';
      return;
    }

    // The times are like "2026-11-14 · 10:00 - 11:00". Group them: one date, then its hours.
    const date = b.times.length > 0 ? b.times[0].split(' · ')[0] : '';
    const hours = b.times.map(function (t) {
      return t.split(' · ')[1];
    });

    let addons = '';
    if (b.addons.length > 0) {
      addons = b.addons.map(function (a) {
        return escapeHtml(pick(a, 'name'));
      }).join(', ');
    }

    let html = '<div class="ticket-head">' +
      '<img src="' + escapeHtml(b.image) + '" alt="">' +
      '<div><b>' + escapeHtml(pick(b, 'workspace')) + '</b><div class="area">' + escapeHtml(b.room) + '</div></div>' +
      '</div>';
    html += row('Booking number', '#' + b.id);
    html += row('Date', escapeHtml(prettyDate(date)));
    html += row('Time', escapeHtml(hours.join(', ')));
    if (addons) {
      html += row('Add-ons', addons);
    }
    html += row('Total', 'EGP ' + b.total_price);
    html += row('Address', escapeHtml(pick(b, 'address') || ''));
    html += row('Workspace phone', escapeHtml(b.workspace_phone || ''));

    ticket.innerHTML = html;

    document.getElementById('thanks-policy').textContent = refundPolicyText(b.cancel_hours);

    // If the manager already confirmed it, show the next step as done
    if (b.status === 'confirmed') {
      const status = document.getElementById('thanks-status');
      status.textContent = 'confirmed';
      status.className = 'status status-confirmed';
      document.getElementById('step-confirm').className = 'done';
      document.getElementById('step-enjoy').className = 'current';
    } else if (b.status === 'rejected' || b.status === 'cancelled') {
      const status = document.getElementById('thanks-status');
      status.textContent = b.status;
      status.className = 'status status-rejected';
    }

    // A small celebration when the page opens
    setTimeout(function () {
      celebrate(document.querySelector('.check-anim'));
    }, 600);
  });
