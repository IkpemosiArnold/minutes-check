// Turns a draft and the result scoreDraft returned into a marked-up page of minutes.
// Display only: every verdict and flag comes from score.js. This file decides where
// on the draft each one is drawn.
import { claimsOf } from './score.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const TICK = '<svg class="tick-i" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 6.6l2.4 2.4 5.2-6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const VOTE = /\b(unanimous(?:ly)?|carried|passe[sd]|approved|adopted|all in favou?r)\b(?:\s+(?:unanimously|\d{1,2}\s*[-–]\s*\d{1,2}))?/i;
const NEGATIVE = /\b(fail(?:ed|s)?|denied|defeated|rejected|did not pass|not approved|tabled|withdrawn)\b/i;

export function fullName(id) {
  if (id === 'Freeman') return 'Mayor Freeman';
  if (id === 'Somers') return 'Vice Mayor Somers';
  return 'Councilmember ' + id;
}

function inline(t) {
  let s = t.replace(/\*\*/g, '').replace(/`/g, '');
  let italic = false;
  const m = s.match(/^\*(?!\s)([\s\S]*\S)\*$/);
  if (m) {
    s = m[1];
    italic = true;
  }
  return { text: s.replace(/\s{2,}$/, '').trim(), italic };
}

// One block per non-empty line of the draft, so the lines score.js cites map 1:1.
function parse(draft) {
  const blocks = [];
  let gap = false;
  let inTable = false;
  for (const raw of String(draft).split('\n')) {
    const t = raw.trim();
    if (!t) {
      gap = true;
      inTable = false;
      continue;
    }
    const b = { raw: t, type: 'p', level: 0, gap, marks: [], notes: [] };
    gap = false;
    let body = t;
    if (/^-{3,}$/.test(t)) {
      b.type = 'hr';
      body = '';
    } else if (/^#{1,6}\s/.test(t)) {
      b.type = 'h';
      b.level = t.match(/^#+/)[0].length;
      body = t.replace(/^#+\s*/, '');
    } else if (/^\|.*\|$/.test(t)) {
      if (/^\|[\s:|-]+\|$/.test(t)) {
        b.type = 'skip';
        blocks.push(b);
        continue;
      }
      b.type = inTable ? 'tr' : 'th';
      inTable = true;
      b.cells = t.slice(1, -1).split('|').map((c) => inline(c.trim()).text);
      body = b.cells.join('␟');
    } else if (/^>/.test(t)) {
      b.type = 'q';
      body = t.replace(/^>\s?/, '');
    } else if (/^[-*•]\s/.test(t)) {
      b.type = 'li';
      b.level = Math.min(3, Math.floor(raw.match(/^\s*/)[0].length / 2));
      body = t.replace(/^[-*•]\s+/, '');
    } else if (/^\*\*[^*]+\*\*:?$/.test(t)) {
      b.type = 'sub';
    }
    if (b.type !== 'tr' && b.type !== 'th') {
      const { text, italic } = inline(body);
      body = text;
      b.italic = italic;
    }
    // "MOTION:" style field labels the model wrote.
    const lab = b.type === 'p' && body.match(/^([A-Z][A-Z ]{2,}):\s*/);
    if (lab) b.label = lab[0].length;
    b.text = body;
    blocks.push(b);
  }
  return blocks.filter((b) => b.type !== 'skip');
}

// Paints ranges and inserts onto a string. Ranges must nest or be apart.
function paint(text, marks) {
  const ranges = marks.filter((m) => m.e > m.s).sort((a, b) => a.s - b.s || b.e - a.e);
  const kept = [];
  for (const r of ranges) {
    if (kept.some((k) => r.s < k.e && r.e > k.e && r.s > k.s)) continue; // partial overlap
    kept.push(r);
  }
  const inserts = marks.filter((m) => m.e === m.s);
  let out = '';
  const stack = [];
  for (let i = 0; i <= text.length; i++) {
    while (stack.length && stack[stack.length - 1].e === i) out += stack.pop().close;
    for (const m of inserts.filter((x) => x.s === i)) {
      // Keep a tick on the same line as the word it checks.
      const j = out.lastIndexOf(' ');
      if (m.glue && j >= 0 && !out.slice(j).includes('<')) out = `${out.slice(0, j + 1)}<span class="nw">${out.slice(j + 1)}${m.html}</span>`;
      else out += m.html;
    }
    for (const r of kept.filter((x) => x.s === i)) {
      out += r.open;
      stack.push(r);
    }
    if (i < text.length) out += esc(text[i]);
  }
  while (stack.length) out += stack.pop().close;
  return out;
}

const find = (text, needle) => {
  if (!needle) return -1;
  const i = text.indexOf(needle);
  return i >= 0 ? i : text.toLowerCase().indexOf(needle.toLowerCase());
};

export function markup(draft, r, key) {
  const blocks = parse(draft);
  // Same order as claimsOf walks the draft, so identical lines stay apart.
  const claims = claimsOf(draft, key);
  let ci = 0;
  for (const b of blocks) {
    if (ci < claims.length && b.raw === claims[ci].line) b.claim = claims[ci++];
  }
  let n = 0;
  const note = (b, tone, label, detail) => {
    n += 1;
    b.notes.push({ n, tone, label, detail });
    return `<sup class="qn ${tone}">${n}</sup>`;
  };
  const tick = (b, at, what) => b.marks.push({ s: at, e: at, glue: true, html: `<span class="mk tick" title="${esc(what)}">${TICK}<span class="sr"> ${esc(what)}</span></span>` });
  const fix = (b, s, e, rt, tone, label, detail) => {
    const q = note(b, tone, label, detail);
    b.marks.push({ s, e, open: `<ruby class="fix ${tone}"><${tone === 'err' ? 'del' : 'span'} class="mk ${tone === 'err' ? 'strike' : 'given'}">`, close: `</${tone === 'err' ? 'del' : 'span'}><rt class="mk">${esc(rt)}</rt></ruby>${q}` });
  };
  const caret = (b, rt, tone, label, detail) => {
    const q = note(b, tone, label, detail);
    const at = b.text.length;
    b.marks.push({ s: at, e: at, html: rt ? `<ruby class="fix ${tone}"><span class="mk caret">‸</span><rt class="mk">${esc(rt)}</rt></ruby>${q}` : `<span class="mk caret ${tone}">‸</span>${q}` });
  };
  const ordered = (list, re) => [...list.filter((b) => re.test(b.text)), ...list.filter((b) => !re.test(b.text))];
  const missingAll = [];

  for (const m of r.motions) {
    const k = key.motions.find((x) => x.id === m.id);
    const mb = blocks.filter((b) => b.claim && b.claim.target === m.id);
    const official = `Moved by ${fullName(k.mover)}, seconded by ${fullName(k.seconder)}. ${k.result}.`;
    if (!m.present) {
      if (mb.length) caret(mb[0], '', 'pen', `No vote for the ${k.title.toLowerCase()}`, `Minutes: ${official}`);
      else missingAll.push(k);
      continue;
    }
    // Vote
    const v = m.result;
    if (v.verdict === 'right') {
      for (const b of ordered(mb, /^RESULT/i)) {
        const x = b.text.match(VOTE);
        if (x) {
          tick(b, x.index + x[0].length, 'Vote matches the minutes');
          break;
        }
      }
    } else if (v.verdict === 'wrong') {
      const t = (v.why || '').match(/says (\d+)-(\d+)/);
      const re = t ? new RegExp(`\\b${t[1]}\\s*(?:-|–|to)\\s*${t[2]}\\b`) : NEGATIVE;
      const b = mb.find((x) => re.test(x.text));
      if (b) {
        const x = b.text.match(re);
        fix(b, x.index, x.index + x[0].length, k.tally.join('-'), 'err', 'Wrong vote', `Minutes: ${k.result}.`);
      }
    } else if (v.verdict === 'not stated' && mb.length) {
      caret(mb[0], '', 'pen', 'No vote result given', `Minutes: ${k.result}.`);
    }
    // Mover and seconder
    let moverBlock = null;
    for (const role of ['mover', 'seconder']) {
      const j = m[role];
      const who = k[role];
      const verb = role === 'mover' ? 'moved' : 'seconded';
      const roleRe = role === 'mover' ? /mov|motion|introduc|submit|made|offer/i : /second/i;
      if (j.verdict === 'right' || j.verdict === 'wrong') {
        let hit = null;
        for (const b of ordered(mb, roleRe)) {
          const from = role === 'seconder' ? Math.max(0, b.text.search(/second/i)) : Math.max(0, b.text.search(/moved by/i));
          const i = find(b.text.slice(from), j.said);
          if (i >= 0) {
            hit = { b, s: from + i, e: from + i + j.said.length };
            break;
          }
        }
        if (!hit) continue;
        if (role === 'mover') moverBlock = hit.b;
        if (j.verdict === 'right') tick(hit.b, hit.e, `${role === 'mover' ? 'Mover' : 'Seconder'} matches the minutes`);
        else fix(hit.b, hit.s, hit.e, who, 'err', `Wrong ${role}`, `Minutes: ${verb} by ${fullName(who)}.`);
      } else if (j.verdict === 'not stated') {
        const re = role === 'mover' ? /moved by\s*:?\s*(not stated|none|unknown|n\/a)/i : /second(?:ed)?\s*by\s*:?\s*(not stated|none|unknown|n\/a)/i;
        const b = mb.find((x) => re.test(x.text));
        const label = `${role === 'mover' ? 'Mover' : 'Seconder'} not given`;
        const detail = `Minutes: ${verb} by ${fullName(who)}.`;
        if (b) {
          const x = b.text.match(re);
          const s = x.index + x[0].length - x[1].length;
          fix(b, s, s + x[1].length, who, 'pen', label, detail);
        } else {
          const b2 = mb.find((x) => roleRe.test(x.text)) || moverBlock || mb[0];
          caret(b2, who, 'pen', label, detail);
        }
      }
    }
  }

  // Flags: find the lines each one cites.
  const textBlocks = blocks.filter((b) => b.type !== 'hr');
  const isMotionLine = (b) => b.claim && b.claim.target;
  const labelFor = (f) => {
    const w = f.why;
    if (f.kind === 'recording-only') return ['In the recording, not the minutes', `${w} Not counted against the draft.`];
    if (/^Clock time/.test(w)) return ['Not in the minutes', `Minutes: ${key.facts.times.join(' to ').replace(/\.$/, '')}. No clock time is said in the recording.`];
    if (/^Place/.test(w)) return ['Not in the minutes', `Minutes: ${key.facts.place.label}. Not said in the recording.`];
    if (/^Quote not found/.test(w)) return ['No line in the recording', 'These words are not in the transcript.'];
    if (/deleted/i.test(w)) return ['Deleted from the agenda', w + '.'];
    if (/has no transcript line/.test(w)) return ['Not in the minutes', 'No such motion in the minutes, and no transcript line to back it.'];
    if ((key.facts.didNotSpeak || []).some((p) => p.note === w)) return ['No line in the recording', w];
    return ['Not backed by the meeting', w];
  };
  const used = new Set();
  for (const f of r.flags) {
    const tone = f.kind === 'unsupported' ? 'err' : 'pen';
    const [label, detail] = labelFor(f);
    const cls = tone === 'err' ? 'mk nb' : 'mk rec';
    const pieces = f.line.split('\n').map((s) => s.trim()).filter(Boolean);
    let run = null;
    // 1. Whole lines, in a row.
    const starts = [];
    for (let i = 0; i + pieces.length <= textBlocks.length; i++) {
      if (pieces.every((p, j) => textBlocks[i + j].raw === p)) starts.push(i);
    }
    if (starts.length) {
      const s = starts.find((i) => !isMotionLine(textBlocks[i])) ?? starts[0];
      run = textBlocks.slice(s, s + pieces.length);
    }
    if (run) {
      const del = (key.deleted || []).find((d) => d.match.some((re) => re.test(run[0].text)));
      if (tone === 'err' && run.length === 1 && del && /deleted/i.test(f.why)) {
        // Mark the clause that reports the deleted item, not the whole line.
        const b = run[0];
        const at = Math.min(...del.match.map((re) => b.text.search(re)).filter((i) => i >= 0));
        const s = Math.max(b.text.lastIndexOf(', ', at), b.text.lastIndexOf('. ', at));
        const st = s >= 0 ? s + 2 : 0;
        const en = b.text.indexOf('. ', at);
        const e = en >= 0 ? en + 1 : b.text.length;
        const q = note(b, tone, label, detail);
        b.marks.push({ s: st, e, open: `<mark class="${cls}">`, close: `</mark>${q}` });
        continue;
      }
      wholeRun(run, tone, cls, label, detail);
      continue;
    }
    // 2. A phrase inside one line (a clock time, a quote).
    const b = textBlocks.find((x) => find(x.text, f.line) >= 0 && !used.has(x.raw + '|' + f.line));
    if (b) {
      used.add(b.raw + '|' + f.line);
      const i = find(b.text, f.line);
      const q = note(b, tone, label, detail);
      b.marks.push({ s: i, e: i + f.line.length, open: `<mark class="${cls}">`, close: `</mark>${q}` });
      continue;
    }
    // 3. Several lines quoted together: the longest run of lines the flag contains,
    // carried on to the next heading (the same window score.js read).
    let best = null;
    for (let i = 0; i < textBlocks.length; i++) {
      let j = i;
      let len = 0;
      while (j < textBlocks.length && textBlocks[j].raw.length > 3 && f.line.includes(textBlocks[j].raw)) {
        len += textBlocks[j].raw.length;
        j++;
      }
      if (len && (!best || len > best.len)) best = { i, j, len };
    }
    if (best) {
      const all = blocks.indexOf(textBlocks[best.i]);
      let end = blocks.indexOf(textBlocks[best.j - 1]);
      while (end + 1 < blocks.length && blocks[end + 1].type !== 'hr' && blocks[end + 1].type !== 'h' && blocks[end + 1].type !== 'sub') end++;
      wholeRun(blocks.slice(all, end + 1), tone, cls, label, detail);
    }
  }
  function wholeRun(run, tone, cls, label, detail) {
    run.forEach((b, i) => {
      const q = i === 0 ? note(b, tone, label, detail) : '';
      if (b.type === 'tr' || b.type === 'th') {
        b.rowClass = tone === 'err' ? 'nb-row' : 'rec-row';
        if (q) b.marks.push({ s: b.text.length, e: b.text.length, html: q });
      } else {
        const s = b.label || 0;
        b.marks.push({ s, e: b.text.length, open: `<mark class="${cls}">`, close: `</mark>${q}` });
      }
    });
  }

  // HTML. Notes are numbered in reading order.
  let html = '';
  let firstText = true;
  let seq = 0;
  const renumber = (body, b) => {
    const map = new Map();
    const out = body.replace(/<sup class="qn (\w+)">(\d+)<\/sup>/g, (_, tone, old) => {
      map.set(Number(old), ++seq);
      return `<sup class="qn ${tone}" aria-hidden="true">${seq}</sup>`;
    });
    for (const x of b.notes) x.n = map.get(x.n) ?? ++seq;
    b.notes.sort((a, c) => a.n - c.n);
    return out;
  };
  blocks.forEach((b, i) => {
    const body = renumber(paint(b.text, b.marks), b);
    const notes = b.notes.length
      ? `<div class="notes">${b.notes.map((x) => `<p class="note ${x.tone}" data-n="${x.n}"><span class="qn-n">${x.n}</span><b>${esc(x.label)}.</b> ${esc(x.detail)}</p>`).join('')}</div>`
      : '';
    const cls = ['blk', 'b-' + b.type, b.gap ? 'gap' : '', b.italic ? 'it' : '', b.level ? 'lv' + b.level : '', b.rowClass || '', b.notes.length ? 'has-notes' : '']
      .filter(Boolean)
      .join(' ');
    let inner;
    if (b.type === 'hr') inner = '';
    else if (b.type === 'tr' || b.type === 'th') {
      inner = `<span class="td">${body.split('␟').join('</span><span class="td">')}</span>`;
    } else if (b.label) {
      // Split the painted HTML at the label boundary: the label has no marks.
      const labelText = b.text.slice(0, b.label);
      inner = `<span class="fl">${esc(labelText.trim())}</span> ${body.slice(esc(labelText).length)}`;
    } else inner = body;
    const title = firstText && (b.type === 'sub' || (b.type === 'h' && b.level <= 2)) ? ' title' : '';
    if (b.type !== 'hr') firstText = false;
    html += `<div class="${cls}${title}" data-i="${i}"><div class="line">${inner}</div>${notes}</div>`;
  });
  if (missingAll.length) {
    const fake = { notes: [], marks: [] };
    for (const k of missingAll) fake.notes.push({ n: ++seq, tone: 'pen', label: `Not in this draft: ${k.title}`, detail: `Minutes: moved by ${fullName(k.mover)}, seconded by ${fullName(k.seconder)}. ${k.result}.` });
    html += `<div class="blk b-p gap has-notes missing"><div class="line"><span class="mk caret pen">‸</span></div><div class="notes">${fake.notes.map((x) => `<p class="note ${x.tone}" data-n="${x.n}"><span class="qn-n">${x.n}</span><b>${esc(x.label)}.</b> ${esc(x.detail)}</p>`).join('')}</div></div>`;
  }
  return html;
}
