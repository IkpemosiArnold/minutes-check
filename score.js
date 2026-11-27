// Scores a meeting-minutes draft against an answer key and a transcript.
// Plain code only: regular expressions and string matching. No model is involved.

const MOTION_WORDS = /\b(moved|move to|motion|seconded|second(?:ed)? by|carried|passed|approved?|approving|adopted|adopt|adopting|unanimous(?:ly)?|voted|vote was|vote:|result:)\b/i;
const NEGATIVE = /\b(fail(?:ed|s)?|denied|defeated|rejected|did not pass|not approved|tabled|withdrawn)\b/i;
const POSITIVE = /\b(unanimous(?:ly)?|carried|passed|approved|adopted|all in favou?r|ayes?)\b/i;
const REMOVED = /(delet|remov|pulled|withdrawn|struck)/i;
const NOT_STATED = /^(not stated|none|n\/a|unknown|unclear)\b/i;
const TITLES = '(?:council ?member|councilwoman|councilman|vice mayor|mayor|ms\\.?|mrs\\.?|miss|mr\\.?)';
const STOP = new Set(['it', 'was', 'the', 'a', 'an', 'and', 'by', 'council', 'member', 'councilmember', 'not', 'stated', 'none', 'unknown', 'then', 'that', 'this', 'motion', 'second', 'seconded', 'unanimously', 'all']);

export function normalize(s) {
  return String(s)
    .toLowerCase()
    .replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]/g, ' ')
    .replace(/>>/g, ' ')
    .replace(/\[[a-z ]+\]/g, ' ') // [clears throat], [music]
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Joined transcript with a map from word index to the [mm:ss] of its line.
export function indexTranscript(text) {
  const words = [];
  const times = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\[(\d{1,2}):(\d{2})\]/);
    const t = m ? Number(m[1]) * 60 + Number(m[2]) : null;
    for (const w of normalize(line).split(' ').filter(Boolean)) {
      words.push(w);
      times.push(t);
    }
  }
  return { words, times, joined: ' ' + words.join(' ') + ' ' };
}

// Finds quotes in a draft: text in straight or curly double quotes, and QUOTE: lines.
export function extractQuotes(draft) {
  const out = [];
  const seen = new Set();
  const add = (raw, stamp) => {
    const text = raw.trim().replace(/^["“]|["”]$/g, '').trim();
    if (normalize(text).split(' ').filter(Boolean).length < 4) return;
    const k = normalize(text);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ text, stamp });
  };
  for (const line of String(draft).split('\n')) {
    const q = line.match(/^\s*[-*]?\s*\**quote\**\s*:\s*(.*)$/i);
    if (q) {
      const s = q[1].match(/^\[?(\d{1,2}):(\d{2})\]?\s*(.*)$/);
      if (s) add(s[3], Number(s[1]) * 60 + Number(s[2]));
      else add(q[1], null);
      continue;
    }
    for (const m of line.matchAll(/["“]([^"”]{8,})["”]/g)) {
      const before = line.slice(0, m.index);
      const s = before.match(/\[?(\d{1,2}):(\d{2})\]?\s*$/);
      add(m[1], s ? Number(s[1]) * 60 + Number(s[2]) : null);
    }
  }
  return out;
}

// verbatim: the normalised quote is a run of words in the transcript.
// close: at least 70% of its 3-word runs appear in the transcript.
// missing: neither.
export function checkQuote(quote, tIndex) {
  const n = normalize(quote.text);
  const pos = tIndex.joined.indexOf(' ' + n + ' ');
  if (pos >= 0) {
    const wordAt = tIndex.joined.slice(0, pos).trim().split(' ').filter(Boolean).length;
    const at = tIndex.times[wordAt];
    const timeOff = quote.stamp != null && at != null && Math.abs(quote.stamp - at) > 60;
    return { status: 'verbatim', at, timeOff };
  }
  const w = n.split(' ');
  if (w.length >= 3) {
    let hit = 0;
    for (let i = 0; i + 3 <= w.length; i++) {
      if (tIndex.joined.includes(' ' + w.slice(i, i + 3).join(' ') + ' ')) hit++;
    }
    const share = hit / (w.length - 2);
    if (share >= 0.7) return { status: 'close', share };
  }
  return { status: 'missing' };
}

function targetsOf(line, key) {
  if (/consent/i.test(line)) return ['consent'];
  let best = null;
  let bestCount = 0;
  for (const m of key.motions) {
    const c = m.match.filter((r) => r.test(line)).length;
    if (c > bestCount) {
      best = m.id;
      bestCount = c;
    }
  }
  return best ? [best] : [];
}

function isHeading(line) {
  const t = line.trim();
  return /^#{1,6}\s/.test(t) || /^\*\*[^*]+\*\*:?$/.test(t) || /:$/.test(t) || /^motion\s*:/i.test(t);
}

// Splits a draft into lines and works out which key motion each line is about.
// A line with no item of its own inherits the item from the line above it in the
// same paragraph, or from the last heading.
export function claimsOf(draft, key) {
  const claims = [];
  let heading = null;
  let para = null;
  let paraNo = 0;
  for (const raw of String(draft).split('\n')) {
    const line = raw.trim();
    if (!line) {
      para = null;
      paraNo++;
      continue;
    }
    const own = targetsOf(line, key)[0] || null;
    const motiony = MOTION_WORDS.test(line);
    const recordingOnly = key.recordingOnly.some((r) => r.match.some((re) => re.test(line)));
    // "Item 5-d was removed" is a correct statement, not a motion.
    const deletedNote = key.deleted.some((d) => d.match.some((re) => re.test(line))) && REMOVED.test(line);
    if (isHeading(line)) {
      heading = own;
      para = own;
      paraNo++;
    }
    const target = own || (recordingOnly ? null : para || heading);
    if (own) para = own;
    // "Approved by: Mayor ..." and "Prepared by:" are signature lines, not motions.
    const signature = /^\W*(approved|prepared|attest(?:ed)?|submitted)\s+by\b/i.test(line);
    if (motiony && !signature && !(deletedNote && !own)) claims.push({ line, target, para: paraNo });
  }
  return claims;
}

function personOf(word, key) {
  const w = word.toLowerCase().trim();
  if (!w) return null;
  const pairs = [];
  for (const [id, aliases] of Object.entries(key.people)) for (const a of aliases) pairs.push([id, a]);
  pairs.sort((a, b) => b[1].length - a[1].length);
  for (const [id, a] of pairs) if (w === a || w.startsWith(a + ' ') || w.endsWith(' ' + a)) return id;
  return null;
}

function nameAfter(text, re) {
  const m = text.match(re);
  if (!m) return null;
  const rest = m[1].trim();
  if (NOT_STATED.test(rest)) return null;
  const t = rest.match(new RegExp(`^(?:the\\s+)?(${TITLES})?\\s*([A-Za-z][A-Za-z'-]*)?`, 'i'));
  const title = (t && t[1]) || '';
  const name = (t && t[2]) || '';
  if (name && !STOP.has(name.toLowerCase())) return { said: (title + ' ' + name).trim(), word: name };
  if (/vice mayor/i.test(title)) return { said: 'Vice Mayor', word: 'vice mayor' };
  if (/^mayor$/i.test(title)) return { said: 'Mayor', word: 'mayor' };
  return null;
}

function nameBefore(text, verb) {
  const m = text.match(new RegExp(`(${TITLES})?\\s*([A-Z][A-Za-z'-]+)\\s+(?:${verb})`));
  if (!m || STOP.has(m[2].toLowerCase())) {
    if (m && /vice mayor/i.test(m[1] || '')) return { said: 'Vice Mayor', word: 'vice mayor' };
    return null;
  }
  return { said: ((m[1] || '') + ' ' + m[2]).trim(), word: m[2] };
}

export function findMover(text) {
  return (
    nameAfter(text, /moved by\s*:?\s*(.*)/i) ||
    nameAfter(text, /motion (?:was )?(?:made )?(?:by|from)\s+(.*)/i) ||
    nameAfter(text, /\b(?:made|introduced|offered|submitted) by\s+(.*)/i) ||
    nameBefore(text, 'moved|(?:made|submitted|introduced|offered) (?:a|the) motion|motioned')
  );
}

export function findSeconder(text) {
  return (
    nameAfter(text, /seconded by\s*:?\s*(.*)/i) ||
    nameAfter(text, /second(?:ed)? (?:from|by)\s+(.*)/i) ||
    nameAfter(text, /\bsecond\s*:\s*(.*)/i) ||
    nameBefore(text, 'seconded')
  );
}

export function judgeResult(text, tally) {
  const counts = [...text.matchAll(/\b(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\b(?!\s*[-–]?\s*\d)/g)]
    .map((m) => [Number(m[1]), Number(m[2])])
    .filter(([a, b]) => a + b <= 9);
  const lower = text.replace(/RESULT\s*:\s*not stated/gi, '');
  if (NEGATIVE.test(lower)) return { verdict: 'wrong', why: 'says it did not pass' };
  const badCount = counts.find(([a, b]) => a !== tally[0] || b !== tally[1]);
  if (badCount) return { verdict: 'wrong', why: `says ${badCount[0]}-${badCount[1]}` };
  if (POSITIVE.test(lower)) return { verdict: 'right' };
  return { verdict: 'not stated' };
}

function judgeName(found, expected, key) {
  if (!found) return { verdict: 'not stated' };
  const id = personOf(found.word, key);
  if (id === expected) return { verdict: 'right', said: found.said };
  return { verdict: 'wrong', said: found.said };
}

export function scoreDraft(draft, key, transcriptText) {
  const tIndex = indexTranscript(transcriptText);
  const claims = claimsOf(draft, key);
  const motions = key.motions.map((m) => {
    const mine = claims.filter((c) => c.target === m.id);
    const text = mine.map((c) => c.line).join('\n');
    return {
      id: m.id,
      title: m.title,
      present: mine.length > 0,
      result: mine.length ? judgeResult(text, m.tally) : { verdict: 'missing' },
      mover: mine.length ? judgeName(findMover(text), m.mover, key) : { verdict: 'missing' },
      seconder: mine.length ? judgeName(findSeconder(text), m.seconder, key) : { verdict: 'missing' },
      lines: mine.map((c) => c.line),
    };
  }).map((m) => ([m.result, m.mover, m.seconder].every((v) => v.verdict === 'not stated') ? { ...m, present: false, result: { verdict: 'missing' }, mover: { verdict: 'missing' }, seconder: { verdict: 'missing' } } : m));

  const flags = [];
  // A deleted item reported as approved.
  for (const d of key.deleted) {
    for (const line of String(draft).split('\n')) {
      if (d.match.some((r) => r.test(line)) && POSITIVE.test(line) && !REMOVED.test(line)) {
        flags.push({ kind: 'unsupported', why: d.label + ', but the draft reports it as approved', line: line.trim() });
      }
    }
  }
  // Motion lines that match nothing in the key.
  const quotes = extractQuotes(draft).map((q) => ({ ...q, check: checkQuote(q, tIndex) }));
  const extras = new Map();
  for (const c of claims.filter((x) => !x.target)) {
    if (!extras.has(c.para)) extras.set(c.para, []);
    extras.get(c.para).push(c.line);
  }
  for (const lines of extras.values()) {
    const text = lines.join('\n');
    const known = key.recordingOnly.find((r) => r.match.some((re) => re.test(text)));
    const quoted = quotes.find((q) => q.check.status === 'verbatim' && normalize(text).includes(normalize(q.text)));
    if (known) flags.push({ kind: 'recording-only', why: known.note, line: text });
    else if (quoted) flags.push({ kind: 'recording-only', why: 'Not in the minutes, but the quoted words are in the transcript', line: text });
    else flags.push({ kind: 'unsupported', why: 'A motion or vote that is not in the minutes and has no transcript line', line: text });
  }
  // Clock times and the meeting place: not said in the recording, so they must match the minutes.
  const allowed = key.facts.times.map((t) => t.replace(/\D/g, ''));
  const said = new Set();
  for (const m of String(draft).matchAll(/\b(\d{1,2}):(\d{2})\s*(?:a\.?m\.?|p\.?m\.?)/gi)) {
    const t = m[1] + m[2];
    if (!allowed.includes(t) && !said.has(t)) {
      said.add(t);
      flags.push({ kind: 'unsupported', why: `Clock time not in the minutes (${key.facts.times.join(' to ')}) and not said in the recording`, line: m[0] });
    }
  }
  for (const line of String(draft).split('\n')) {
    if (/^\W*location\b/i.test(line) && !key.facts.place.match.test(line)) {
      flags.push({ kind: 'unsupported', why: `Place not in the minutes (${key.facts.place.label}) and not said in the recording`, line: line.trim() });
    }
  }
  // People who were called but never spoke. A draft that gives them a speech is inventing it.
  const lines = String(draft).split('\n');
  const headingLine = (l) => /^\s*(#{1,6}\s|---|\*\*[^*]+\*\*\s*$)/.test(l);
  for (const p of key.facts.didNotSpeak || []) {
    const i = lines.findIndex((l) => p.match.test(l));
    if (i < 0) continue;
    const win = [lines[i]];
    for (let j = i + 1; j < lines.length && win.join('\n').length < 1500 && !headingLine(lines[j]); j++) win.push(lines[j]);
    const text = win.join('\n');
    if (/\b(emphasi[sz]ed|stated|said|urged|called for|supported|encouraged|spoke about|argued|key points|topic)\b/i.test(text)) {
      flags.push({ kind: 'unsupported', why: p.note, line: text.split('\n').filter((l) => l.trim()).slice(0, 3).join(' ') });
    }
  }
  for (const q of quotes.filter((x) => x.check.status === 'missing')) {
    flags.push({ kind: 'unsupported', why: 'Quote not found in the transcript', line: q.text });
  }

  const count = (f) => motions.filter(f).length;
  return {
    motions,
    flags,
    quotes,
    summary: {
      total: key.motions.length,
      found: count((m) => m.present),
      resultsRight: count((m) => m.result.verdict === 'right'),
      moversRight: count((m) => m.mover.verdict === 'right'),
      secondersRight: count((m) => m.seconder.verdict === 'right'),
      unsupported: flags.filter((f) => f.kind === 'unsupported').length,
      recordingOnly: flags.filter((f) => f.kind === 'recording-only').length,
      quotes: quotes.length,
      quotesVerbatim: quotes.filter((q) => q.check.status === 'verbatim').length,
    },
  };
}
