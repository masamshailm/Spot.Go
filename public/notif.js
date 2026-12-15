// Adds a "Notifications" link with the number of unread notifications
// to the side bar of the dashboard pages (user and manager).
(function () {
  const sideBar = document.querySelector('.dash-side');
  if (!sideBar) return;

  const link = document.createElement('a');
  link.className = 'side-link';
  link.href = 'notifications.html';
  link.innerHTML =
    '<svg class="side-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6"/>' +
    '<path d="M9 17v1a3 3 0 0 0 6 0v-1"/></svg> ' +
    'Notifications <span class="bell-count" id="side-bell-count"></span>';

  // Put it just before the language button (or before "Log out")
  const before = sideBar.querySelector('.lang-btn') || sideBar.querySelector('.logout');
  sideBar.insertBefore(link, before);

  fetch('/api/my/notifications')
    .then(function (response) {
      if (response.status !== 200) return null;
      return response.json();
    })
    .then(function (data) {
      if (data && data.unread > 0) {
        document.getElementById('side-bell-count').textContent = data.unread;
      }
    });
})();
