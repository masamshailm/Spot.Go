// Home page extras:
// 1) Counters in the hero that count up from 0 (workspaces, areas, rooms, bookings)
// 2) Space-type tiles with photos: a click shows only that kind of room
// 3) "How SpotGo works": the steps of each scenario (student, owner, admin)

// ---------- 1) Counters ----------
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function countUp(element, target) {
  const locale = dateLocale();
  if (reduceMotion || target === 0) {
    element.textContent = target.toLocaleString(locale);
    return;
  }
  const start = performance.now();
  const duration = 1200;
  function step(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);          // fast at first, slow at the end
    element.textContent = Math.round(target * eased).toLocaleString(locale);
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

fetch('/api/stats')
  .then(function (response) { return response.json(); })
  .then(function (stats) {
    document.querySelectorAll('[data-count]').forEach(function (el) {
      countUp(el, Number(stats[el.dataset.count]) || 0);
    });
  });

// ---------- 2) Space-type tiles ----------
document.querySelector('.type-tiles').addEventListener('click', function (event) {
  const tile = event.target.closest('button[data-type]');
  if (!tile) return;
  typeFilter.value = tile.dataset.type;      // the "All room types" list in the search box (script.js)
  searchWorkspaces();
  document.querySelector('.popular').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
});

// ---------- 3) How SpotGo works ----------
const howTabs = document.querySelectorAll('[data-how]');

howTabs.forEach(function (tab) {
  tab.addEventListener('click', function () {
    const name = tab.dataset.how;
    howTabs.forEach(function (t) {
      t.classList.toggle('active', t === tab);
      t.setAttribute('aria-selected', String(t === tab));
    });
    document.querySelectorAll('[data-how-panel]').forEach(function (panel) {
      panel.hidden = panel.dataset.howPanel !== name;
    });
    document.querySelectorAll('[data-how-cta]').forEach(function (link) {
      link.hidden = link.dataset.howCta !== name;
    });
  });
});

// "Start searching" goes back up to the search box
document.querySelector('[data-how-cta="student"]').addEventListener('click', function (event) {
  event.preventDefault();
  searchInput.focus();
  document.querySelector('.hero').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
});

// The steps appear one after another when the section scrolls into view
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });
  document.querySelectorAll('.how-it-works, .space-types').forEach(function (el) { observer.observe(el); });
} else {
  document.querySelectorAll('.how-it-works, .space-types').forEach(function (el) { el.classList.add('in-view'); });
}
