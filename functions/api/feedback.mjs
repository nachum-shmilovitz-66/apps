// POST /api/feedback: takes the form on /feedback/ and passes it to the feedback service (Worker "app-feedback")
// over a service binding. Answers with a redirect to a static page, so the form works without JavaScript; the page's
// script (src/static/feedback.js) asks for JSON instead: { ok, message, retry }, where retry means "send it again later".
// Nothing here logs the message, the email or the visitor's address.

const MAX_REQUEST = 64 * 1024;
export const MAX_MESSAGE = 5000;
export const PER_DAY = 100; // the whole site; keeps spam here from using up the service's daily limit for every app
const DAY = 86_400_000;
const APP = /^[A-Za-z0-9][A-Za-z0-9 +._-]{0,39}$/;
const EMAIL = /^[^\s@<>"',;:()[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
export const TOPICS = { install: 'Installing', problem: 'Problem', idea: 'Idea', testflight: 'TestFlight invitation', other: 'Other' };
export const IMPACTS = { blocked: "Can't work", annoying: 'Annoying', idea: 'Just an idea' };
const WITH_IMPACT = ['install', 'problem', 'idea']; // style.css hides the choice for the other topics

const ID = /^[0-9a-f]{32}$/;
const WRITTEN = /^\d{4}-\d\d-\d\d \d\d:\d\d [+-]\d\d:\d\d$/;

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const SENT = { ok: true, message: 'Sent.' };
const REFUSED = { ok: false, message: 'It could not be accepted. Check the message and the email address.' };
const LATER = { ok: false, message: 'It could not be sent right now.', retry: true };

function answerWith(request, result) {
  if (/\bapplication\/json\b/i.test(request.headers.get('Accept') ?? '')) return Response.json(result, { headers: HEADERS });
  // The Hebrew form posts to /api/feedback?lang=he, to come back to a Hebrew page.
  const base = new URL(request.url).searchParams.get('lang') === 'he' ? '/he' : '';
  return new Response(null, { status: 303, headers: { ...HEADERS, Location: `${base}/feedback/${result.ok ? 'sent' : 'failed'}/` } });
}

/** The body as text, or null past the limit, whatever Content-Length says. */
async function readBody(request) {
  if (!request.body || Number(request.headers.get('Content-Length') || 0) > MAX_REQUEST) return null;
  const decoder = new TextDecoder();
  let size = 0;
  let out = '';
  for await (const part of request.body) {
    size += part.byteLength;
    if (size > MAX_REQUEST) return null;
    out += decoder.decode(part, { stream: true });
  }
  return out + decoder.decode();
}

/** The checked fields, or null. */
export function parseForm(text) {
  const form = new URLSearchParams(text);
  const get = (name) => (form.get(name) ?? '').trim();
  const app = get('app');
  const topic = get('topic');
  const message = get('message').replace(/\r\n?/g, '\n');
  const email = get('email');
  if (app && !APP.test(app)) return null;
  if (!Object.hasOwn(TOPICS, topic)) return null;
  if (!message || message.length > MAX_MESSAGE) return null;
  if (email && (email.length > 100 || !EMAIL.test(email))) return null;
  const impact = WITH_IMPACT.includes(topic) && Object.hasOwn(IMPACTS, get('impact')) ? get('impact') : undefined;
  // The report's own id, the same on every try, so one whose answer got lost is kept once; and when it was written, if it
  // is sent later. Both come from the script, and a wrong one is left out.
  const id = ID.test(get('id')) ? get('id') : undefined;
  const written = WRITTEN.test(get('written')) ? get('written') : undefined;
  return { app: app || 'The site', topic: TOPICS[topic], impact, message, email, id, written, trapped: get('website') !== '' };
}

export async function onRequestPost({ request, env }) {
  return answerWith(request, await handle(request, env));
}

async function handle(request, env) {
  let result = LATER;
  let reserved = null;
  try {
    // Browsers always send Origin with a form POST; another site's form, or none at all, is refused.
    if (request.headers.get('Origin') !== new URL(request.url).origin) return REFUSED;
    if (!/^application\/x-www-form-urlencoded\b/i.test(request.headers.get('Content-Type') ?? '')) return REFUSED;
    const text = await readBody(request);
    const form = text === null ? null : parseForm(text);
    if (!form) return REFUSED;
    if (form.trapped) return SENT; // a bot filled the hidden field: let it believe it worked

    const day = Math.floor(Date.now() / DAY);
    const counted = await env.DB.prepare(
      'INSERT INTO counters (day, n) VALUES (?1, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1 WHERE n < ?2 RETURNING n',
    ).bind(day, PER_DAY).first();
    if (!counted) return LATER;
    reserved = day;

    const browser = (request.headers.get('User-Agent') ?? '').replace(/[^\x20-\x7e]+/g, ' ').slice(0, 300);
    const answer = await env.FEEDBACK.fetch('https://app-feedback/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // The service counts reports per sender by this address (as a daily salted hash) and never stores it.
        'CF-Connecting-IP': request.headers.get('CF-Connecting-IP') ?? '',
      },
      body: JSON.stringify({
        key: env.FEEDBACK_KEY,
        app: 'Apps site',
        subject: `Apps site feedback: ${form.app}, ${form.topic}`,
        body: `App: ${form.app}\nTopic: ${form.topic}\nBrowser: ${browser}${form.written ? `\nWritten: ${form.written}` : ''}\n\n${form.message}`,
        contact: form.email,
        impact: form.impact, // this and id are left out of the JSON when undefined
        id: form.id,
      }),
    });
    const said = await answer.json();
    if (said.ok === true) return SENT;
    if (said.ok === false && said.retry !== true) result = REFUSED;
  } catch (err) {
    console.error('feedback failed: ' + (err && err.name)); // the name only: a message could quote the request
  }
  // Give the place back, so refused reports from one sender can't use up the day for everyone.
  if (reserved !== null) {
    try {
      await env.DB.prepare('UPDATE counters SET n = n - 1 WHERE day = ?1 AND n > 0').bind(reserved).run();
    } catch { /* the cap is only a little stricter today */ }
  }
  return result;
}
