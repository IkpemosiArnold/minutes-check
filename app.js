import { KEY } from './key.js';
import { EXAMPLES } from './examples.js';
import { scoreDraft } from './score.js';
import { markup } from './marks.js';
import { DRAFTS, TRANSCRIPT } from './data/drafts.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const trap = EXAMPLES.find((e) => e.id === 'trap');
const byId = (id) => DRAFTS.find((d) => d.id === id);
const day = (d) => new Date(d.started).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const SLIPS = {
  'prompt-a': (d) => `Prompt A: <q>${esc(d.instruction.split('\n')[0])}</q> The model's draft, unedited.`,
  'prompt-b': () => 'Prompt B: list each motion, mover, seconder and result, and quote the transcript line. The model\'s draft, unedited.',
  trap: () => 'Written by hand to test the checker, with four planted errors. Not model output.',
};

const drafts = [
  ...['prompt-a', 'prompt-b'].map((id) => byId(id)).filter(Boolean).map((d) => ({ id: d.id, text: d.output, slip: SLIPS[d.id](d) })),
  { id: 'trap', text: trap.text, slip: SLIPS.trap() },
];

function scoreline(s) {
  const item = (label, v, full) => `<div><dt>${label}</dt><dd class="${full ? '' : 'short'}">${v}</dd></div>`;
  const names = s.moversRight + s.secondersRight;
  return (
    item('Motions', `${s.found}/${s.total}`, s.found === s.total) +
    item('Votes', `${s.resultsRight}/${s.total}`, s.resultsRight === s.total) +
    item('Names', `${names}/${s.total * 2}`, names === s.total * 2) +
    item('Not backed', s.unsupported, s.unsupported === 0)
  );
}

function footFor(r) {
  const s = r.summary;
  const close = r.quotes.filter((x) => x.check.status === 'close').length;
  const gone = r.quotes.filter((x) => x.check.status === 'missing').length;
  const q = s.quotes
    ? `<p>Quotes checked against the transcript: ${s.quotesVerbatim} of ${s.quotes} word for word${close ? `, ${close} close` : ''}${gone ? `, ${gone} not found` : ''}.</p>`
    : '';
  return `${q}<p>Marked by plain code, not a model. The rules, the answer key and the raw runs are under How it works.</p>`;
}

// Long runs of agenda-table rows with no marks fold away behind one button.
function foldRows(doc) {
  let run = [];
  const flush = () => {
    if (run.length > 6) {
      const hide = run.slice(3);
      hide.forEach((b) => (b.hidden = true));
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'more-rows';
      btn.textContent = `Show ${hide.length} more agenda rows (no marks)`;
      btn.addEventListener('click', () => {
        hide.forEach((b) => (b.hidden = false));
        btn.hidden = true;
        layoutMargins(doc);
      });
      hide[0].before(btn);
    }
    run = [];
  };
  for (const b of $$('.blk', doc)) {
    if (b.classList.contains('b-tr') && !b.querySelector('.mk, .qn')) run.push(b);
    else flush();
  }
  flush();
}

// Stagger the one-time reveal in reading order.
function stagger(doc) {
  $$('.mk, .note, .qn', doc).forEach((el, i) => el.style.setProperty('--d', Math.min(i, 14) * 45));
}

// Wide screens: notes sit in the margin beside their line and stack without overlapping.
const wide = matchMedia('(min-width: 960px)');
function layoutMargins(doc) {
  const notes = $$('.notes', doc);
  notes.forEach((n) => (n.style.top = ''));
  doc.style.paddingBottom = '';
  if (!wide.matches) return;
  // Notes start below the legend, which shares the margin.
  const lg = $('.legend');
  let bottom = lg ? lg.getBoundingClientRect().bottom - doc.getBoundingClientRect().top + 8 : 0;
  for (const n of notes) {
    const blk = n.parentElement;
    const top = blk.offsetTop;
    const want = Math.max(top, bottom + 10);
    n.style.top = want - top + 'px';
    bottom = want + n.offsetHeight;
  }
  const over = bottom - doc.offsetHeight;
  if (over > 0) doc.style.paddingBottom = over + 'px';
}

const seen = new Set();
let current = 'prompt-b';
function show(id) {
  const d = drafts.find((x) => x.id === id) || drafts[0];
  current = d.id;
  const r = scoreDraft(d.text, KEY, TRANSCRIPT);
  const doc = $('#doc');
  $('#score').innerHTML = scoreline(r.summary);
  $('#slip').innerHTML = d.slip;
  doc.innerHTML = markup(d.text, r, KEY);
  $('#foot').innerHTML = footFor(r);
  foldRows(doc);
  doc.classList.toggle('reveal', !seen.has(d.id));
  if (!seen.has(d.id)) stagger(doc);
  seen.add(d.id);
  const tabs = $$('.seg [role="tab"]');
  tabs.forEach((t, i) => {
    const on = t.dataset.id === d.id;
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    if (on) $('.seg').style.setProperty('--i', i);
  });
  $('#sheet').setAttribute('aria-labelledby', 't-' + d.id);
  layoutMargins(doc);
  const top = $('.controls').getBoundingClientRect().top;
  if (top < 0) $('.controls').scrollIntoView({ block: 'start' });
}

function wireSwitch() {
  const seg = $('.seg');
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('[role="tab"]');
    if (b) show(b.dataset.id);
  });
  seg.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = $$('[role="tab"]', seg);
    let i = tabs.findIndex((t) => t.dataset.id === current);
    if (e.key === 'ArrowLeft') i = (i + tabs.length - 1) % tabs.length;
    if (e.key === 'ArrowRight') i = (i + 1) % tabs.length;
    if (e.key === 'Home') i = 0;
    if (e.key === 'End') i = tabs.length - 1;
    e.preventDefault();
    show(tabs[i].dataset.id);
    tabs[i].focus();
  });
  let t;
  const relayout = () => {
    clearTimeout(t);
    t = setTimeout(() => layoutMargins($('#doc')), 80);
  };
  addEventListener('resize', relayout);
  wide.addEventListener('change', relayout);
  if (document.fonts) document.fonts.ready.then(() => layoutMargins($('#doc')));
}

function wireSheet() {
  const dlg = $('#how');
  const close = () => {
    if (!dlg.open || dlg.classList.contains('closing')) return;
    dlg.classList.add('closing');
    const done = () => {
      dlg.classList.remove('closing');
      dlg.close();
    };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(done, reduce ? 200 : 200);
  };
  $('#open-how').addEventListener('click', () => dlg.showModal());
  $('#close-how').addEventListener('click', close);
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) {
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) close();
    }
  });
  const tabs = $$('.tabs [role="tab"]', dlg);
  const pick = (name) => {
    tabs.forEach((t) => {
      const on = t.dataset.pane === name;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
    });
    $$('.pane', dlg).forEach((p) => (p.hidden = p.id !== 'p-' + name));
    $('.panes', dlg).scrollTop = 0;
  };
  $('.tabs', dlg).addEventListener('click', (e) => {
    const b = e.target.closest('[role="tab"]');
    if (b) pick(b.dataset.pane);
  });
  $('.tabs', dlg).addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    let i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    i = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
    e.preventDefault();
    pick(tabs[i].dataset.pane);
    tabs[i].focus();
  });
}

function renderTry() {
  const out = $('#try-out');
  const ta = $('#draft');
  const run = () => {
    if (!ta.value.trim()) {
      out.innerHTML = '<p>Paste a draft first, then press Score it.</p>';
      return;
    }
    const r = scoreDraft(ta.value, KEY, TRANSCRIPT);
    out.innerHTML = `<dl class="score">${scoreline(r.summary)}</dl><div class="doc">${markup(ta.value, r, KEY)}</div>`;
  };
  $('#score-it').addEventListener('click', run);
  const ex = $('#examples');
  ex.innerHTML = EXAMPLES.map((e) => `<button type="button" class="btn" data-id="${e.id}">${esc(e.label)}</button>`).join('');
  ex.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const e = EXAMPLES.find((x) => x.id === b.dataset.id);
    ta.value = e.text;
    $('#ex-note').textContent = e.note;
    run();
  });
}

function renderInfo() {
  $('#key').innerHTML = KEY.motions
    .map((m) => `<li><b>${esc(m.title)}.</b> ${esc(m.detail)} Moved by ${esc(m.mover)}, seconded by ${esc(m.seconder)}. ${esc(m.result)}.</li>`)
    .join('');
  const s = KEY.sources;
  $('#sources').innerHTML =
    [s.minutes, s.adoption, s.recording].map((x) => `<li><a href="${x.url}" rel="noopener" target="_blank">${esc(x.label)}</a></li>`).join('') +
    `<li>${esc(s.transcript.label)}. <a href="data/transcript.txt" target="_blank">Open the transcript</a></li>`;
  if (!DRAFTS.length) {
    $('#run-what').textContent = 'No model run is recorded yet.';
    return;
  }
  const d0 = DRAFTS[0];
  $('#run-what').textContent = `Both model drafts are real output from one small model, ${d0.model}, run with Ollama on my laptop on ${day(d0)}, at temperature 0 with seed ${d0.options.seed}, and copied unedited. Only the prompt is meant to change. Context size and output cap also differ; neither draft reached its cap.`;
  $('#runs').innerHTML = DRAFTS.map(
    (d) => `<details><summary>${esc(d.label)}: raw output and prompt</summary>
      <p>Temperature ${d.options.temperature}, seed ${d.options.seed}, context ${d.options.num_ctx}, up to ${d.options.num_predict} output tokens. Wrote ${d.eval_count} tokens${d.done_reason === 'length' ? ', and was still writing when it hit the cap' : ''}.</p>
      <pre>${esc(d.output)}</pre>
      <p>Full prompt (the transcript goes above it):</p><pre>${esc(d.instruction)}</pre>
    </details>`,
  ).join('');
}

wireSwitch();
wireSheet();
renderTry();
renderInfo();
show(current);
