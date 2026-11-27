// A small HTTP API around the scorer, so a minutes tool could call it after each draft.
// Written as an Express-style handler (req, res) on node:http, so it runs with no installs.
// In an Express app it would be: app.post('/api/score', express.json(), scoreHandler).
//
// Usage: node server.mjs            (serves the page and the API on http://127.0.0.1:8787)
//        curl -s localhost:8787/api/score -H 'content-type: application/json' -d '{"draft":"..."}'
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize as normPath, extname } from 'node:path';
import { KEY } from './key.js';
import { scoreDraft } from './score.js';

const here = dirname(fileURLToPath(import.meta.url));
const TRANSCRIPT = readFileSync(join(here, 'data/transcript.txt'), 'utf8');
const MAX_BODY = 200_000;

export function scoreHandler(req, res) {
  const draft = req.body && typeof req.body.draft === 'string' ? req.body.draft : '';
  if (!draft.trim()) return res.status(400).json({ error: 'Send JSON with a "draft" string.' });
  if (draft.length > MAX_BODY) return res.status(413).json({ error: 'Draft too long.' });
  const r = scoreDraft(draft, KEY, TRANSCRIPT);
  return res.status(200).json({ meeting: KEY.meeting, summary: r.summary, motions: r.motions, flags: r.flags });
}

// Minimal Express-like wrapper: res.status().json() and a parsed JSON body.
function wrap(res) {
  res.status = (code) => ((res.statusCode = code), res);
  res.json = (obj) => {
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return res;
  };
  return res;
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

export function createServer() {
  return http.createServer((req, rawRes) => {
    const res = wrap(rawRes);
    if (req.method === 'POST' && req.url === '/api/score') {
      let data = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        data += c;
        if (data.length > MAX_BODY * 2) req.destroy();
      });
      req.on('end', () => {
        try {
          req.body = JSON.parse(data || '{}');
        } catch {
          return res.status(400).json({ error: 'Body is not JSON.' });
        }
        scoreHandler(req, res);
      });
      return;
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
    const path = normPath(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    if (path.includes('..') || !TYPES[extname(path)]) return res.status(404).json({ error: 'Not found.' });
    try {
      const body = readFileSync(join(here, path));
      res.setHeader('content-type', TYPES[extname(path)]);
      res.end(body);
    } catch {
      res.status(404).json({ error: 'Not found.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8787);
  createServer().listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
}
