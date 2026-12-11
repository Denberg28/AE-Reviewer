import { SUBJECTS, getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from '../components/icons.js';
import { isElectronDesktop } from '../storage.js';
import { showToast } from '../components/toast.js';
import {
  base64ToUint8Array,
  downloadExcelTemplate,
  exportQuestionsToExcel,
  exportQuestionsToJson,
  parseDatasetBuffer,
} from '../io/spreadsheet.js';

let bankSearch = '';
let bankPage = 1;
let importReplaceMode = false;
const PAGE_SIZE = 40;

export function renderBankManagerView(container) {
  const selectedSubject = store.selectedBankSubject || 'aero';
  const all = store.getAllQuestions();
  const subjectQuestions = all.filter((q) => q.subjectId === selectedSubject);
  const sub = getSubjectById(selectedSubject);
  const letters = ['A', 'B', 'C', 'D'];

  const qLower = bankSearch.trim().toLowerCase();
  const filtered = qLower
    ? subjectQuestions.filter((q) =>
        `${q.id} ${q.topic} ${q.sourceOrigin || ''} ${q.question} ${q.choices.join(' ')}`.toLowerCase().includes(qLower)
      )
    : subjectQuestions;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (bankPage > totalPages) bankPage = totalPages;
  const pageStart = (bankPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  container.innerHTML = `
    <div class="view-page bank-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">AE Question Bank &amp; Dataset Manager</h1>
          <p class="page-subtitle">
            Import instructor Excel spreadsheets (.xlsx/.csv) or AE-Prepware bank.json files, or export and manage your study bank.
          </p>
        </div>
        <div class="header-btn-group">
          <button class="btn btn-primary btn-sm" id="btn-download-template">
            ${icon('download')} Download Excel Template (.xlsx)
          </button>
        </div>
      </div>

      <!-- Import / Export Dataset Action Panel -->
      <section class="panel-card io-panel">
        <div class="io-grid">
          <div class="io-block">
            <div class="io-block-head">
              <strong>Import Dataset (Excel / CSV / JSON)</strong>
              <span class="muted">Supports .xlsx, .xls, .csv, .json &amp; AE-Prepware bank.json</span>
            </div>
            <p class="io-desc">
              Rows with a <code>Subject</code> column route automatically to their matching PRC AELE subject. Blank Subject cells import into <strong>${sub ? sub.name : 'selected subject'}</strong>.
            </p>
            <div class="io-controls">
              <button class="btn btn-navy btn-sm" id="btn-import-dataset">
                ${icon('upload')} Import Excel / CSV / JSON
              </button>
              <label class="inline-check">
                <input type="checkbox" id="chk-replace-mode" ${importReplaceMode ? 'checked' : ''} />
                <span>Replace existing questions in affected subject(s)</span>
              </label>
              <input
                type="file"
                id="hidden-dataset-input"
                accept=".xlsx,.xls,.csv,.json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,application/json"
                style="display:none;"
              />
            </div>
          </div>

          <div class="io-block">
            <div class="io-block-head">
              <strong>Export Question Bank</strong>
              <span class="muted">Compatible with the Excel upload template</span>
            </div>
            <p class="io-desc">
              Export <strong>${sub ? sub.shortName : ''}</strong> (${subjectQuestions.length} items) or the entire AE database (${all.length} items) for editing in Microsoft Excel or backup.
            </p>
            <div class="io-controls">
              <button class="btn btn-ghost btn-sm" id="btn-export-sub-xlsx" ${subjectQuestions.length === 0 ? 'disabled' : ''}>
                ${icon('download')} Export ${sub?.shortName} (.xlsx)
              </button>
              <button class="btn btn-ghost btn-sm" id="btn-export-all-xlsx" ${all.length === 0 ? 'disabled' : ''}>
                ${icon('download')} Export All (.xlsx)
              </button>
              <button class="btn btn-ghost btn-sm" id="btn-export-all-json" ${all.length === 0 ? 'disabled' : ''}>
                ${icon('download')} Export JSON
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Subject Tabs -->
      <section class="bank-subject-tabs">
        ${SUBJECTS.map((s) => {
          const count = store.getQuestionsBySubject(s.id).length;
          return `
            <button
              type="button"
              class="bank-sub-tab ${s.id === selectedSubject ? 'active' : ''}"
              data-bank-sub="${s.id}"
            >
              <strong>${s.shortName}</strong>
              <span class="bank-sub-count">${s.weight}% &middot; ${count} ${count === 1 ? 'item' : 'items'}</span>
            </button>
          `;
        }).join('')}
      </section>

      <div class="bank-two-col">
        <!-- Add Single Question Form -->
        <section class="panel-card">
          <div class="panel-head">
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="sub-icon-inline">${subjectIcon(selectedSubject)}</span>
              <h2>Add Question to ${sub ? sub.shortName : ''}</h2>
            </div>
            <span class="muted">PRC weight: ${sub?.weight}%</span>
          </div>

          <form id="add-question-form" class="bank-form">
            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label" for="bq-topic">Topic</label>
                <input type="text" id="bq-topic" class="form-input" placeholder="e.g., Compressible Flow, Beam Bending, PD 1570" />
              </div>
              <div class="form-group">
                <label class="form-label" for="bq-ref">Reference / Locator (Optional)</label>
                <input type="text" id="bq-ref" class="form-input" placeholder="e.g., NASA Glenn / FAA-H-8083 / PD 1570" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="bq-question">Question Stem</label>
              <textarea id="bq-question" class="form-textarea" rows="3" placeholder="Enter the multiple-choice question..." required></textarea>
            </div>

            <div class="form-group">
              <label class="form-label">Answer Choices (Choice D optional for 3-choice items)</label>
              <div class="choice-inputs">
                ${[0, 1, 2, 3].map((i) => `
                  <div class="choice-input-row">
                    <label class="radio-correct" title="Mark ${letters[i]} as correct answer">
                      <input type="radio" name="bq-correct" value="${i}" ${i === 0 ? 'checked' : ''} />
                      <span>${letters[i]}</span>
                    </label>
                    <input
                      type="text"
                      id="bq-choice-${i}"
                      class="form-input"
                      placeholder="Choice ${letters[i]}${i === 3 ? ' (Optional)' : ''}"
                      ${i < 2 ? 'required' : ''}
                    />
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="bq-explanation">Explanation (Optional)</label>
              <textarea id="bq-explanation" class="form-textarea" rows="2" placeholder="Explain the formula, principle, or statute..."></textarea>
            </div>

            <button type="submit" class="btn btn-primary">
              ${icon('plus')} Add to ${sub?.shortName} Bank
            </button>
          </form>
        </section>

        <!-- Loaded Questions List -->
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <h2>${sub?.name} (${subjectQuestions.length} loaded)</h2>
            </div>
            <div class="header-btn-group">
              ${subjectQuestions.length > 0 ? `
                <button class="btn btn-danger btn-xs" id="btn-clear-subject">Clear Subject</button>
              ` : ''}
              ${store.data.deletedDefaultIds.length > 0 ? `
                <button class="btn btn-ghost btn-xs" id="btn-restore-defaults">Restore Default AE Bank</button>
              ` : ''}
            </div>
          </div>

          ${subjectQuestions.length > 0 ? `
            <div class="bank-filter-bar">
              <input
                type="text"
                id="bank-filter-input"
                class="form-input"
                placeholder="Filter ${subjectQuestions.length} questions by keyword, topic, or ID..."
                value="${bankSearch.replace(/"/g, '&quot;')}"
              />
              ${totalPages > 1 ? `
                <div class="pager-controls">
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-bank-prev" ${bankPage <= 1 ? 'disabled' : ''}>Prev</button>
                  <span class="mono muted">${bankPage}/${totalPages}</span>
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-bank-next" ${bankPage >= totalPages ? 'disabled' : ''}>Next</button>
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div class="bank-list">
            ${pageItems.length === 0 ? `
              <div class="empty-state">
                ${subjectQuestions.length === 0
                  ? `This subject is currently blank (0 questions). Download the Excel Template above, add your questions, and click <strong>Import Excel / CSV / JSON</strong>.`
                  : 'No questions matched your filter.'}
              </div>
            ` : pageItems.map((q, idx) => `
              <div class="bank-q-row">
                <div class="bank-q-main">
                  <div class="q-tags">
                    <span class="q-id-badge">${q.id}</span>
                    <span class="q-topic-badge">${q.topic}</span>
                    <span class="source-badge">${q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI')}</span>
                  </div>
                  <p class="bank-q-text">${pageStart + idx + 1}. ${q.question}</p>
                  <div class="bank-q-ans">Correct: <strong>${letters[q.correctIndex] || 'A'}.</strong> ${q.choices[q.correctIndex]}</div>
                </div>
                <button class="icon-btn danger" data-del-q="${q.id}" title="Delete question" aria-label="Delete ${q.id}">
                  ${icon('trash')}
                </button>
              </div>
            `).join('')}
          </div>
        </section>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-bank-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.selectedBankSubject = btn.dataset.bankSub;
      bankSearch = '';
      bankPage = 1;
      renderBankManagerView(container);
    });
  });

  container.querySelector('#btn-download-template')?.addEventListener('click', async () => {
    const ok = await downloadExcelTemplate();
    if (ok) showToast('AE-Reviewer-Template.xlsx downloaded.', 'success');
  });

  container.querySelector('#chk-replace-mode')?.addEventListener('change', (e) => {
    importReplaceMode = e.target.checked;
  });

  const handleParsedBytes = (fileName, bytes) => {
    try {
      const { questions, skipped, format } = parseDatasetBuffer({
        fileName,
        bytes,
        defaultSubjectId: selectedSubject,
      });

      if (questions.length === 0) {
        showToast(
          `No valid questions found in ${fileName}. Check that Question, Choice A/B, and Correct Answer (A–D) columns are filled.`,
          'warning',
          4500
        );
        return;
      }

      const { added, affectedSubjects } = store.importQuestions(questions, {
        replaceSubjects: importReplaceMode,
      });

      if (affectedSubjects.length === 1) {
        store.selectedBankSubject = affectedSubjects[0];
      }
      bankPage = 1;
      showToast(
        `Imported ${added} question${added === 1 ? '' : 's'} from ${format}${skipped > 0 ? ` (${skipped} row${skipped === 1 ? '' : 's'} skipped)` : ''}.`,
        'success',
        4000
      );
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'warning', 4500);
    }
  };

  container.querySelector('#btn-import-dataset')?.addEventListener('click', async () => {
    if (isElectronDesktop() && window.electronAPI.importDataset) {
      const res = await window.electronAPI.importDataset();
      if (!res.canceled && res.base64) {
        handleParsedBytes(res.fileName, base64ToUint8Array(res.base64));
      }
    } else {
      container.querySelector('#hidden-dataset-input')?.click();
    }
  });

  container.querySelector('#hidden-dataset-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      handleParsedBytes(file.name, new Uint8Array(reader.result));
    };
    reader.readAsArrayBuffer(file);
  });

  container.querySelector('#btn-export-sub-xlsx')?.addEventListener('click', async () => {
    const safeName = (sub?.shortName || selectedSubject).replace(/[^a-zA-Z0-9_-]+/g, '-');
    const ok = await exportQuestionsToExcel(subjectQuestions, `AE-${safeName}-Dataset.xlsx`);
    if (ok) showToast(`Exported ${subjectQuestions.length} ${sub?.shortName} questions to Excel.`, 'success');
  });

  container.querySelector('#btn-export-all-xlsx')?.addEventListener('click', async () => {
    const ok = await exportQuestionsToExcel(all, 'AE-Full-Question-Bank.xlsx');
    if (ok) showToast(`Exported ${all.length} total questions to Excel.`, 'success');
  });

  container.querySelector('#btn-export-all-json')?.addEventListener('click', async () => {
    const ok = await exportQuestionsToJson(all, 'AE-Full-Question-Bank.json');
    if (ok) showToast(`Exported ${all.length} total questions to JSON.`, 'success');
  });

  container.querySelector('#add-question-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const topic = container.querySelector('#bq-topic').value || 'General';
    const reference = container.querySelector('#bq-ref').value;
    const question = container.querySelector('#bq-question').value;
    const explanation = container.querySelector('#bq-explanation').value;
    const rawChoices = [0, 1, 2, 3].map((i) => container.querySelector(`#bq-choice-${i}`).value.trim());
    const choices = rawChoices.filter(Boolean);
    const correctIndex = Number(container.querySelector('input[name="bq-correct"]:checked')?.value || 0);
    if (correctIndex >= choices.length) {
      showToast('Selected correct answer letter cannot be an empty choice.', 'warning');
      return;
    }

    store.addCustomQuestion({
      subjectId: selectedSubject,
      topic,
      sourceOrigin: 'Custom',
      reference,
      question,
      choices,
      correctIndex,
      explanation,
    });
    showToast(`Question added to ${sub?.name}.`, 'success');
  });

  const filterInput = container.querySelector('#bank-filter-input');
  filterInput?.addEventListener('input', (e) => {
    bankSearch = e.target.value;
    bankPage = 1;
    const pos = e.target.selectionStart;
    renderBankManagerView(container);
    const nextEl = container.querySelector('#bank-filter-input');
    if (nextEl) {
      nextEl.focus();
      nextEl.setSelectionRange(pos, pos);
    }
  });

  container.querySelector('#btn-bank-prev')?.addEventListener('click', () => {
    bankPage = Math.max(1, bankPage - 1);
    renderBankManagerView(container);
  });

  container.querySelector('#btn-bank-next')?.addEventListener('click', () => {
    bankPage = Math.min(totalPages, bankPage + 1);
    renderBankManagerView(container);
  });

  container.querySelectorAll('[data-del-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delQ;
      if (window.confirm(`Remove question ${id} from ${sub?.name}?`)) {
        store.deleteQuestion(id);
        showToast(`Question ${id} removed.`, 'info');
      }
    });
  });

  container.querySelector('#btn-clear-subject')?.addEventListener('click', () => {
    if (window.confirm(`Clear all ${subjectQuestions.length} questions from ${sub?.name} so it starts blank?`)) {
      store.clearSubjectQuestions(selectedSubject);
      bankPage = 1;
      showToast(`${sub?.name} cleared to blank questionnaire.`, 'info');
    }
  });

  container.querySelector('#btn-restore-defaults')?.addEventListener('click', () => {
    store.restoreDefaultQuestions();
    showToast('Default AE foundation question bank restored.', 'success');
  });
}
