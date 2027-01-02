// Light and dark mode. Runs in the head, before the page is drawn, so a saved choice doesn't flash the other colors.
// Without a choice the page follows the system. Choosing what the system already uses forgets the choice.
(function () {
  'use strict';

  var KEY = 'theme';
  var root = document.documentElement;
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  var metas = document.querySelectorAll('meta[name=theme-color]');
  var COLORS = { light: metas[0].content, dark: metas[1].content };
  var choice = read();
  var button = null;

  function read() {
    try {
      var saved = localStorage.getItem(KEY);
      return saved === 'light' || saved === 'dark' ? saved : null;
    } catch (e) { return null; } // storage is blocked: the choice lasts for this page only
  }

  function save() {
    try {
      if (choice) localStorage.setItem(KEY, choice);
      else localStorage.removeItem(KEY);
    } catch (e) { /* see read() */ }
  }

  function systemTheme() { return system.matches ? 'dark' : 'light'; }

  function show() {
    var now = choice || systemTheme();
    if (choice) root.dataset.theme = choice;
    else delete root.dataset.theme;
    metas[0].content = COLORS[choice || 'light'];
    metas[1].content = COLORS[choice || 'dark'];
    if (!button) return;
    var label = now === 'dark' ? button.dataset.toLight : button.dataset.toDark;
    button.dataset.now = now;
    button.title = label;
    button.setAttribute('aria-label', label);
  }

  function start() {
    button = document.querySelector('[data-theme-switch]');
    if (!button) return;
    button.addEventListener('click', function () {
      var next = (choice || systemTheme()) === 'dark' ? 'light' : 'dark';
      choice = next === systemTheme() ? null : next;
      save();
      show();
    });
    button.hidden = false;
    show();
  }

  show();
  if (system.addEventListener) system.addEventListener('change', show);
  window.addEventListener('storage', function (e) {
    if (e.key === KEY || e.key === null) { choice = read(); show(); }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
