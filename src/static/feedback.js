// /feedback/ only. Sends the form without leaving the page, and keeps a report that couldn't be sent in this browser, to
// send it later while the page is open (rules: Beacon repo, docs/cloud.md, "Sending later"). Without this script the form
// still works as a plain form.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const STEPS = [MINUTE, 5 * MINUTE, 30 * MINUTE, 3 * HOUR, 6 * HOUR]; // then every 6 hours
export const KEEP = 14 * 24 * HOUR;
export const MAX_KEPT = 5;
export const MAX_TRIES = 10; // tries that reached a server
const ONLINE_PAUSE = 10 * MINUTE;
const STORE = 'feedback-outbox';
const TIMEOUT = 20_000;

// Hebrew for what this script writes. The kept reports hold the English text, which is translated when it is shown.
const HEBREW = globalThis.document?.documentElement?.lang === 'he';
export const HE = {
  'Your saved message was sent.': 'ההודעה השמורה נשלחה.',
  'Written {time}. {note}': 'נכתבה ב-{time}. {note}',
  'Copy text': 'העתקת הטקסט',
  Copied: 'הועתק',
  'Not copied': 'לא הועתק',
  'Waiting to be sent.': 'מחכה לשליחה.',
  'Send now': 'שליחה עכשיו',
  Delete: 'מחיקה',
  'Too old to send, and no longer kept. Copy it if you still need it.': 'ישנה מדי לשליחה, וכבר לא נשמרת. אפשר להעתיק אותה אם היא עוד נחוצה.',
  'Sending…': 'שולח…',
  'It was not sent. {reason}': 'ההודעה לא נשלחה. {reason}',
  "Saved. It will be sent when you're online, while this page is open.": 'נשמרה. היא תישלח כשיהיה חיבור לאינטרנט, כל עוד הדף הזה פתוח.',
  'It could not be sent right now. Saved: it will be tried again while this page is open.': 'אי אפשר לשלוח כרגע. ההודעה נשמרה, והאתר ינסה שוב כל עוד הדף הזה פתוח.',
  'It was not sent, and {n} messages are already waiting. Your text is still here: delete one below, or try again later.': 'ההודעה לא נשלחה, וכבר מחכות {n} הודעות. הטקסט עדיין כאן: אפשר למחוק אחת מהן למטה, או לנסות שוב מאוחר יותר.',
  'It was not sent, and this browser does not let the page save it. Your text is still here: try again later.': 'ההודעה לא נשלחה, והדפדפן לא מאפשר לדף לשמור אותה. הטקסט עדיין כאן: אפשר לנסות שוב מאוחר יותר.',
  'It was refused.': 'ההודעה נדחתה.',
  'It could not be sent after {n} tries.': 'השליחה לא הצליחה אחרי {n} ניסיונות.',
  // From the server (functions/api/feedback.mjs).
  'It could not be accepted. Check the message and the email address.': 'כדאי לבדוק את ההודעה ואת כתובת המייל.',
};

function t(text, values = {}) {
  return ((HEBREW && HE[text]) || text).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
}

/** 32 random hex characters: the report's own id, the same on every try. */
export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** "2026-12-23 14:05 +02:00", in the writer's own time zone. */
export function writtenAt(ms, offset = -new Date(ms).getTimezoneOffset()) {
  const local = new Date(ms + offset * MINUTE).toISOString();
  const two = (n) => String(Math.floor(n)).padStart(2, '0');
  const away = Math.abs(offset);
  return `${local.slice(0, 10)} ${local.slice(11, 16)} ${offset < 0 ? '-' : '+'}${two(away / 60)}:${two(away % 60)}`;
}

/** One try: 'sent', 'final' (refused for good), 'later' (a server answered, but not with a yes) or 'offline'. */
export async function post(report, { late = false, fetch = globalThis.fetch, timeout = TIMEOUT } = {}) {
  const body = new URLSearchParams({ ...report.fields, id: report.id });
  if (late) body.set('written', writtenAt(report.written));
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeout);
  let answer;
  try {
    answer = await fetch('/api/feedback', { method: 'POST', body, headers: { Accept: 'application/json' }, redirect: 'manual', signal: stop.signal });
    const said = await answer.json();
    if (said?.ok === true) return { result: 'sent' };
    if (said?.ok === false && !said.retry) return { result: 'final', message: String(said.message ?? '') };
    return { result: 'later' };
  } catch {
    // An answer that isn't our JSON (an error page, a redirect, a Wi-Fi sign-in page) reached a server; no answer didn't.
    return { result: answer && !stop.signal.aborted ? 'later' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

/** The kept reports. While nothing waits, it holds no timer and no listener. */
export function createOutbox({ storage, send, onChange = () => {}, onSent = () => {}, now = Date.now, random = Math.random,
  setTimer = setTimeout, clearTimer = clearTimeout, isOnline = () => navigator.onLine !== false, events = globalThis }) {
  let timer = null;
  let listening = false;
  let busy = false;
  let lastOnline = -Infinity;
  let quietUntil = -Infinity; // a pause between runs even if the list can't be written any more

  function read() {
    try {
      const list = JSON.parse(storage.getItem(STORE) ?? '[]');
      return Array.isArray(list) ? list.filter((r) => r && typeof r.id === 'string' && r.fields && typeof r.fields.message === 'string' && Number.isFinite(r.written) && Number.isFinite(r.next)) : [];
    } catch { return []; }
  }

  function write(list) {
    try {
      if (list.length) storage.setItem(STORE, JSON.stringify(list));
      else storage.removeItem(STORE);
      return true;
    } catch { return false; } // storage is off or full
  }

  // Always reads again first: another tab, or Delete, may have changed the list during a try.
  function change(id, edit) {
    const list = read();
    const report = list.find((r) => r.id === id);
    if (!report) return;
    edit(report);
    write(list);
  }

  const drop = (id) => write(read().filter((r) => r.id !== id));
  const tooOld = (r) => now() - r.written >= KEEP;
  const waiting = () => read().filter((r) => !r.stopped && !tooOld(r));
  const after = (step) => now() + STEPS[Math.min(step, STEPS.length - 1)] * (0.8 + 0.4 * random());

  function schedule() {
    clearTimer(timer);
    timer = null;
    const list = waiting();
    if (list.length && !listening) events.addEventListener('online', online);
    if (!list.length && listening) events.removeEventListener('online', online);
    listening = list.length > 0;
    if (list.length && !busy && isOnline()) {
      timer = setTimer(run, Math.max(quietUntil, Math.min(...list.map((r) => r.next))) - now());
    }
  }

  function online() {
    const soon = now() + 5000 + 55_000 * random();
    const allowed = now() - lastOnline >= ONLINE_PAUSE;
    for (const r of waiting()) {
      // What came due while offline waits for the same short pause.
      if (r.next <= now() || (allowed && r.last === 'offline' && r.next > soon)) change(r.id, (x) => { x.next = soon; });
    }
    if (allowed) lastOnline = now();
    schedule();
  }

  async function attempt(id) {
    const report = read().find((r) => r.id === id);
    if (!report) return;
    const { result, message } = await send(report);
    if (result === 'sent') {
      drop(id);
      onSent();
      return;
    }
    change(id, (r) => {
      r.last = result;
      r.step = (r.step ?? 0) + 1;
      r.next = after(r.step);
      if (result !== 'offline') r.reached = (r.reached ?? 0) + 1;
      if (result === 'final') r.stopped = message || 'It was refused.';
      else if (r.reached >= MAX_TRIES) r.stopped = 'It could not be sent after {n} tries.';
    });
  }

  /** Tries the given reports one at a time. */
  async function each(ids) {
    if (busy) return;
    busy = true;
    try {
      for (const id of ids) {
        await attempt(id);
        onChange();
      }
    } finally {
      busy = false;
      if (ids.length) quietUntil = now() + MINUTE / 2;
      schedule();
      onChange();
    }
  }

  const run = () => each(isOnline() ? waiting().filter((r) => r.next <= now()).map((r) => r.id) : []);

  return {
    list: read,
    isBusy: () => busy,
    /** Keeps a report whose first try gave `result`; false when it is full or the browser doesn't allow it. */
    keep(report, result) {
      const list = read();
      if (list.length >= MAX_KEPT) return false;
      const kept = write([...list, { ...report, last: result, step: 0, reached: result === 'offline' ? 0 : 1, next: after(0) }]);
      schedule();
      onChange();
      return kept;
    },
    /** When the page opens: tries what waits, except what a server asked to send later. Returns the ones that got too old,
        which are deleted here, so the page can show them one last time. */
    async open(show = () => {}) {
      const old = read().filter(tooOld);
      if (old.length) write(read().filter((r) => !tooOld(r)));
      show(old);
      onChange();
      await each(isOnline() ? waiting().filter((r) => r.last === 'offline' || r.next <= now()).map((r) => r.id) : []);
    },
    sendNow: (id) => each([id]),
    remove(id) {
      drop(id);
      schedule();
      onChange();
    },
  };
}

function setup(form) {
  const button = form.querySelector('button[type=submit]');
  const status = form.querySelector('[data-status]');
  const box = document.querySelector('[data-outbox]');
  const rows = box.querySelector('[data-rows]');
  let current = null; // the report being sent, so pressing Send again on the same text uses the same id
  let old = [];

  const say = (text) => { status.textContent = text; };

  let storage = null;
  try { storage = window.localStorage; } catch { /* blocked by the browser: nothing is kept */ }
  const nothing = { getItem: () => null, removeItem() {}, setItem() { throw new Error('no storage'); } };

  const outbox = createOutbox({
    storage: storage ?? nothing,
    send: (report) => post(report, { late: true }),
    onChange: draw,
    onSent: () => say(t('Your saved message was sent.')),
  });

  function action(label, run, disabled = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'button';
    b.textContent = label;
    b.disabled = disabled;
    b.addEventListener('click', () => run(b));
    return b;
  }

  function row(report, note, buttons) {
    const li = document.createElement('li');
    const text = document.createElement('div');
    const title = document.createElement('div');
    const sub = document.createElement('div');
    text.className = 'outbox-text';
    title.className = 'outbox-title';
    title.textContent = report.fields.message.slice(0, 120);
    sub.className = 'secondary small';
    sub.textContent = t('Written {time}. {note}', { time: writtenAt(report.written).slice(0, 16), note });
    text.append(title, sub);
    li.append(text, ...buttons);
    return li;
  }

  const copy = (report) => action(t('Copy text'), async (b) => {
    try {
      await navigator.clipboard.writeText(report.fields.message);
      b.textContent = t('Copied');
    } catch { b.textContent = t('Not copied'); }
  });

  function draw() {
    const kept = outbox.list();
    rows.replaceChildren(
      ...kept.map((r) => row(r, r.stopped ? t(r.stopped, { n: MAX_TRIES }) : t('Waiting to be sent.'), [
        action(t('Send now'), () => outbox.sendNow(r.id), outbox.isBusy()),
        ...(r.stopped ? [copy(r)] : []),
        action(t('Delete'), () => outbox.remove(r.id)),
      ])),
      ...old.map((r) => row(r, t('Too old to send, and no longer kept. Copy it if you still need it.'), [copy(r)])),
    );
    box.hidden = !kept.length && !old.length;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    const fields = Object.fromEntries(new FormData(form));
    const same = current && JSON.stringify(current.fields) === JSON.stringify(fields);
    if (!same) current = { id: newId(), written: Date.now(), fields };
    button.disabled = true;
    say(t('Sending…'));
    const { result, message } = await post(current);
    button.disabled = false;
    if (result === 'sent') {
      current = null;
      form.elements.message.value = '';
      location.assign(HEBREW ? '/he/feedback/sent/' : '/feedback/sent/');
    } else if (result === 'final') {
      say(t('It was not sent. {reason}', { reason: t(message) }));
    } else if (outbox.keep(current, result)) {
      current = null;
      form.elements.message.value = '';
      say(result === 'offline'
        ? t("Saved. It will be sent when you're online, while this page is open.")
        : t('It could not be sent right now. Saved: it will be tried again while this page is open.'));
    } else {
      say(outbox.list().length >= MAX_KEPT
        ? t('It was not sent, and {n} messages are already waiting. Your text is still here: delete one below, or try again later.', { n: MAX_KEPT })
        : t('It was not sent, and this browser does not let the page save it. Your text is still here: try again later.'));
    }
  });

  outbox.open((expired) => { old = expired; });
}

if (typeof document !== 'undefined') {
  const form = document.querySelector('[data-feedback]');
  if (form) setup(form);
}
