import * as XLSX from 'xlsx';
import { SUBJECTS, getCategoryById, getSubjectById, resolveSubjectId } from '../../data/subjects.js';
import { isElectronDesktop } from '../storage.js';

const LETTERS = ['A', 'B', 'C', 'D'];

function normalizeKey(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function pickField(rowObj, candidateKeys) {
  for (const key of candidateKeys) {
    if (rowObj[key] !== undefined && rowObj[key] !== null && String(rowObj[key]).trim() !== '') {
      return String(rowObj[key]).trim();
    }
  }
  return '';
}

function resolveCorrectIndex(rawAnswer, choices) {
  if (typeof rawAnswer === 'number' && Number.isInteger(rawAnswer)) {
    if (rawAnswer >= 0 && rawAnswer < choices.length) return rawAnswer;
  }
  const cleaned = String(rawAnswer ?? '').trim();
  if (!cleaned) return -1;

  // Match letter A/B/C/D (e.g. "A", "b.", "Choice B", "Option C")
  const letterMatch = cleaned.match(/^(?:choice\s*|option\s*)?([a-dA-D])\.?$/);
  if (letterMatch) {
    const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
    if (idx >= 0 && idx < choices.length) return idx;
  }

  // Match 1-based number (1..4)
  if (/^[1-4]$/.test(cleaned)) {
    const idx = Number(cleaned) - 1;
    if (idx >= 0 && idx < choices.length) return idx;
  }

  // Match exact choice text (case-insensitive)
  const lower = cleaned.toLowerCase();
  const exactIdx = choices.findIndex((c) => c.trim().toLowerCase() === lower);
  if (exactIdx >= 0) return exactIdx;

  return -1;
}

export function base64ToUint8Array(base64) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

/**
 * Parses an imported Excel (.xlsx/.xls), CSV (.csv), or JSON (.json) dataset
 * — including AE-Prepware bank.json exports — into normalized AE Reviewer items.
 */
const MAX_DATASET_BYTES = 25 * 1024 * 1024;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function parseDatasetBuffer({ fileName = '', bytes, defaultSubjectId = null }) {
  if (!bytes || bytes.byteLength > MAX_DATASET_BYTES) {
    throw new Error('Dataset exceeds the 25 MB limit.');
  }

  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (ext === 'json') {
    const text = new TextDecoder('utf-8').decode(bytes);
    const parsed = JSON.parse(text);
    const sourceCatalog = parsed && !Array.isArray(parsed) && parsed.sources ? parsed.sources : {};
    const arr = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(arr)) {
      throw new Error('JSON file must contain an array of question objects or an AE-Prepware bank.json payload.');
    }

    const questions = [];
    let skipped = 0;

    for (const item of arr) {
      if (!item || item.active === false || item.retired === true) {
        skipped += 1;
        continue;
      }
      const qText = String(item.question ?? item.prompt ?? '').trim();
      if (!qText) {
        skipped += 1;
        continue;
      }
      const subjectId = resolveSubjectId(item.subjectId || item.subject) || defaultSubjectId;
      if (!subjectId) {
        skipped += 1;
        continue;
      }
      const choices = Array.isArray(item.choices)
        ? item.choices.map((c) => String(c ?? '').trim()).filter(Boolean)
        : [item.choiceA, item.choiceB, item.choiceC, item.choiceD]
            .map((c) => String(c ?? '').trim())
            .filter(Boolean);

      if (choices.length < 2) {
        skipped += 1;
        continue;
      }

      let correctIndex = typeof item.correctIndex === 'number'
        ? item.correctIndex
        : typeof item.answer === 'number'
          ? item.answer
          : resolveCorrectIndex(item.correctAnswer ?? item.answer, choices);

      if (correctIndex < 0 || correctIndex >= choices.length) {
        skipped += 1;
        continue;
      }

      let reference = String(item.reference || '').trim();
      if (!reference && item.source && Object.prototype.hasOwnProperty.call(sourceCatalog, item.source)) {
        const meta = sourceCatalog[item.source];
        reference = meta.title && meta.locator ? `${meta.title} (${meta.locator})` : (meta.title || item.source);
      }

      questions.push({
        id: item.id ? String(item.id).trim() : '',
        subjectId,
        topic: String(item.topic || 'General').trim(),
        sourceOrigin: String(item.sourceOrigin || item.origin || 'Custom').trim(),
        reference,
        question: qText,
        choices,
        correctIndex,
        explanation: String(item.explanation || '').trim(),
      });
    }

    return { questions, skipped, format: 'JSON' };
  }

  // Excel (.xlsx, .xls) or CSV (.csv) — disable formula/HTML cell evaluation
  const workbook = XLSX.read(bytes, { type: 'array', cellFormula: false, cellHTML: false });
  const preferredSheet =
    workbook.SheetNames.find((n) => n.toLowerCase().includes('question')) ||
    workbook.SheetNames[0];

  if (!preferredSheet) {
    throw new Error('No worksheets found in the uploaded spreadsheet.');
  }

  const sheet = workbook.Sheets[preferredSheet];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  const questions = [];
  let skipped = 0;

  for (const rawRow of rawRows) {
    const row = Object.create(null);
    for (const [k, v] of Object.entries(rawRow)) {
      const norm = normalizeKey(k);
      if (norm && !FORBIDDEN_KEYS.has(norm)) {
        row[norm] = v;
      }
    }

    const qText = pickField(row, ['question', 'questionstem', 'stem', 'item', 'prompt']);
    if (!qText) continue;

    const rawSub = pickField(row, ['subject', 'subjectname', 'subjectid', 'category']);
    const subjectId = resolveSubjectId(rawSub) || defaultSubjectId;
    if (!subjectId) {
      skipped += 1;
      continue;
    }

    const cA = pickField(row, ['choicea', 'optiona', 'a', 'answera']);
    const cB = pickField(row, ['choiceb', 'optionb', 'b', 'answerb']);
    const cC = pickField(row, ['choicec', 'optionc', 'c', 'answerc']);
    const cD = pickField(row, ['choiced', 'optiond', 'd', 'answerd']);
    const choices = [cA, cB, cC, cD].filter(Boolean);

    if (choices.length < 2) {
      skipped += 1;
      continue;
    }

    const rawAns = pickField(row, ['correctanswer', 'answer', 'correct', 'key', 'correctchoice', 'correctletter']);
    const correctIndex = resolveCorrectIndex(rawAns, choices);
    if (correctIndex < 0) {
      skipped += 1;
      continue;
    }

    questions.push({
      id: pickField(row, ['id', 'questionid', 'code']),
      subjectId,
      topic: pickField(row, ['topic', 'subtopic', 'section', 'module']) || 'General',
      sourceOrigin: pickField(row, ['source', 'origin', 'sourceorigin', 'bank']) || 'IN',
      reference: pickField(row, ['reference', 'ref', 'locator', 'citation']),
      question: qText,
      choices,
      correctIndex,
      explanation: pickField(row, ['explanation', 'rationale', 'notes', 'note']),
    });
  }

  return { questions, skipped, format: ext.toUpperCase() || 'EXCEL' };
}

export function buildWorkbookObject(questions, { isTemplate = false } = {}) {
  const wb = XLSX.utils.book_new();

  const header = [
    'Subject',
    'Topic',
    'Question',
    'Choice A',
    'Choice B',
    'Choice C',
    'Choice D',
    'Correct Answer',
    'Explanation',
    'Reference',
    'Source',
    'ID',
  ];

  const rows = [header];

  if (isTemplate) {
    rows.push([
      'Aerodynamics',
      'Dynamic Pressure',
      'Example Question: At sea level (ρ = 1.225 kg/m³), what is the dynamic pressure at an airspeed of 40 m/s? (Replace or delete this example row)',
      '980 Pa',
      '490 Pa',
      '1,960 Pa',
      '245 Pa',
      'A',
      'q = 0.5 × ρ × V² = 0.5 × 1.225 × 40² = 980 Pa.',
      'NASA Glenn: Lift equation / ISA sea-level standard',
      'IN',
      'AD-CUSTOM-001',
    ]);
  } else {
    for (const q of questions) {
      const sub = getSubjectById(q.subjectId);
      const ch = q.choices || [];
      rows.push([
        sub ? sub.name : q.subjectId,
        q.topic || '',
        q.question || '',
        ch[0] || '',
        ch[1] || '',
        ch[2] || '',
        ch[3] || '',
        LETTERS[q.correctIndex] || 'A',
        q.explanation || '',
        q.reference || '',
        q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI'),
        q.id || '',
      ]);
    }
  }

  const wsQuestions = XLSX.utils.aoa_to_sheet(rows);
  wsQuestions['!cols'] = [
    { wch: 44 },
    { wch: 24 },
    { wch: 58 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 16 },
    { wch: 44 },
    { wch: 30 },
    { wch: 10 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsQuestions, 'Questions');

  const metaRows = [
    ['Valid Subject Name', 'Code', 'PRC Weight (%)', 'Exam Day', 'PRC Time Slot', 'Subject ID'],
    ...SUBJECTS.map((s) => {
      const cat = getCategoryById(s.category);
      return [
        s.name,
        s.code,
        `${s.weight}%`,
        cat ? cat.name : s.category,
        s.timeAllocationLabel,
        s.id,
      ];
    }),
    [],
    ['INSTRUCTIONS FOR UPLOADING AE DATASETS'],
    ['1. Add questions on the "Questions" tab starting at row 2 (replace or delete the example row).'],
    ['2. Subject: Enter any Valid Subject Name, Code (MA/AD/ST/CR/PP/EE), or leave blank to import into the selected tab.'],
    ['3. Choice A and Choice B are required. Choice C and Choice D are optional (leave Choice D blank for 3-choice items).'],
    ['4. Correct Answer: Enter A, B, C, or D (also accepts 1-4 or exact choice text).'],
    ['5. Source: Label provenance such as IN (Instructor), AI (AI Foundation), or Custom.'],
    ['6. Save as .xlsx, .csv, or .json (including AE-Prepware bank.json) and import via AE Reviewer -> Question Bank.'],
  ];
  const wsMeta = XLSX.utils.aoa_to_sheet(metaRows);
  wsMeta['!cols'] = [{ wch: 52 }, { wch: 8 }, { wch: 15 }, { wch: 38 }, { wch: 15 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsMeta, 'Subjects');

  return wb;
}

export async function exportQuestionsToExcel(questions, defaultName = 'AE-Question-Bank.xlsx', options = {}) {
  const wb = buildWorkbookObject(questions, options);
  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const bytes = new Uint8Array(outArray);

  if (isElectronDesktop() && window.electronAPI.exportFile) {
    const res = await window.electronAPI.exportFile({
      defaultName,
      content: uint8ArrayToBase64(bytes),
      encoding: 'base64',
      filters: [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }],
    });
    return !res.canceled;
  }

  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

export async function exportQuestionsToJson(questions, defaultName = 'AE-Question-Bank.json') {
  const content = JSON.stringify(questions, null, 2);

  if (isElectronDesktop() && window.electronAPI.exportFile) {
    const res = await window.electronAPI.exportFile({
      defaultName,
      content,
      encoding: 'utf8',
      filters: [{ name: 'JSON Files (*.json)', extensions: ['json'] }],
    });
    return !res.canceled;
  }

  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = defaultName;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}

export async function downloadExcelTemplate() {
  return exportQuestionsToExcel([], 'AE-Reviewer-Template.xlsx', { isTemplate: true });
}
