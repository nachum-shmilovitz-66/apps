// HTML helpers. Every value interpolated into `html` is escaped unless it was built by `html` or `raw`,
// so text from app entries and GitHub release notes can never inject markup.

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escape(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

class Raw {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

/** Marks text as already-safe HTML. Only for output of this module or the markdown renderer. */
export function raw(text) {
  return new Raw(String(text));
}

function part(value) {
  if (value == null || value === false) return '';
  if (value instanceof Raw) return value.text;
  if (Array.isArray(value)) return value.map(part).join('');
  return escape(value);
}

export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += part(values[i]);
  });
  return raw(out);
}

/**
 * Only https:// links and site-relative paths ("/x", "#x") are allowed in href/src.
 * Anything else (javascript:, data:, http:, protocol-relative "//host" or "/\\host") becomes "#".
 * The result is NOT escaped (it may contain quotes): always put it in HTML through html`` or escape().
 */
export function safeUrl(url) {
  const u = String(url ?? '').trim();
  if (/^https:\/\/[^\s]+$/i.test(u)) return u;
  // "/x" but not "//host" or "/\host" (browsers read "\" as "/", which makes a link to any host).
  if (/^\/(?![/\\])[^\s\\]*$/.test(u) || /^#[\w-]*$/.test(u)) return u;
  return '#';
}
