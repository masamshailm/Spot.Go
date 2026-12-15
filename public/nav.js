const authLink = document.getElementById('auth-link');

fetch('/api/me')
  .then(function (response) {
    return response.json();
  })
  .then(function (user) {
    if (!user) {
      return;
    }

    if (user.role === 'user' || user.role === 'manager') {
      const extra = document.createElement('a');

      if (user.role === 'manager') {
        extra.href = 'manager.html';
        extra.textContent = 'Dashboard';
      } else {
        extra.href = 'my-bookings.html';
        extra.textContent = 'My Bookings';
      }

      authLink.parentNode.insertBefore(extra, authLink);
    }

    // The bell: shows how many notifications are not read yet
    const bell = document.createElement('a');
    bell.href = 'notifications.html';
    bell.className = 'bell';
    bell.setAttribute('aria-label', 'Notifications');
    // A line-drawing bell (SVG) that takes the site's color, instead of the yellow emoji
    bell.innerHTML =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6"/>' +
      '<path d="M9 17v1a3 3 0 0 0 6 0v-1"/></svg>' +
      '<span class="bell-count" id="bell-count"></span>';
    authLink.parentNode.insertBefore(bell, authLink);

    fetch('/api/my/notifications')
      .then(function (response) {
        return response.json();
      })
      .then(function (data) {
        if (data.unread > 0) {
          document.getElementById('bell-count').textContent = data.unread;
        }
      });

    authLink.textContent = 'Log out (' + user.name + ')';
    authLink.href = '#';

    authLink.addEventListener('click', function (event) {
      event.preventDefault();

      fetch('/api/logout', { method: 'POST' }).then(function () {
        window.location.href = 'index.html';
      });
    });
  });