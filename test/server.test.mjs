import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';
import { EXAMPLES } from '../examples.js';

async function withServer(fn) {
  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

test('POST /api/score returns the scorecard for a draft', async () => {
  await withServer(async (base) => {
    const draft = EXAMPLES.find((e) => e.id === 'trap').text;
    const res = await fetch(base + '/api/score', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ draft }) });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.summary.found, 3);
    assert.equal(body.summary.resultsRight, 2);
    assert.equal(body.summary.unsupported, 3);
  });
});

test('POST /api/score rejects an empty draft and bad JSON', async () => {
  await withServer(async (base) => {
    let res = await fetch(base + '/api/score', { method: 'POST', body: '{}' });
    assert.equal(res.status, 400);
    res = await fetch(base + '/api/score', { method: 'POST', body: 'not json' });
    assert.equal(res.status, 400);
  });
});

test('static files are served, paths outside the folder are not', async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/../../PASTE.md')).status, 404);
    assert.equal((await fetch(base + '/package.json')).status, 404);
  });
});
