import { KEY } from './key.js';
import { EXAMPLES } from './examples.js';
import { scoreDraft } from './score.js';
import { DRAFTS, TRANSCRIPT } from './data/drafts.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const VERDICT = {
  right: ['ok', 'Right'],
  wrong: ['bad', 'Wrong'],
  'not stated': ['meh', 'Not stated'],
  missing: ['bad', 'Missing'],
};
const chip = (v, extra = '') => {
  const [cls, label] = VERDICT[v] || ['meh', v];
  return `<span class="chip ${cls}">${label}${extra ? ' · ' + esc(extra) : ''}</span>`;
};

function tiles(r) {
  const s = r.summary;
  const t = (n, d, label, good) => `<div class="tile ${good ? 'good' : 'weak'}"><b>${n}<small>/${d}</small></b><span>${label}</span></div>`;
  return `<div class="tiles">
    ${t(s.found, s.total, 'motions found', s.found === s.total)}
    ${t(s.resultsRight, s.total, 'votes right', s.resultsRight === s.total)}
    ${t(s.moversRight + s.secondersRight, s.total * 2, 'mover and seconder right', s.moversRight + s.secondersRight === s.total * 2)}
    <div class="tile ${s.unsupported ? 'weak' : 'good'}"><b>${s.unsupported}</b><span>not backed by the meeting</span></div>
  </div>`;
}

function motionRows(r) {
  return r.motions
    .map((m) => {
      const k = KEY.motions.find((x) => x.id === m.id);
      return `<li class="motion">
        <p class="mt">${esc(m.title)}</p>
        <p class="key">Minutes: ${esc(k.mover)} moved, ${esc(k.seconder)} seconded. ${esc(k.result)}.</p>
        <div class="chips">
          <span class="lab">Vote</span>${chip(m.result.verdict, m.result.why)}
          <span class="lab">Mover</span>${chip(m.mover.verdict, m.mover.verdict === 'wrong' ? 'said ' + m.mover.said : '')}
          <span class="lab">Seconder</span>${chip(m.seconder.verdict, m.seconder.verdict === 'wrong' ? 'said ' + m.seconder.said : '')}
        </div>
      </li>`;
    })
    .join('');
}

function flagRows(r) {
  if (!r.flags.length) return '<p class="quiet">Nothing flagged.</p>';
  return '<ul class="flags">' + r.flags
    .map((f) => `<li class="${f.kind === 'unsupported' ? 'bad' : 'note'}"><p>${f.kind === 'unsupported' ? 'Not backed' : 'In the recording, not the minutes'}: ${esc(f.why)}</p><blockquote>${esc(f.line.slice(0, 260))}</blockquote></li>`)
    .join('') + '</ul>';
}

function quoteLine(r) {
  const s = r.summary;
  if (!s.quotes) return '<p class="quiet">No quotes in this draft, so nothing could be checked word for word.</p>';
  const off = r.quotes.filter((q) => q.check.timeOff).length;
  return `<p class="quiet">${s.quotesVerbatim} of ${s.quotes} quotes match the transcript word for word${off ? `; ${off} point to the wrong minute` : ''}.</p>`;
}

function report(r) {
  return `${tiles(r)}
    <details><summary>Each motion</summary><ul class="motions">${motionRows(r)}</ul></details>
    <details><summary>Flags and quotes</summary>${flagRows(r)}${quoteLine(r)}</details>`;
}

// Side by side: the two recorded model drafts.
function compareTable(rows) {
  const cell = (n, d, good) => `<td class="${good ? 'good' : 'weak'}"><b>${n}</b>${d != null ? `<small>/${d}</small>` : ''}</td>`;
  const line = (label, f) => `<tr><th scope="row">${label}</th>${rows.map(({ r }) => f(r.summary)).join('')}</tr>`;
  return `<table class="cmp">
    <thead><tr><th></th>${rows.map(({ d }) => `<th scope="col">${esc(d.label.split(':')[0])}<span>${esc(d.label.split(':')[1] || '')}</span></th>`).join('')}</tr></thead>
    <tbody>
      ${line('Motions found', (s) => cell(s.found, s.total, s.found === s.total))}
      ${line('Votes right', (s) => cell(s.resultsRight, s.total, s.resultsRight === s.total))}
      ${line('Mover and seconder right', (s) => cell(s.moversRight + s.secondersRight, s.total * 2, s.moversRight + s.secondersRight === s.total * 2))}
      ${line('Not backed by the meeting', (s) => cell(s.unsupported, null, s.unsupported === 0))}
    </tbody></table>`;
}

function renderCompare() {
  const box = $('#compare');
  if (!DRAFTS.length) {
    box.innerHTML = '<p class="quiet">No model run is recorded yet. Use "Score a draft" below with your own text or the hand-written examples.</p>';
    return;
  }
  const rows = DRAFTS.map((d) => ({ d, r: scoreDraft(d.output, KEY, TRANSCRIPT) }));
  $('#table').innerHTML = compareTable(rows) +
    `<p class="meta">Same transcript, same small model (${esc(DRAFTS[0].model)}) on my laptop, temperature 0. The prompt changes. Context size and output cap also differ; neither draft reached them.</p>`;
  box.innerHTML = rows.map(({ d, r }) => `<article class="card">
      <h3>${esc(d.label)}</h3>
      <p class="prompt">“${esc(d.instruction.split('\n')[0])}”${d.instruction.includes('\n') ? ' …' : ''}</p>
      <details><summary>Each motion</summary><ul class="motions">${motionRows(r)}</ul></details>
      <details><summary>Flags and quotes</summary>${flagRows(r)}${quoteLine(r)}</details>
      <details><summary>The draft, unedited</summary>
        <p class="meta">Run with Ollama on ${esc(d.started.slice(0, 10))}. Temperature 0, seed ${d.options.seed}, up to ${d.options.num_predict} output tokens. Wrote ${d.eval_count} tokens${d.done_reason === 'length' ? ', and was still writing when it hit the cap' : ''}. Copied as it came out.</p>
        <pre>${esc(d.output)}</pre>
        <p class="meta">Full prompt (the transcript goes above it):</p><pre>${esc(d.instruction)}</pre>
      </details>
    </article>`).join('');
}

function renderTry() {
  const out = $('#try-out');
  const ta = $('#draft');
  const run = () => {
    if (!ta.value.trim()) {
      out.innerHTML = '<p class="quiet">Paste a draft first.</p>';
      return;
    }
    out.innerHTML = report(scoreDraft(ta.value, KEY, TRANSCRIPT));
  };
  $('#score').addEventListener('click', run);
  const ex = $('#examples');
  ex.innerHTML = EXAMPLES.map((e) => `<button type="button" data-id="${e.id}">${esc(e.label)}</button>`).join('');
  ex.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    const e = EXAMPLES.find((x) => x.id === b.dataset.id);
    ta.value = e.text;
    $('#ex-note').textContent = e.note;
    run();
  });
}

function renderKey() {
  $('#key').innerHTML = KEY.motions
    .map((m) => `<li><b>${esc(m.title)}</b><br>${esc(m.detail)}<br>Moved by ${esc(m.mover)}, seconded by ${esc(m.seconder)}. ${esc(m.result)}.</li>`)
    .join('');
  const s = KEY.sources;
  $('#sources').innerHTML = [s.minutes, s.adoption, s.recording]
    .map((x) => `<li><a href="${x.url}" rel="noopener" target="_blank">${esc(x.label)}</a></li>`)
    .join('') + `<li>${esc(s.transcript.label)}. <a href="data/transcript.txt" target="_blank">Open the transcript</a></li>`;
}

renderCompare();
renderTry();
renderKey();
