git add .const notifList = document.getElementById('notif-list');

fetch('/api/my/notifications')
  .then(function (response) {
    if (response.status === 401) {
      window.location.href = 'login.html?next=' + encodeURIComponent('/notifications.html');
      return null;
    }
    return response.json();
  })
  .then(function (data) {
    if (!data) return;

    if (data.notifications.length === 0) {
      notifList.innerHTML = '<p class="area">You have no notifications yet.</p>';
      return;
    }

    let html = '';
    for (let i = 0; i < data.notifications.length; i++) {
      const n = data.notifications[i];
      const date = new Date(n.created_at.replace(' ', 'T') + 'Z');
      const when = date.toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

      // New (unread) notifications get a different color
      html += `
        <a class="notif ${n.is_read ? '' : 'unread'}" href="${escapeHtml(n.link || '#')}">
          <div>${escapeHtml(pick(n, 'message'))}</div>
          <div class="area">${when}</div>
        </a>
      `;
    }
    notifList.innerHTML = html;

    // The user opened the page, so mark everything as read (the colors stay until the next visit)
    if (data.unread > 0) {
      fetch('/api/my/notifications/read', { method: 'POST' }).then(function () {
        const count = document.getElementById('bell-count');
        if (count) count.textContent = '';
      });
    }
  });
