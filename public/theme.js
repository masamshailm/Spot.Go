// Runs in the <head>, BEFORE the page is drawn, so the page does not flash
// in the wrong colors. It reads the saved choice and puts it on <html>:
//   <html data-theme="dark" data-accent="teal">
// Mystyle.css uses these attributes to pick the colors.
(function () {
  let theme = null;
  let accent = null;

  try {
    theme = localStorage.getItem('spotgo-theme');
    accent = localStorage.getItem('spotgo-accent');
  } catch (e) {
    // the browser blocked storage: use the defaults
  }

  // No choice yet? Follow the device setting (dark mode on the phone or computer)
  if (!theme) {
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    theme = prefersDark ? 'dark' : 'light';
  }

  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-accent', accent || 'purple');
})();

// ---------- One login per tab ----------
// The login token is kept in sessionStorage. Every browser tab has its own
// sessionStorage, so each tab can be logged in as a different person.
function getAuthToken() {
  try {
    return sessionStorage.getItem('spotgo-token');
  } catch (e) {
    return null;
  }
}

function setAuthToken(token) {
  try {
    if (token) {
      sessionStorage.setItem('spotgo-token', token);
    } else {
      sessionStorage.removeItem('spotgo-token');
    }
  } catch (e) {
    // the browser blocked storage; the user will need to log in again
  }
}

// We wrap the browser's fetch() so EVERY request to our server carries the token
// in the "X-Auth-Token" header. The pages do not need to change.
(function () {
  const originalFetch = window.fetch;

  window.fetch = function (url, options) {
    options = options || {};
    const headers = new Headers(options.headers || {});
    const token = getAuthToken();
    if (token) {
      headers.set('X-Auth-Token', token);
    }
    options.headers = headers;

    const request = originalFetch.call(window, url, options);

    // After logging out, forget the token of this tab
    if (String(url).indexOf('/api/logout') !== -1) {
      request.then(function () {
        setAuthToken(null);
      });
    }

    return request;
  };
})();
