// Small UI helpers shared by all pages:
// 1) Toasts: small messages that slide in from the corner (they replace alert()).
// 2) celebrate(): a small burst of colored dots, for happy moments.
// 3) The greeting on the home page ("Good evening, Masa").

// ---------- 1) Toasts ----------
const toastBox = document.createElement('div');
toastBox.className = 'toast-box';
toastBox.setAttribute('aria-live', 'polite');   // screen readers read new messages
document.body.appendChild(toastBox);

// type: 'ok' (green), 'error' (red), or 'info' (purple)
function showToast(message, type) {
  const toast = document.createElement('div');
  toast.className = 'toast ' + (type || 'info');
  toast.textContent = translateText(String(message));
  toastBox.appendChild(toast);

  // Hide it after 4 seconds (the CSS animation slides it out first)
  setTimeout(function () {
    toast.classList.add('leaving');
    setTimeout(function () {
      toast.remove();
    }, 400);
  }, 4000);
}

// alert() now shows a toast instead of the browser's grey box.
// Messages that look like problems are shown in red.
window.alert = function (message) {
  const text = String(message);
  const looksBad = /cannot|can't|not |error|please|sorry|full|already|failed|wrong/i.test(text);
  showToast(text, looksBad ? 'error' : 'ok');
};

// ---------- Payment methods and social media icons (used by several pages) ----------
const SVG = function (inner) {
  return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
};
// online = paid before the visit (the customer uploads the receipt); otherwise paid on arrival
const PAYMENT_LABELS = {
  cash: { label: 'Cash at the workspace', online: false,
    icon: SVG('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>') },
  card_on_site: { label: 'Card at the workspace', online: false,
    icon: SVG('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>') },
  instapay: { label: 'InstaPay', online: true,
    icon: SVG('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>') },
  vodafone_cash: { label: 'Vodafone Cash', online: true,
    icon: SVG('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>') },
  bank_transfer: { label: 'Bank transfer', online: true,
    icon: SVG('<path d="M3 10h18L12 4zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>') }
};

const SOCIAL_ICONS = {
  instagram: SVG('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>'),
  facebook: SVG('<path d="M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15z"/>'),
  tiktok: SVG('<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.5 2.6 2.4 4.5 5 5"/>'),
  whatsapp: SVG('<path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2z"/>'),
  website: SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>')
};

// ---------- 2) Celebration ----------
// Shoots small colored dots out of an element (for example a button)
function celebrate(element) {
  const colors = ['#5B3FD9', '#1D9E75', '#EF9F27', '#D4537E', '#7F77DD'];
  const rect = element.getBoundingClientRect();

  for (let i = 0; i < 18; i++) {
    const dot = document.createElement('span');
    dot.className = 'confetti';
    const angle = Math.PI * 2 * i / 18;
    const distance = 50 + Math.random() * 40;
    dot.style.left = (rect.left + rect.width / 2 + window.scrollX) + 'px';
    dot.style.top = (rect.top + rect.height / 2 + window.scrollY) + 'px';
    dot.style.background = colors[i % colors.length];
    // --x and --y tell the CSS animation where each dot flies to
    dot.style.setProperty('--x', Math.round(Math.cos(angle) * distance) + 'px');
    dot.style.setProperty('--y', Math.round(Math.sin(angle) * distance) + 'px');
    document.body.appendChild(dot);
    setTimeout(function () {
      dot.remove();
    }, 900);
  }
}

// ---------- 4) Theme picker (light / dark and the accent color) ----------
// A round button next to the language button opens a small panel.
const ACCENTS = {
  purple: '#5B3FD9',
  teal: '#0F8A6B',
  blue: '#2563EB',
  coral: '#E0533A'
};

function saveSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    // the browser blocked storage; the choice will not be remembered
  }
}

const SUN_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function addThemePicker() {
  const wrap = document.createElement('div');
  wrap.className = 'theme-wrap';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-btn';
  button.setAttribute('aria-label', 'Theme');

  const panel = document.createElement('div');
  panel.className = 'theme-panel';
  panel.hidden = true;

  let dots = '';
  for (const name in ACCENTS) {
    dots += '<button type="button" class="accent-dot" data-accent="' + name + '" style="background:' +
      ACCENTS[name] + '" aria-label="' + name + '"></button>';
  }
  panel.innerHTML =
    '<div class="theme-row"><span>Mode</span>' +
    '<button type="button" class="mode-btn" data-mode="light">' + SUN_ICON + ' Light</button>' +
    '<button type="button" class="mode-btn" data-mode="dark">' + MOON_ICON + ' Dark</button></div>' +
    '<div class="theme-row"><span>Color</span>' + dots + '</div>';

  // Show which mode and color are chosen now
  function refresh() {
    const mode = document.documentElement.getAttribute('data-theme');
    const accent = document.documentElement.getAttribute('data-accent');
    button.innerHTML = mode === 'dark' ? MOON_ICON : SUN_ICON;
    panel.querySelectorAll('.mode-btn').forEach(function (b) {
      b.classList.toggle('on', b.dataset.mode === mode);
    });
    panel.querySelectorAll('.accent-dot').forEach(function (b) {
      b.classList.toggle('on', b.dataset.accent === accent);
    });
  }

  button.addEventListener('click', function (event) {
    event.stopPropagation();
    panel.hidden = !panel.hidden;
  });

  panel.addEventListener('click', function (event) {
    event.stopPropagation();
    const mode = event.target.closest('.mode-btn');
    const dot = event.target.closest('.accent-dot');
    if (mode) {
      document.documentElement.setAttribute('data-theme', mode.dataset.mode);
      saveSetting('spotgo-theme', mode.dataset.mode);
    }
    if (dot) {
      document.documentElement.setAttribute('data-accent', dot.dataset.accent);
      saveSetting('spotgo-accent', dot.dataset.accent);
    }
    refresh();
  });

  // Clicking anywhere else closes the panel
  document.addEventListener('click', function () {
    panel.hidden = true;
  });

  wrap.appendChild(button);
  wrap.appendChild(panel);

  // Put it in the top bar, or in the side bar of the dashboard pages
  const navLinks = document.querySelector('nav .links');
  const sideBar = document.querySelector('.dash-side');
  if (navLinks) {
    navLinks.appendChild(wrap);
  } else if (sideBar) {
    sideBar.insertBefore(wrap, sideBar.querySelector('.logout'));
  }

  refresh();
}

addThemePicker();

// ---------- 5) Live notifications (sound + popup) ----------
// Every 15 seconds we ask the server: "any new notifications?"
// If yes: a short "ding" sound, a toast with the message, and the bell number goes up.
// Examples: someone books -> the manager hears it. The manager accepts/rejects -> the customer hears it.
const NOTIF_CHECK_EVERY = 15 * 1000;
let audioContext = null;

// Browsers only allow sound AFTER the user clicks or types on the page once.
// So on the first click/key we prepare the sound player.
function unlockSound() {
  try {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    audioContext.resume();
  } catch (e) {
    // this browser has no sound support
  }

  // Also ask (once) if we may show notifications outside the browser (Windows / phone)
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}
document.addEventListener('click', unlockSound, { once: true });
document.addEventListener('keydown', unlockSound, { once: true });

// "Ding-ding": two short notes made by the browser (no sound file needed)
function playDing() {
  if (!audioContext) return;
  const notes = [880, 1320];   // the 2 notes (in Hz)
  for (let i = 0; i < notes.length; i++) {
    const start = audioContext.currentTime + i * 0.15;
    const osc = audioContext.createOscillator();
    const volume = audioContext.createGain();
    osc.frequency.value = notes[i];
    volume.gain.setValueAtTime(0.25, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.4);   // fades out
    osc.connect(volume);
    volume.connect(audioContext.destination);
    osc.start(start);
    osc.stop(start + 0.4);
  }
}

function showBellCount(unread) {
  const ids = ['bell-count', 'side-bell-count'];
  for (let i = 0; i < ids.length; i++) {
    const el = document.getElementById(ids[i]);
    if (el) el.textContent = unread > 0 ? unread : '';
  }
}

function checkNotifications() {
  if (!getAuthToken()) return;   // not logged in in this tab

  fetch('/api/my/notifications')
    .then(function (response) {
      if (response.status !== 200) return null;
      return response.json();
    })
    .then(function (data) {
      if (!data || !data.notifications) return;
      showBellCount(data.unread);

      // The newest notification we already know about (kept per tab).
      // 0 = this person has no notifications at all yet.
      const newestId = data.notifications.length > 0 ? data.notifications[0].id : 0;
      const saved = sessionStorage.getItem('spotgo-last-notif');
      sessionStorage.setItem('spotgo-last-notif', newestId);

      // First check in this tab: just remember, do not ring for old ones
      if (saved === null) return;
      const lastSeen = Number(saved);
      if (newestId <= lastSeen) return;

      // The new ones (the list is newest first)
      const fresh = data.notifications.filter(function (n) {
        return n.id > lastSeen && !n.is_read;
      });
      if (fresh.length === 0) return;

      playDing();

      // On the bookings pages (manager.html and my-bookings.html), reload the list
      // so the new booking / the new status shows without pressing Refresh
      if (typeof loadBookings === 'function') {
        loadBookings();
      }

      for (let i = fresh.length - 1; i >= 0; i--) {
        const text = pick(fresh[i], 'message');
        showToast(text, 'info');

        // Outside the browser too, if the user allowed it and is on another tab/window
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
          const popup = new Notification('SpotGo', { body: text });
          const link = fresh[i].link;
          popup.onclick = function () {
            window.focus();
            if (link) window.location.href = link;
          };
        }
      }
    })
    .catch(function () {
      // no internet for a moment: try again next time
    });
}

checkNotifications();
setInterval(checkNotifications, NOTIF_CHECK_EVERY);

// ---------- 3) Greeting on the home page ----------
const greetingBox = document.getElementById('greeting');

if (greetingBox) {
  const hour = new Date().getHours();
  let greeting = 'Good evening';
  if (hour >= 5 && hour < 12) {
    greeting = 'Good morning';
  } else if (hour >= 12 && hour < 17) {
    greeting = 'Good afternoon';
  }

  fetch('/api/me')
    .then(function (response) {
      return response.json();
    })
    .then(function (user) {
      // First name only: "Student Test" -> "Student"
      const name = user ? ', ' + user.name.split(' ')[0] : '';
      greetingBox.textContent = translateText(greeting) + name;
    });
}
