// Runs the two prompts against a model already installed in Ollama on this Mac.
// Usage: node runs/run-ollama.mjs [model] [prompt-id ...]
// Env: NUM_PREDICT (default 4096), NUM_CTX (default 10240).
// Writes runs/<model>-prompt-a.json and runs/<model>-prompt-b.json with the raw output,
// the exact prompt, timings and the model digest. Nothing here edits the output.
import { readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const model = process.argv[2] || 'qwen3:4b-instruct-2507-q4_K_M';
const transcript = readFileSync(join(here, '../data/transcript.txt'), 'utf8');
const only = process.argv.slice(3);
const prompts = JSON.parse(readFileSync(join(here, '../data/prompts.json'), 'utf8')).filter((p) => !only.length || only.includes(p.id));
const options = { temperature: 0, seed: 7, num_ctx: Number(process.env.NUM_CTX || 10240), num_predict: Number(process.env.NUM_PREDICT || 4096) };

// Transcript first, instruction last: both prompts share the same prefix,
// so Ollama can reuse the cached transcript for the second run.
const header = 'Below is the auto-caption transcript of a city council meeting. Each line starts with a [mm:ss] timestamp.\n\nTRANSCRIPT\n' + transcript + '\nEND OF TRANSCRIPT\n\n';

const tags = await (await fetch('http://localhost:11434/api/tags')).json();
const info = tags.models.find((m) => m.name === model);
if (!info) throw new Error('Model not installed: ' + model);

for (const p of prompts) {
  const prompt = header + p.instruction;
  const started = new Date().toISOString();
  const body = JSON.stringify({
    model,
    prompt,
    stream: true,
    keep_alive: '2m',
    options,
  });
  // node:http has no headers timeout; a slow laptop can take minutes on the prompt
  // before Ollama sends its first byte.
  let response = '';
  let out = {};
  await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: 11434, path: '/api/generate', method: 'POST', headers: { 'content-type': 'application/json' } },
      (res) => {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          buf += chunk;
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const j = JSON.parse(line);
            if (j.error) return reject(new Error(j.error));
            response += j.response || '';
            if (j.done) out = j;
          }
        });
        res.on('end', resolve);
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.end(body);
  });
  out.response = response;
  const file = join(here, `${model.replace(/[^a-z0-9.]+/gi, '_')}-${p.id}.json`);
  writeFileSync(file, JSON.stringify({
    model, digest: info.digest, prompt_id: p.id, started,
    options,
    prompt_eval_seconds: Math.round((out.prompt_eval_duration || 0) / 1e9),
    eval_seconds: Math.round((out.eval_duration || 0) / 1e9),
    prompt_eval_count: out.prompt_eval_count, eval_count: out.eval_count,
    total_seconds: Math.round((out.total_duration || 0) / 1e9),
    done_reason: out.done_reason,
    instruction: p.instruction,
    output: out.response,
  }, null, 2));
  console.log(p.id, 'done', out.prompt_eval_count, 'prompt tokens', out.eval_count, 'output tokens', Math.round((out.total_duration || 0) / 1e9), 's', out.done_reason);
}
