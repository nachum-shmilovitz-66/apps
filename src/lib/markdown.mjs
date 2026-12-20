// A small, safe Markdown renderer for GitHub release notes. It knows only what the apps' release notes use:
// headings, paragraphs, bullet and numbered lists, tables, code blocks, **bold**, *italic*, `code` and https links.
// All text is escaped; there is no way to pass raw HTML through. Links are https only.

import { escape, safeUrl } from './html.mjs';

const DEFAULT_DROP = [/^downloads?$/i, /^checksums?$/i, /^install(ing|ation)?$/i];
// Headings left out (their text stays): the page already titles the notes "What's new in x.y.z".
const DEFAULT_SKIP_HEADINGS = [/^what['’]?s new\b/i];
// Paragraphs that start with one of these bold labels ("**Install**: open the pkg…") repeat what the page shows.
const DEFAULT_DROP_LABELS = [...DEFAULT_DROP, /^checks?$/i];
// Release notes come from GitHub and are treated as hostile. Longer notes are cut, so no input can make the
// regexes below run for long (GitHub allows 125,000 characters; real notes are a few thousand).
export const MAX_NOTES = 40_000;
// Every regex here must stay linear: no two adjacent quantifiers that can match the same characters.

function inline(text) {
  // Code spans first, so nothing inside them is formatted.
  return text
    .split(/(`[^`]+`)/)
    .map((piece) => {
      if (/^`[^`]+`$/.test(piece)) return `<code>${escape(piece.slice(1, -1))}</code>`;
      return piece
        .split(/(\[[^[\]]+\]\([^)\s]+\))/)
        .map((p) => {
          const link = p.match(/^\[([^[\]]+)\]\(([^)\s]+)\)$/);
          if (link) {
            const href = safeUrl(link[2]);
            if (href === '#') return formatText(link[1]);
            // Link text gets emphasis only: an autolink inside it would nest <a> in <a>.
            return `<a href="${escape(href)}" rel="noopener">${emphasis(link[1])}</a>`;
          }
          return formatText(p);
        })
        .join('');
    })
    .join('');
}

function emphasis(text) {
  return escape(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
}

// Text is already escaped here, so a URL may end in an entity (&amp;): its ';' is not trailing punctuation.
function autolink(_, before, url) {
  let end = url.length;
  while (end > 0 && '.,;:!?)'.includes(url[end - 1]) && !(url[end - 1] === ';' && /&#?\w+;$/.test(url.slice(Math.max(0, end - 12), end)))) end--;
  const tail = url.slice(end);
  url = url.slice(0, end);
  // Only real host names: placeholders such as https://host:1443 in the notes stay text.
  if (!/^https:\/\/[\w-]+(\.[\w-]+)+(?=[/:?#]|$)/i.test(url)) return before + url + tail;
  return `${before}<a href="${url}" rel="noopener">${url}</a>${tail}`;
}

function formatText(text) {
  return emphasis(text).replace(/(^|[\s(])(https:\/\/[^\s<]+)/g, autolink);
}

function splitRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * @param {string} source Markdown text
 * @param {{dropSections?: RegExp[], skipHeadings?: RegExp[], dropLabels?: RegExp[]}} [options]
 *   dropSections: headings whose whole section is left out (the page lists downloads itself);
 *   skipHeadings: headings left out but their content kept; dropLabels: "**Label**:" paragraphs left out.
 * @returns {string} HTML
 */
export function renderMarkdown(source, options = {}) {
  const drop = options.dropSections ?? DEFAULT_DROP;
  const skipHeadings = options.skipHeadings ?? DEFAULT_SKIP_HEADINGS;
  const dropLabels = options.dropLabels ?? DEFAULT_DROP_LABELS;
  const lines = String(source ?? '').slice(0, MAX_NOTES).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  let paragraph = [];
  let skipLevel = 0; // >0 while inside a dropped section

  const flushParagraph = () => {
    const text = paragraph.join(' ');
    const label = text.match(/^\*\*([^*]+?):?\*\*\s*:?/);
    if (paragraph.length && !(label && dropLabels.some((re) => re.test(label[1].trim())))) out.push(`<p>${inline(text)}</p>`);
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i];
    const heading = line.match(/^(#{1,6})[ \t]+(.*)$/);
    // Closing hashes ("## Title ##") are cut with string calls, not a regex that backtracks over spaces.
    if (heading) heading[2] = heading[2].trimEnd().replace(/(^|[ \t])#+$/, '').trimEnd();
    if (heading) {
      const level = heading[1].length;
      if (skipLevel && level > skipLevel) {
        i++;
        continue;
      }
      skipLevel = 0;
      flushParagraph();
      const title = heading[2].replace(/[*_`]/g, '').trim();
      if (drop.some((re) => re.test(title))) {
        skipLevel = level;
        i++;
        continue;
      }
      if (skipHeadings.some((re) => re.test(title))) {
        i++;
        continue;
      }
      const tag = level <= 2 ? 'h3' : 'h4';
      out.push(`<${tag}>${inline(heading[2])}</${tag}>`);
      i++;
      continue;
    }
    if (skipLevel) {
      i++;
      continue;
    }

    if (/^\s*```/.test(line)) {
      flushParagraph();
      const code = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++;
      // A block of only "<sha256>  <file>" lines repeats the checksums file the page links to.
      const filled = code.filter((c) => c.trim());
      const checksumsOnly = filled.length > 0 && filled.every((c) => /^\s*[0-9a-f]{64}[ \t]+\S+\s*$/i.test(c));
      if (!checksumsOnly) out.push(`<pre><code>${escape(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*(\|\s*)?:?-{2,}/.test(lines[i + 1])) {
      flushParagraph();
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(splitRow(lines[i++]));
      // A "File | …" table lists the release's files, which the page's download list already shows.
      if (/^files?$/i.test((head[0] ?? '').replace(/[*_`]/g, '').trim())) continue;
      out.push(
        `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead>` +
          `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`,
      );
      continue;
    }

    const bullet = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      const ordered = /\d/.test(bullet[1]);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
        if (m) {
          items.push(m[2]);
          i++;
        } else if (/^\s{2,}\S/.test(lines[i]) && items.length) {
          items[items.length - 1] += ' ' + lines[i].trim();
          i++;
        } else break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</${tag}>`);
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      i++;
      continue;
    }
    paragraph.push(line.trim());
    i++;
  }
  flushParagraph();
  return out.join('\n');
}
