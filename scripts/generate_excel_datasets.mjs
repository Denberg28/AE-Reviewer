import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { buildWorkbookObject } from '../src/js/io/spreadsheet.js';

const repoRoot = path.resolve(import.meta.dirname, '..');
const questionsDir = path.join(repoRoot, 'src/data/questions');
const databaseDir = path.join(repoRoot, 'database');
fs.mkdirSync(databaseDir, { recursive: true });

const subjectFiles = ['math', 'aero', 'structures', 'construction', 'powerplant', 'ethics'];
const allQuestions = [];
for (const sid of subjectFiles) {
  const filePath = path.join(questionsDir, `${sid}.json`);
  const items = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  allQuestions.push(...items);
}

// 1. Generate clean Excel upload template
const templateWb = buildWorkbookObject([], { isTemplate: true });
const templatePath = path.join(databaseDir, 'AE-Reviewer-Template.xlsx');
XLSX.writeFile(templateWb, templatePath);

// 2. Generate full 379-item foundations dataset export
const datasetWb = buildWorkbookObject(allQuestions, { isTemplate: false });
const datasetPath = path.join(databaseDir, 'AE-Foundations-Dataset.xlsx');
XLSX.writeFile(datasetWb, datasetPath);

console.log(`Generated ${templatePath}`);
console.log(`Generated ${datasetPath} (${allQuestions.length} questions)`);
