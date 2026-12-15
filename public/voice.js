// ---------- Voice and accessibility (for people with special needs) ----------
// 1) speakText(): reads text aloud with the browser's built-in voice (Web Speech API),
//    in Arabic or English depending on the language of the page.
// 2) A round accessibility button on every page: read the page aloud, stop, and larger text.
// 3) Voice search: a microphone in the home page search box. The user speaks, and the
//    words are written in the box and searched (works in Chrome and Edge).
// Nothing is recorded or sent to our server; the browser does the speech work.

const canSpeak = 'speechSynthesis' in window;
let speakingButton = null;

function speechLang() {
  return LANG === 'ar' ? 'ar-EG' : 'en-US';
}

function isSpeaking() {
  return canSpeak && (window.speechSynthesis.speaking || window.speechSynthesis.pending);
}

function stopSpeaking() {
  if (!canSpeak) return;
  window.speechSynthesis.cancel();
  if (speakingButton) speakingButton.classList.remove('speaking');
  speakingButton = null;
}

// Long text is read sentence by sentence (some browsers stop reading very long text)
function speakText(text, button) {
  if (!canSpeak) {
    showToast('Your browser cannot read text aloud.', 'error');
    return;
  }
  stopSpeaking();

  const lang = speechLang();
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(function (v) { return v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2)); });
  if (voices.length > 0 && !voice && LANG === 'ar') {
    showToast('No Arabic voice is installed on this device, so the reading may not be clear.', 'info');
  }

  const sentences = String(text).replace(/\s+/g, ' ').split(/(?<=[.!?؟·])\s+/).filter(function (s) {
    return s.trim().length > 0;
  });

  speakingButton = button || null;
  if (speakingButton) speakingButton.classList.add('speaking');

  sentences.forEach(function (sentence, i) {
    const u = new SpeechSynthesisUtterance(sentence);
    u.lang = lang;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    if (i === sentences.length - 1) {
      u.onend = function () {
        if (speakingButton) speakingButton.classList.remove('speaking');
        speakingButton = null;
      };
    }
    window.speechSynthesis.speak(u);
  });
}

// Stop reading when the user leaves the page
window.addEventListener('pagehide', stopSpeaking);

// ---------- Larger text (saved in the browser) ----------
function setBigText(on) {
  document.documentElement.classList.toggle('big-text', on);
  try { localStorage.setItem('spotgo-big-text', on ? '1' : '0'); } catch (e) { /* storage blocked */ }
}
try { setBigText(localStorage.getItem('spotgo-big-text') === '1'); } catch (e) { /* storage blocked */ }

// ---------- The accessibility button ----------
function addAccessibilityButton() {
  const wrap = document.createElement('div');
  wrap.className = 'a11y-wrap';
  wrap.innerHTML =
    '<div class="a11y-panel" id="a11y-panel" hidden>' +
      '<b>Accessibility</b>' +
      '<button type="button" data-a11y="read">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>' +
        '<span>Read this page aloud</span></button>' +
      '<button type="button" data-a11y="stop">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>' +
        '<span>Stop reading</span></button>' +
      '<button type="button" data-a11y="big">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18 9 6l5 12M5.8 14h6.4M15 18l3-7 3 7M15.8 16h4.4"/></svg>' +
        '<span>Larger text</span></button>' +
    '</div>' +
    '<button type="button" class="a11y-btn" aria-label="Accessibility" aria-expanded="false">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4.5" r="1.8"/><path d="M5 8.5c2.3.7 4.6 1 7 1s4.7-.3 7-1M12 9.5v4.5M12 14l-3 6M12 14l3 6"/></svg>' +
    '</button>';
  document.body.appendChild(wrap);

  const panel = wrap.querySelector('.a11y-panel');
  const button = wrap.querySelector('.a11y-btn');
  const bigButton = wrap.querySelector('[data-a11y="big"]');
  bigButton.classList.toggle('on', document.documentElement.classList.contains('big-text'));

  button.addEventListener('click', function (event) {
    event.stopPropagation();
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  });
  document.addEventListener('click', function (event) {
    if (!wrap.contains(event.target)) {
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }
  });

  panel.addEventListener('click', function (event) {
    const action = event.target.closest('button[data-a11y]');
    if (!action) return;
    if (action.dataset.a11y === 'read') {
      // The main part of the page (without the menus), already in the chosen language
      const main = document.querySelector('main') || document.querySelector('.dash-main') || document.body;
      speakText(main.innerText.slice(0, 4000), button);
    }
    if (action.dataset.a11y === 'stop') {
      stopSpeaking();
    }
    if (action.dataset.a11y === 'big') {
      const on = !document.documentElement.classList.contains('big-text');
      setBigText(on);
      action.classList.toggle('on', on);
    }
  });
}

addAccessibilityButton();

// ---------- Voice search (home page) ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const voiceSearchInput = document.getElementById('search-input');

if (Recognition && voiceSearchInput) {
  const mic = document.createElement('button');
  mic.type = 'button';
  mic.className = 'mic-btn';
  mic.setAttribute('aria-label', 'Search by voice');
  mic.title = 'Search by voice';
  mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  voiceSearchInput.insertAdjacentElement('afterend', mic);

  let listening = null;
  mic.addEventListener('click', function () {
    if (listening) {
      listening.stop();
      return;
    }
    const r = new Recognition();
    r.lang = speechLang();
    r.interimResults = false;
    r.maxAlternatives = 1;
    listening = r;
    mic.classList.add('listening');
    showToast('Listening... say the area or the workspace name.', 'info');

    r.onresult = function (event) {
      voiceSearchInput.value = event.results[0][0].transcript;
      const searchButton = document.getElementById('search-btn');
      if (searchButton) searchButton.click();
    };
    r.onerror = function (event) {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showToast('Please allow the microphone to search by voice.', 'error');
      } else if (event.error === 'no-speech') {
        showToast('We did not hear anything. Please try again.', 'error');
      } else {
        showToast('Voice search is not available right now.', 'error');
      }
    };
    r.onend = function () {
      mic.classList.remove('listening');
      listening = null;
    };
    r.start();
  });
}
