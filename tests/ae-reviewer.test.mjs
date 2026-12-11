import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';

import { SUBJECTS, SUBJECT_CATEGORIES, resolveSubjectId, getSubjectById } from '../src/data/subjects.js';
import { SUBJECT_ICONS, subjectIcon } from '../src/js/components/icons.js';
import { evaluateAeExpression } from '../src/js/components/calculator.js';
import { parseDatasetBuffer, buildWorkbookObject } from '../src/js/io/spreadsheet.js';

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

test('Bundled starter bank has 379 valid active items with unique IDs and valid keys', () => {
  const questions = loadBundledQuestions();
  assert.equal(questions.length, 379);

  const seenIds = new Set();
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
  }
});

test('AE scientific calculator evaluates arithmetic, trig (DEG/RAD), roots, powers, and rejects invalid input', () => {
  assert.equal(evaluateAeExpression('0.5 * 1.225 * 40^2'), '980');
  assert.equal(evaluateAeExpression('sin(30)', { angleMode: 'DEG' }), '0.5');
  assert.equal(evaluateAeExpression('cos(60)', { angleMode: 'DEG' }), '0.5');
  assert.equal(evaluateAeExpression('sin(pi / 2)', { angleMode: 'RAD' }), '1');
  assert.equal(evaluateAeExpression('sqrt(144) + log(100)'), '14');
  assert.equal(evaluateAeExpression('process.exit(1)'), 'Error');
  assert.equal(evaluateAeExpression('window.alert(1)'), 'Error');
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
