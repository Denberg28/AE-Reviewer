import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';

import { SUBJECTS, SUBJECT_CATEGORIES, resolveSubjectId, getSubjectById } from '../src/data/subjects.js';
import { SUBJECT_ICONS, subjectIcon } from '../src/js/components/icons.js';
import { evaluateAeExpression } from '../src/js/components/calculator.js';
import { parseDatasetBuffer, buildWorkbookObject } from '../src/js/io/spreadsheet.js';
import { escapeHtml, shuffleQuestionChoices } from '../src/js/utils.js';
import { AppStore, DEFAULT_PREFERENCES } from '../src/js/state.js';

const repoRoot = path.resolve(import.meta.dirname, '..');

function loadBundledQuestions() {
  return SUBJECTS.flatMap((sub) => {
    const filePath = path.join(repoRoot, 'src/data/questions', `${sub.id}.json`);
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  });
}

test('PRC AELE blueprint has 6 subjects totaling 100% across 3 exam days', () => {
  assert.equal(SUBJECTS.length, 6);
  assert.equal(SUBJECT_CATEGORIES.length, 3);
  const totalWeight = SUBJECTS.reduce((sum, s) => sum + s.weight, 0);
  assert.equal(totalWeight, 100);
  const dayTotal = SUBJECT_CATEGORIES.reduce((sum, c) => sum + c.totalWeight, 0);
  assert.equal(dayTotal, 100);

  // Resolution 04 (2026): Mathematics precedes Aerodynamics on Day 1
  assert.equal(SUBJECTS[0].id, 'math');
  assert.equal(SUBJECTS[1].id, 'aero');
  assert.equal(SUBJECTS[1].weight, 25);
});

test('Subject resolver handles names, codes, and spreadsheet aliases', () => {
  assert.equal(resolveSubjectId('MA'), 'math');
  assert.equal(resolveSubjectId('Aerodynamics'), 'aero');
  assert.equal(resolveSubjectId('ST'), 'structures');
  assert.equal(resolveSubjectId('Construction & Repair'), 'construction');
  assert.equal(resolveSubjectId('Aircraft Power Plant'), 'powerplant');
  assert.equal(resolveSubjectId('PD 1570'), 'ethics');
  assert.equal(resolveSubjectId('unknown-subject'), null);
});

test('Every AE subject has a bespoke vector SVG icon', () => {
  for (const sub of SUBJECTS) {
    assert.ok(SUBJECT_ICONS[sub.id], `Missing icon for ${sub.id}`);
    assert.match(subjectIcon(sub.id), /^<svg\b/);
  }
});

test('Bundled starter bank has 379 valid active items with balanced A-D answer distribution', () => {
  const questions = loadBundledQuestions();
  assert.equal(questions.length, 379);

  const seenIds = new Set();
  const globalDist = { 0: 0, 1: 0, 2: 0, 3: 0 };

  for (const q of questions) {
    assert.ok(q.id, 'Question missing id');
    assert.ok(!seenIds.has(q.id), `Duplicate question id: ${q.id}`);
    seenIds.add(q.id);
    assert.notEqual(q.id, 'ST005', 'Retired ST005 must not be in active bank');
    assert.ok(getSubjectById(q.subjectId), `Invalid subjectId ${q.subjectId}`);
    assert.ok(q.question.length > 5, `Empty question stem for ${q.id}`);
    assert.ok(Array.isArray(q.choices) && q.choices.length >= 3, `Too few choices for ${q.id}`);
    assert.ok(
      Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.choices.length,
      `Out-of-range correctIndex for ${q.id}`
    );
    assert.ok(q.sourceOrigin, `Missing sourceOrigin for ${q.id}`);
    globalDist[q.correctIndex] = (globalDist[q.correctIndex] || 0) + 1;
  }

  // Ensure answers are genuinely distributed across A, B, C, D (never all letter A)
  for (const idx of [0, 1, 2, 3]) {
    assert.ok(globalDist[idx] >= 60, `Expected balanced distribution for choice index ${idx}, got ${globalDist[idx]}`);
  }
});

test('shuffleQuestionChoices preserves correct answer text and avoids previous letter slot', () => {
  const sample = {
    id: 'TEST-1',
    question: '2 + 2 = ?',
    choices: ['4', '3', '5', '6'],
    correctIndex: 0,
  };

  for (let i = 0; i < 30; i += 1) {
    const shuffled = shuffleQuestionChoices(sample, { avoidCorrectIndex: 0 });
    assert.equal(shuffled.choices[shuffled.correctIndex], '4');
    assert.notEqual(shuffled.correctIndex, 0, 'Should move correct answer away from previous letter slot');
    assert.equal(shuffled.choices.length, 4);
  }
});

test('escapeHtml safely escapes HTML special characters', () => {
  assert.equal(escapeHtml('x < 5 & y > 2 "ok"'), 'x &lt; 5 &amp; y &gt; 2 &quot;ok&quot;');
});

test('AppStore defaults to shuffled choices, clean titles, safe re-queue shifting, honest retry, and topic breakdown', () => {
  assert.equal(DEFAULT_PREFERENCES.shuffleChoices, true);

  const testStore = new AppStore();
  const started = testStore.startSmartReviewSession({ subjectId: 'math', targetCount: 6 });
  assert.equal(started.ok, true);
  assert.equal(testStore.activeSession.title, 'Mathematics');
  assert.ok(!/smart recall/i.test(testStore.activeSession.title));

  // Jump ahead and answer index 4 first to verify index-shift integrity when index 0 gets re-queued at index 4
  testStore.goToQuestion(4);
  const item4 = testStore.activeSession.items[4];
  testStore.selectAnswer(item4.correctIndex);
  assert.equal(testStore.activeSession.answers[4].isCorrect, true);

  // Return to index 0 and intentionally answer WRONG
  testStore.goToQuestion(0);
  const item0 = testStore.activeSession.items[0];
  const wrongIdx = item0.choices.findIndex((_, i) => i !== item0.correctIndex);
  const missOutcome = testStore.selectAnswer(wrongIdx);
  assert.equal(missOutcome.isCorrect, false);
  assert.equal(missOutcome.requeued, true);

  // Re-queued copy inserted at index 4 -> original answered item4 must have shifted to index 5!
  assert.equal(testStore.activeSession.items[4].id, item0.id);
  assert.equal(testStore.activeSession.items[4].isRequeued, true);
  assert.notEqual(testStore.activeSession.items[4].correctIndex, item0.correctIndex);
  assert.equal(testStore.activeSession.answers[4], undefined);
  assert.equal(testStore.activeSession.answers[5].isCorrect, true);

  // Immediate same-card retry should NOT falsely promote box above 1
  const retryRes = testStore.retryCurrentQuestion();
  assert.equal(retryRes.ok, true);
  const retriedItem0 = testStore.activeSession.items[0];
  testStore.selectAnswer(retriedItem0.correctIndex);
  assert.equal(testStore.getQuestionBox(item0.id), 1);

  // Answering the delayed re-queued card at index 4 correctly DOES recover mastery to Box 2
  testStore.goToQuestion(4);
  const requeuedCopy = testStore.activeSession.items[4];
  const recOutcome = testStore.selectAnswer(requeuedCopy.correctIndex);
  assert.equal(recOutcome.recovered, true);
  assert.equal(testStore.getQuestionBox(item0.id), 2);

  // Think-First mode toggle and reveal
  assert.equal(testStore.toggleSessionRecallFirst(), true);
  testStore.goToQuestion(1);
  assert.equal(testStore.activeSession.revealedChoices[1], undefined);
  testStore.revealCurrentChoices();
  assert.equal(testStore.activeSession.revealedChoices[1], true);

  // Finish session and verify topicBreakdown & recovery stats
  const result = testStore.finishSession('submitted');
  assert.ok(Array.isArray(result.topicBreakdown) && result.topicBreakdown.length > 0);
  assert.equal(result.requeuedCount, 1);
  assert.equal(result.recoveredCount, 1);
  testStore.stopActiveTimer();
});

test('AppStore flags items missed 2+ times as Trouble items and surfaces recommendations', () => {
  const testStore = new AppStore();
  testStore.startSmartReviewSession({ subjectId: 'aero', targetCount: 4 });
  const item = testStore.activeSession.items[0];
  const wrong1 = item.choices.findIndex((_, i) => i !== item.correctIndex);
  testStore.selectAnswer(wrong1);
  assert.equal(testStore.isTroubleItem(item.id), false);

  // Miss the re-queued copy too (2nd lapse -> Trouble item)
  const rqIdx = testStore.activeSession.items.findIndex((it, idx) => idx > 0 && it.id === item.id);
  assert.ok(rqIdx > 0);
  testStore.goToQuestion(rqIdx);
  const rqItem = testStore.activeSession.items[rqIdx];
  const wrong2 = rqItem.choices.findIndex((_, i) => i !== rqItem.correctIndex);
  testStore.selectAnswer(wrong2);

  assert.equal(testStore.isTroubleItem(item.id), true);
  const rec = testStore.getNextBestRecommendation();
  assert.equal(rec.troubleCount, 1);
  assert.ok(rec.weakestTopic);
  assert.equal(rec.weakestTopic.subjectId, 'aero');

  testStore.abandonSession();
});

test('AE scientific calculator evaluates arithmetic, trig (DEG/RAD), roots, powers, unary ops, and rejects injection without eval', () => {
  assert.equal(evaluateAeExpression('0.5 * 1.225 * 40^2'), '980');
  assert.equal(evaluateAeExpression('-5 + 3 * (2 + 4)'), '13');
  assert.equal(evaluateAeExpression('2^3^2'), '512');
  assert.equal(evaluateAeExpression('sin(30)', { angleMode: 'DEG' }), '0.5');
  assert.equal(evaluateAeExpression('cos(60)', { angleMode: 'DEG' }), '0.5');
  assert.equal(evaluateAeExpression('sin(pi / 2)', { angleMode: 'RAD' }), '1');
  assert.equal(evaluateAeExpression('sqrt(144) + log(100) + abs(-3)'), '17');
  assert.equal(evaluateAeExpression('process.exit(1)'), 'Error');
  assert.equal(evaluateAeExpression('window.alert(1)'), 'Error');
  assert.equal(evaluateAeExpression('constructor.constructor("return 1")()'), 'Error');
  assert.equal(evaluateAeExpression('1'.repeat(300)), 'Error');
});

test('Security posture: no eval/Function, strict CSP without unsafe-eval, Electron sandbox enabled, and About attribution present', () => {
  const calcSrc = fs
    .readFileSync(path.join(repoRoot, 'src/js/components/calculator.js'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.ok(!/\bnew\s+Function\b|\bFunction\s*\(|\beval\s*\(/.test(calcSrc), 'calculator.js must not use eval/Function');

  const htmlSrc = fs.readFileSync(path.join(repoRoot, 'src/index.html'), 'utf-8');
  assert.ok(!htmlSrc.includes('unsafe-eval'), 'CSP must not allow unsafe-eval');
  assert.ok(htmlSrc.includes('id="nav-about"'), 'About nav item must exist in index.html');

  const mainSrc = fs.readFileSync(path.join(repoRoot, 'electron/main.cjs'), 'utf-8');
  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /setWindowOpenHandler/);

  const aboutSrc = fs.readFileSync(path.join(repoRoot, 'src/js/views/about.js'), 'utf-8');
  assert.ok(aboutSrc.includes('Engr. Marlou T. Dy, MSc'));
  assert.ok(aboutSrc.includes('Aeronautical Academy of the Philippines (AAP), Inc.'));
  assert.ok(aboutSrc.includes('Antigravity Neon'));
  assert.ok(aboutSrc.includes('2026'));
});

test('Spreadsheet parser round-trips Excel workbooks and imports AE-Prepware bank.json payloads', () => {
  const sample = loadBundledQuestions().slice(0, 12);
  const wb = buildWorkbookObject(sample, { isTemplate: false });
  const bytes = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));

  const parsedXlsx = parseDatasetBuffer({ fileName: 'test-ae.xlsx', bytes });
  assert.equal(parsedXlsx.questions.length, 12);
  assert.equal(parsedXlsx.skipped, 0);
  assert.equal(parsedXlsx.questions[0].subjectId, sample[0].subjectId);
  assert.equal(parsedXlsx.questions[0].correctIndex, sample[0].correctIndex);

  // Test AE-Prepware bank.json schema compatibility (prompt + answer index + active:false filtering)
  const prepwarePayload = {
    sources: { lift: { title: 'NASA Glenn', locator: 'Lift equation' } },
    questions: [
      {
        id: 'AD999',
        subject: 'aero',
        topic: 'Lift',
        origin: 'AI',
        source: 'lift',
        prompt: 'What is dynamic pressure at 10 m/s with density 1.2 kg/m^3?',
        choices: ['60 Pa', '120 Pa', '30 Pa', '15 Pa'],
        answer: 0,
        explanation: 'q = 0.5 * 1.2 * 100 = 60 Pa.',
      },
      {
        id: 'ST005',
        subject: 'structures',
        prompt: 'Retired item',
        choices: ['A', 'B'],
        answer: 0,
        active: false,
      },
    ],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(prepwarePayload));
  const parsedJson = parseDatasetBuffer({ fileName: 'bank.json', bytes: jsonBytes });
  assert.equal(parsedJson.questions.length, 1);
  assert.equal(parsedJson.skipped, 1);
  assert.equal(parsedJson.questions[0].id, 'AD999');
  assert.equal(parsedJson.questions[0].reference, 'NASA Glenn (Lift equation)');
});

test('Desktop application icons exist and are non-empty', () => {
  for (const rel of ['build/icon.svg', 'build/icon.png', 'build/icon.ico', 'src/assets/icon.png']) {
    const stat = fs.statSync(path.join(repoRoot, rel));
    assert.ok(stat.size > 500, `${rel} is unexpectedly small`);
  }
});

test('AppStore syncs cleanly from database/bank-sync.json while preserving custom items and progress', () => {
  const manifestPath = path.join(repoRoot, 'database/bank-sync.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.questions.length, 379);

  const testStore = new AppStore();
  testStore.addCustomQuestion({
    subjectId: 'math',
    topic: 'Custom Topic',
    question: 'What is 10 + 15?',
    choices: ['25', '20', '30', '35'],
    correctIndex: 0,
  });
  testStore.saveNote('MA001', 'Keep my note');
  testStore.toggleFlag('MA001');

  const syncRes = testStore.syncFromHubPayload(manifest, { sourceUrl: 'https://example.com/bank-sync.json' });
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.count, 379);
  assert.equal(testStore.getSyncStatus().isSynced, true);
  assert.equal(testStore.getAllQuestions().length, 380); // 379 synced + 1 custom preserved
  assert.equal(testStore.getNote('MA001'), 'Keep my note');
  assert.equal(testStore.isFlagged('MA001'), true);

  // Exporting and merging progress backup works across devices
  const backup = testStore.exportProgressBackup();
  assert.equal(backup.type, 'ae-reviewer-progress-backup');

  const secondDevice = new AppStore();
  secondDevice.saveNote('AD001', 'Device 2 note');
  const mergeRes = secondDevice.importProgressBackup(backup, { mode: 'merge' });
  assert.equal(mergeRes.ok, true);
  assert.equal(secondDevice.getNote('MA001'), 'Keep my note');
  assert.equal(secondDevice.getNote('AD001'), 'Device 2 note');
  assert.equal(secondDevice.isFlagged('MA001'), true);
});

test('Admin-only question editing blocks non-admin access, updates text and correct answer, reverts, and rotates passcode', async () => {
  const testStore = new AppStore();
  const original = testStore.getQuestionById('AD001');
  assert.ok(original);

  // Blocked while locked (non-admin)
  const blocked = testStore.updateQuestion('AD001', {
    question: 'Unauthorized edit',
    choices: ['1', '2'],
    correctIndex: 0,
  });
  assert.equal(blocked.ok, false);
  assert.equal(testStore.getQuestionById('AD001').question, original.question);

  // Wrong passcode rejected
  const badLogin = await testStore.unlockAdmin('wrong-passcode');
  assert.equal(badLogin.ok, false);
  assert.equal(testStore.isAdminUnlocked, false);

  // Valid admin login unlocks editing
  const goodLogin = await testStore.unlockAdmin('aap-admin-2026');
  assert.equal(goodLogin.ok, true);
  assert.equal(testStore.isAdminUnlocked, true);

  // Edit bundled question text, choices, and correct answer
  const editRes = testStore.updateQuestion('AD001', {
    question: 'Updated dynamic pressure prompt for admin check?',
    choices: ['750 Pa', '1,500 Pa', '3,000 Pa', '600 Pa'],
    correctIndex: 1,
    topic: 'Dynamic pressure',
    explanation: 'q = 0.5 * 1.2 * 50^2 = 1,500 Pa.',
  });
  assert.equal(editRes.ok, true);
  const updated = testStore.getQuestionById('AD001');
  assert.equal(updated.question, 'Updated dynamic pressure prompt for admin check?');
  assert.equal(updated.correctIndex, 1);
  assert.equal(updated.choices[updated.correctIndex], '1,500 Pa');
  assert.equal(updated.isEdited, true);

  // Revert edited question back to original
  const revRes = testStore.revertEditedQuestion('AD001');
  assert.equal(revRes.ok, true);
  assert.equal(testStore.getQuestionById('AD001').question, original.question);

  // Rotate admin passcode and verify old passcode no longer works
  const rotRes = await testStore.changeAdminPasscode('aap-admin-2026', 'faculty-new-99');
  assert.equal(rotRes.ok, true);
  testStore.lockAdmin();
  assert.equal(testStore.isAdminUnlocked, false);
  assert.equal((await testStore.unlockAdmin('aap-admin-2026')).ok, false);
  assert.equal((await testStore.unlockAdmin('faculty-new-99')).ok, true);
});
