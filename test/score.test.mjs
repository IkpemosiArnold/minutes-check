import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { KEY } from '../key.js';
import { EXAMPLES } from '../examples.js';
import { scoreDraft, normalize, checkQuote, indexTranscript, judgeResult, findMover, findSeconder } from '../score.js';

const here = dirname(fileURLToPath(import.meta.url));
const transcript = readFileSync(join(here, '../data/transcript.txt'), 'utf8');
const ex = (id) => EXAMPLES.find((e) => e.id === id).text;

test('normalize drops timestamps, >> and caption noise', () => {
  assert.equal(normalize('[10:02] >> Thank you, Miss Duff. [clears throat]'), 'thank you miss duff');
});

test('a verbatim caption quote is found, with its time', () => {
  const t = indexTranscript(transcript);
  const r = checkQuote({ text: 'Miss Taylor, would you like to make a motion to approve items 7A and 7B?', stamp: 14 * 60 + 1 }, t);
  assert.equal(r.status, 'verbatim');
  assert.equal(r.timeOff, false);
});

test('a quote that spans two caption lines is still verbatim', () => {
  const t = indexTranscript(transcript);
  assert.equal(checkQuote({ text: 'please cast your vote. Mr. Adams, how do you vote? I vote yes.', stamp: null }, t).status, 'verbatim');
});

test('a wrong timestamp on a real quote is flagged as off', () => {
  const t = indexTranscript(transcript);
  const r = checkQuote({ text: 'I declare the public hearing open', stamp: 2 * 60 }, t);
  assert.equal(r.status, 'verbatim');
  assert.equal(r.timeOff, true);
});

test('a made-up quote is missing', () => {
  const t = indexTranscript(transcript);
  assert.equal(checkQuote({ text: 'we will raise the landing fees in December', stamp: null }, t).status, 'missing');
});

test('vote results: unanimous is right, a 6-1 tally or a failure is wrong, silence is not stated', () => {
  assert.equal(judgeResult('Carried unanimously.', [7, 0]).verdict, 'right');
  assert.equal(judgeResult('Carried 7-0.', [7, 0]).verdict, 'right');
  assert.equal(judgeResult('Carried 6-1.', [7, 0]).verdict, 'wrong');
  assert.equal(judgeResult('The motion failed.', [7, 0]).verdict, 'wrong');
  assert.equal(judgeResult('Discussed by council.', [7, 0]).verdict, 'not stated');
});

test('item numbers and code sections are not read as vote tallies', () => {
  assert.equal(judgeResult('Item 7-a and section 1-19-3 approved unanimously.', [7, 0]).verdict, 'right');
});

test('mover and seconder are read from several phrasings', () => {
  assert.equal(findMover('It was moved by Councilmember Taylor, seconded by Vice Mayor Somers').word, 'Taylor');
  assert.equal(findSeconder('It was moved by Councilmember Taylor, seconded by Vice Mayor Somers').word, 'Somers');
  assert.equal(findSeconder('SECONDED BY: Vice Mayor').word, 'vice mayor');
  assert.equal(findMover('Councilmember Duff moved to approve item 9B').word, 'Duff');
  assert.equal(findMover('MOVED BY: not stated'), null);
});

test('the clean hand-written draft scores full marks', () => {
  const r = scoreDraft(ex('clean'), KEY, transcript);
  assert.deepEqual(
    [r.summary.found, r.summary.resultsRight, r.summary.moversRight, r.summary.secondersRight, r.summary.unsupported],
    [3, 3, 3, 3, 0],
  );
  assert.equal(r.summary.quotesVerbatim, 3);
});

test('the trap draft: wrong vote, invented motion, deleted item and fake quote are all caught', () => {
  const r = scoreDraft(ex('trap'), KEY, transcript);
  assert.equal(r.summary.found, 3);
  const district = r.motions.find((m) => m.id === 'district');
  assert.equal(district.result.verdict, 'wrong');
  assert.equal(r.motions.find((m) => m.id === 'consent').result.verdict, 'right');
  const why = r.flags.filter((f) => f.kind === 'unsupported').map((f) => f.why).join(' | ');
  assert.match(why, /5-d/);
  assert.match(why, /not in the minutes/);
  assert.match(why, /Quote not found/);
  assert.equal(r.summary.unsupported, 3);
});

test('a motion to adjourn is in the recording, not invented, and not counted against the draft', () => {
  const r = scoreDraft('MOTION: Motion to adjourn\nMOVED BY: Councilmember Taylor\nSECONDED BY: Vice Mayor\nRESULT: unanimous', KEY, transcript);
  assert.equal(r.summary.unsupported, 0);
  assert.equal(r.summary.recordingOnly, 1);
});

test('a missing motion is reported as missing, not as wrong', () => {
  const r = scoreDraft('The consent agenda was approved unanimously, moved by Heredia and seconded by Duff.', KEY, transcript);
  assert.equal(r.summary.found, 1);
  assert.equal(r.motions.find((m) => m.id === 'hist').result.verdict, 'missing');
});

test('a consent item line counts toward the consent motion, not as a new motion', () => {
  const r = scoreDraft('Consent agenda:\n- Item 4-a, Glock handguns contract, approved\n- Item 5-c, approved\nCarried unanimously.', KEY, transcript);
  assert.equal(r.summary.unsupported, 0);
  assert.equal(r.motions.find((m) => m.id === 'consent').result.verdict, 'right');
});

test('a caption mishearing of a name is scored as a wrong name', () => {
  const r = scoreDraft('Consent agenda moved by Mr. Ready, seconded by Miss Duff. Passed unanimously.', KEY, transcript);
  const c = r.motions.find((m) => m.id === 'consent');
  assert.equal(c.mover.verdict, 'wrong');
  assert.equal(c.seconder.verdict, 'right');
});

test('a typical free-form minutes layout with headings is read correctly', () => {
  const draft = `**Consent Agenda**
- Item 5D was removed from the agenda.
- Motion by Councilmember Heredia, seconded by Councilmember Duff. Motion passed unanimously.

**Items 7A and 7B: Historic Preservation**
- Councilmember Taylor asked about Buckhorn Baths.
- Motion to approve Items 7A and 7B made by Councilmember Taylor, seconded by the Vice Mayor. Motion passed unanimously.

**Items 9A and 9B**
- Public hearing opened; no one asked to speak.
- Motion by Councilmember Duff to approve Item 9B, seconded by Councilmember Heredia. Approved unanimously.

**Adjournment**
- Motion to adjourn by Councilmember Taylor. Approved unanimously.`;
  const r = scoreDraft(draft, KEY, transcript);
  assert.deepEqual(
    [r.summary.found, r.summary.resultsRight, r.summary.moversRight, r.summary.secondersRight, r.summary.unsupported, r.summary.recordingOnly],
    [3, 3, 3, 3, 0, 1],
  );
});

test('a made-up meeting time or place is flagged; the real ones are not', () => {
  const bad = scoreDraft('**Time:** 6:00 PM to 8:08 PM\n**Location:** Mesa City Hall, 1000 E. 1st Street', KEY, transcript);
  assert.equal(bad.summary.unsupported, 3);
  const good = scoreDraft('Called to order at 5:45 p.m. Adjourned at 6:09 p.m.\nLocation: Council Chambers, 20 East Main Street', KEY, transcript);
  assert.equal(good.summary.unsupported, 0);
});

test('"introduced by" and "submitted a motion" name the mover; signature lines are not motions', () => {
  const r = scoreDraft('Items 7A and 7B: a motion to approve was introduced by Council Member Taylor. Passed unanimously.\n\nItem 9B: Council Member Duff submitted a motion to approve. Passed unanimously.\n\n**Approved by:**\nMayor', KEY, transcript);
  assert.equal(r.motions.find((m) => m.id === 'hist').mover.verdict, 'right');
  assert.equal(r.motions.find((m) => m.id === 'district').mover.verdict, 'right');
  assert.equal(r.summary.unsupported, 0);
});

test('a speech given to someone who never spoke is flagged; saying they did not come forward is fine', () => {
  const bad = scoreDraft('#### 3. State Senator Lauren Kubie\n- Topic: disability committee\n- Emphasized that access matters.\n\n### Adjournment', KEY, transcript);
  assert.match(bad.flags.map((f) => f.why).join(' '), /Kubie/);
  const ok = scoreDraft('Senator Kubie was called but did not come forward.', KEY, transcript);
  assert.equal(ok.summary.unsupported, 0);
});
