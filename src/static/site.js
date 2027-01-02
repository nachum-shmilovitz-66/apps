// Progressive enhancement only: every page works without this script.
// 1. App page: picks the download for the visitor's system and shows it as the big button.
// 2. Home page: platform filter.
// 3. Share button: the system's share window on a phone or tablet, a copied link on a computer.
(function () {
  'use strict';

  // Hebrew for what this script writes; pages under /he/ have lang="he".
  var HE = {
    'Download for {system}': 'הורדה ל-{system}',
    'Other systems': 'מערכות אחרות',
    'Get it for iPhone or iPad': 'לאייפון ולאייפד',
    'In testing on TestFlight': 'בבדיקה ב-TestFlight',
    'See downloads': 'לכל ההורדות',
    'Available for {systems}': 'זמינה ל-{systems}',
    'Link copied': 'הקישור הועתק',
    'Copy the address above': 'אפשר להעתיק את הכתובת מלמעלה',
  };
  function t(text, values) {
    var out = (document.documentElement.lang === 'he' && HE[text]) || text;
    return out.replace(/\{(\w+)\}/g, function (all, name) { return values[name]; });
  }

  var LABELS = { macos: 'macOS', windows: 'Windows', linux: 'Linux', android: 'Android', ios: 'iOS', visualstudio: 'Visual Studio' };

  function detect() {
    var ua = navigator.userAgent || '';
    var data = navigator.userAgentData;
    var platform = (data && data.platform) || navigator.platform || '';
    var os = null;
    if (/android/i.test(ua)) os = 'android';
    else if (/iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) os = 'ios';
    else if (/mac/i.test(platform) || /Macintosh/.test(ua)) os = 'macos';
    else if (/win/i.test(platform) || /Windows/.test(ua)) os = 'windows';
    else if (/linux|x11/i.test(platform) || /Linux|X11/.test(ua)) os = 'linux';
    var arch = /arm64|aarch64|armv8/i.test(ua) ? 'arm64' : 'x64';
    return { os: os, arch: arch };
  }

  // Lower is better.
  var KIND_RANK = { pkg: 0, dmg: 1, exe: 0, msi: 1, zip: 2, deb: 0, appimage: 1, rpm: 2, tar: 3, apk: 0, vsix: 0 };

  function pick(rows, sys) {
    var want = sys.os;
    var candidates = rows.filter(function (r) { return r.dataset.platform === want; });
    // A Visual Studio extension is what a Windows visitor wants when the app has no Windows installer.
    if (!candidates.length && want === 'windows') {
      candidates = rows.filter(function (r) { return r.dataset.platform === 'visualstudio'; });
    }
    if (!candidates.length) return null;
    function score(r) {
      var a = r.dataset.arch;
      var archScore = !a || a === 'universal' || a === sys.arch ? 0 : 10;
      return archScore + (KIND_RANK[r.dataset.kind] || 5);
    }
    // Stable: keeps page order (newest Visual Studio first) among equal scores.
    return candidates.slice().sort(function (x, y) { return score(x) - score(y); })[0];
  }

  function setupPrimary(sys) {
    var box = document.querySelector('[data-primary]');
    if (!box) return;
    var rows = Array.prototype.slice.call(document.querySelectorAll('#download .row[data-platform]'));
    var best = pick(rows, sys);
    var platforms = [];
    rows.forEach(function (r) {
      var p = LABELS[r.dataset.platform];
      if (p && platforms.indexOf(p) < 0) platforms.push(p);
    });
    var link = box.querySelector('a');
    var note = document.createElement('span');
    note.className = 'primary-note';
    if (best) {
      var a = best.querySelector('a.button');
      link.href = a.href;
      link.querySelector('span').textContent = t('Download for {system}', { system: LABELS[best.dataset.platform] });
      note.textContent = best.dataset.label + (best.dataset.size ? ' · ' + best.dataset.size : '');
      best.classList.add('recommended');
      box.appendChild(note);
      var other = document.createElement('a');
      other.href = '#download';
      other.className = 'primary-note';
      other.textContent = t('Other systems');
      box.appendChild(other);
    } else if (sys.os === 'ios' && document.querySelector('#download .testflight')) {
      link.querySelector('span').textContent = t('Get it for iPhone or iPad');
      note.textContent = t('In testing on TestFlight');
      box.appendChild(note);
    } else {
      link.querySelector('span').textContent = t('See downloads');
      note.textContent = t('Available for {systems}', { systems: platforms.join(', ') });
      box.appendChild(note);
    }
  }

  function setupFilters() {
    var bar = document.querySelector('[data-filters]');
    if (!bar) return;
    var buttons = Array.prototype.slice.call(bar.querySelectorAll('button'));
    var cards = Array.prototype.slice.call(document.querySelectorAll('.app-card'));
    var groups = Array.prototype.slice.call(document.querySelectorAll('[data-group]'));
    var empty = document.querySelector('[data-empty]');
    function apply(filter) {
      var shown = 0;
      cards.forEach(function (c) {
        var ok = filter === 'all' || (' ' + c.dataset.platforms + ' ').indexOf(' ' + filter + ' ') >= 0;
        c.hidden = !ok;
        if (ok) shown++;
      });
      groups.forEach(function (g) { g.hidden = !g.querySelector('.app-card:not([hidden])'); });
      buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.filter === filter)); });
      if (empty) empty.hidden = shown > 0;
    }
    buttons.forEach(function (b) {
      b.addEventListener('click', function () { apply(b.dataset.filter); });
    });
    bar.hidden = false;
  }

  // "Problem installing?" and the TestFlight note link here with the app and topic to choose.
  function setupFeedback() {
    var form = document.querySelector('[data-feedback]');
    if (!form || !window.URLSearchParams) return;
    var asked = new URLSearchParams(location.search);
    ['app', 'topic'].forEach(function (name) {
      var select = form.elements[name];
      for (var i = 0; i < select.options.length; i++) {
        if (select.options[i].value && select.options[i].value === asked.get(name)) select.selectedIndex = i;
      }
    });
    // A second click (or Space) on the chosen answer clears it.
    var chosen = form.querySelector('input[name=impact]:checked');
    Array.prototype.forEach.call(form.querySelectorAll('input[name=impact]'), function (radio) {
      radio.addEventListener('click', function () {
        if (chosen === radio) { radio.checked = false; chosen = null; } else chosen = radio;
      });
      radio.addEventListener('keydown', function (e) {
        if (e.key === ' ' && radio.checked) { e.preventDefault(); radio.checked = false; chosen = null; }
      });
    });
  }

  function setupShare() {
    var box = document.querySelector('[data-share]');
    var canonical = document.querySelector('link[rel=canonical]');
    if (!box || !canonical) return;
    var note = document.querySelector('.share-note');
    var url = canonical.href;
    var timer;
    function say(text) {
      note.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(function () { note.textContent = ''; }, 4000);
    }
    function copy() {
      var failed = function () { say(t('Copy the address above')); };
      if (!navigator.clipboard) return failed();
      navigator.clipboard.writeText(url).then(function () { say(t('Link copied')); }, failed);
    }
    box.addEventListener('click', function () {
      if (!navigator.share || !window.matchMedia('(pointer: coarse)').matches) return copy();
      navigator.share({ title: box.dataset.share, url: url }).catch(function (e) {
        // Closing the share window is not an error.
        if (!e || e.name !== 'AbortError') copy();
      });
    });
    box.hidden = false;
  }

  function start() {
    var sys = detect();
    var data = navigator.userAgentData;
    if (sys.os === 'windows' && data && data.getHighEntropyValues) {
      data.getHighEntropyValues(['architecture']).then(function (v) {
        if (v.architecture === 'arm') sys.arch = 'arm64';
        setupPrimary(sys);
      }, function () { setupPrimary(sys); });
    } else {
      setupPrimary(sys);
    }
    setupFilters();
    setupFeedback();
    setupShare();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
