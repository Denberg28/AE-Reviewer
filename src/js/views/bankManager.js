import { SUBJECTS, getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from '../components/icons.js';
import { isElectronDesktop } from '../storage.js';
import { showToast } from '../components/toast.js';
import { openAdminLoginModal, openEditQuestionModal } from '../components/adminModal.js';
import { escapeHtml } from '../utils.js';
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
  const syncStatus = store.getSyncStatus();
  const syncHubUrl = store.data.preferences.syncHubUrl || syncStatus.sourceUrl;

  container.innerHTML = `
    <div class="view-page bank-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Question Bank</h1>
          <p class="page-subtitle">Sync with the Test Bank Hub, import, export, or add questions.</p>
        </div>
        <div class="header-btn-group">
          ${store.isAdminUnlocked ? `
            <span class="pill-navy admin-status-pill">${icon('unlock')} Admin</span>
            <button class="btn btn-ghost btn-sm" id="btn-admin-lock" title="Lock admin editing">
              ${icon('lock')} Lock
            </button>
          ` : `
            <button class="btn btn-ghost btn-sm" id="btn-admin-login" title="Unlock admin account to edit entries">
              ${icon('lock')} Admin Login
            </button>
          `}
          <button class="btn btn-primary btn-sm" id="btn-download-template">
            ${icon('download')} Excel Template
          </button>
        </div>
      </div>

      <!-- Offline Desktop Sync with Streamlit Test Bank Hub -->
      <section class="panel-card sync-hub-panel">
        <div class="sync-hub-head">
          <div>
            <strong>Test Bank Hub Sync</strong>
            <span class="pill-navy mono" style="margin-left:8px;">
              ${syncStatus.isSynced ? `v${escapeHtml(syncStatus.bankVersion)}` : 'Bundled'}
            </span>
          </div>
          <span class="muted">
            ${syncStatus.isSynced && syncStatus.syncedAt
              ? `Last synced ${escapeHtml(new Date(syncStatus.syncedAt).toLocaleString())}`
              : 'Keeps progress, notes, and custom items intact'}
          </span>
        </div>
        <div class="sync-hub-controls">
          <input
            type="url"
            id="sync-hub-url-input"
            class="form-input"
            value="${escapeHtml(syncHubUrl)}"
            placeholder="https://raw.githubusercontent.com/.../database/bank-sync.json"
          />
          <button type="button" class="btn btn-primary btn-sm" id="btn-sync-hub-now">
            ${icon('retry')} Sync Now
          </button>
          ${syncStatus.isSynced ? `
            <button type="button" class="btn btn-ghost btn-sm" id="btn-reset-bundled">
              Use Bundled
            </button>
          ` : ''}
        </div>
      </section>

      <!-- Import / Export Panel -->
      <section class="panel-card io-panel">
        <div class="io-grid">
          <div class="io-block">
            <div class="io-block-head">
              <strong>Import</strong>
              <span class="muted">.xlsx, .csv, .json, or Hub sync pack</span>
            </div>
            <p class="io-desc">
              Matches the <code>Subject</code> column automatically. Blank rows go to <strong>${escapeHtml(sub ? sub.shortName : 'this subject')}</strong>.
            </p>
            <div class="io-controls">
              <button class="btn btn-navy btn-sm" id="btn-import-dataset">
                ${icon('upload')} Import File
              </button>
              <label class="inline-check">
                <input type="checkbox" id="chk-replace-mode" ${importReplaceMode ? 'checked' : ''} />
                <span>Replace existing</span>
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
              <strong>Export</strong>
              <span class="muted">Excel or JSON backup</span>
            </div>
            <p class="io-desc">
              Save <strong>${escapeHtml(sub ? sub.shortName : '')}</strong> (${subjectQuestions.length}) or all subjects (${all.length}).
            </p>
            <div class="io-controls">
              <button class="btn btn-ghost btn-sm" id="btn-export-sub-xlsx" ${subjectQuestions.length === 0 ? 'disabled' : ''}>
                ${icon('download')} ${escapeHtml(sub?.shortName || '')} (.xlsx)
              </button>
              <button class="btn btn-ghost btn-sm" id="btn-export-all-xlsx" ${all.length === 0 ? 'disabled' : ''}>
                ${icon('download')} All (.xlsx)
              </button>
              <button class="btn btn-ghost btn-sm" id="btn-export-all-json" ${all.length === 0 ? 'disabled' : ''}>
                ${icon('download')} JSON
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
              <strong>${escapeHtml(s.shortName)}</strong>
              <span class="bank-sub-count">${s.weight}% &middot; ${count}</span>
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
              <h2>Add Question</h2>
            </div>
            <span class="muted">${escapeHtml(sub?.shortName || '')}</span>
          </div>

          <form id="add-question-form" class="bank-form">
            <div class="form-row-2">
              <div class="form-group">
                <label class="form-label" for="bq-topic">Topic</label>
                <input type="text" id="bq-topic" class="form-input" placeholder="e.g., Compressible Flow, Beams" />
              </div>
              <div class="form-group">
                <label class="form-label" for="bq-ref">Reference (optional)</label>
                <input type="text" id="bq-ref" class="form-input" placeholder="e.g., NASA Glenn / PD 1570" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="bq-question">Question</label>
              <textarea id="bq-question" class="form-textarea" rows="3" placeholder="Enter question..." required></textarea>
            </div>

            <div class="form-group">
              <label class="form-label">Choices (mark correct answer)</label>
              <div class="choice-inputs">
                ${[0, 1, 2, 3].map((i) => `
                  <div class="choice-input-row">
                    <label class="radio-correct" title="Mark ${letters[i]} as answer">
                      <input type="radio" name="bq-correct" value="${i}" ${i === 0 ? 'checked' : ''} />
                      <span>${letters[i]}</span>
                    </label>
                    <input
                      type="text"
                      id="bq-choice-${i}"
                      class="form-input"
                      placeholder="Choice ${letters[i]}${i === 3 ? ' (optional)' : ''}"
                      ${i < 2 ? 'required' : ''}
                    />
                  </div>
                `).join('')}
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="bq-explanation">Explanation (optional)</label>
              <textarea id="bq-explanation" class="form-textarea" rows="2" placeholder="Formula, rule, or reason..."></textarea>
            </div>

            <button type="submit" class="btn btn-primary">
              ${icon('plus')} Add Question
            </button>
          </form>
        </section>

        <!-- Loaded Questions List -->
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <h2>${escapeHtml(sub?.name || '')} (${subjectQuestions.length})</h2>
            </div>
            <div class="header-btn-group">
              ${subjectQuestions.length > 0 ? `
                <button class="btn btn-danger btn-xs" id="btn-clear-subject">Clear</button>
              ` : ''}
              ${store.data.deletedDefaultIds.length > 0 ? `
                <button class="btn btn-ghost btn-xs" id="btn-restore-defaults">Restore Defaults</button>
              ` : ''}
            </div>
          </div>

          ${subjectQuestions.length > 0 ? `
            <div class="bank-filter-bar">
              <input
                type="text"
                id="bank-filter-input"
                class="form-input"
                placeholder="Filter by keyword, topic, or ID..."
                value="${escapeHtml(bankSearch)}"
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
                  ? 'No questions in this subject. Import a file or add one on the left.'
                  : 'No matching questions.'}
              </div>
            ` : pageItems.map((q, idx) => `
              <div class="bank-q-row">
                <div class="bank-q-main">
                  <div class="q-tags">
                    <span class="q-id-badge">${escapeHtml(q.id)}</span>
                    <span class="q-topic-badge">${escapeHtml(q.topic)}</span>
                    <span class="source-badge">${escapeHtml(q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI'))}</span>
                    ${q.isEdited ? `<span class="pill-navy" style="font-size:10px;padding:1px 6px;">Edited</span>` : ''}
                  </div>
                  <p class="bank-q-text">${pageStart + idx + 1}. ${escapeHtml(q.question)}</p>
                  <div class="bank-q-ans">Answer: <strong>${letters[q.correctIndex] || 'A'}.</strong> ${escapeHtml(q.choices[q.correctIndex])}</div>
                </div>
                <div class="bank-q-actions">
                  ${store.isAdminUnlocked ? `
                    <button class="icon-btn" data-edit-q="${escapeHtml(q.id)}" title="Edit question (Admin)" aria-label="Edit ${escapeHtml(q.id)}">
                      ${icon('edit')}
                    </button>
                  ` : ''}
                  <button class="icon-btn danger" data-del-q="${escapeHtml(q.id)}" title="Delete" aria-label="Delete ${escapeHtml(q.id)}">
                    ${icon('trash')}
                  </button>
                </div>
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
    if (ok) showToast('Template downloaded.', 'success');
  });

  container.querySelector('#sync-hub-url-input')?.addEventListener('change', (e) => {
    const val = e.target.value.trim();
    if (val) store.updatePreferences({ syncHubUrl: val });
  });

  container.querySelector('#btn-sync-hub-now')?.addEventListener('click', async () => {
    const urlInput = container.querySelector('#sync-hub-url-input');
    const url = (urlInput?.value || store.data.preferences.syncHubUrl || '').trim();
    if (!url) {
      showToast('Enter a Hub sync URL first.', 'warning');
      return;
    }
    store.updatePreferences({ syncHubUrl: url });

    const btn = container.querySelector('#btn-sync-hub-now');
    if (btn) btn.disabled = true;
    showToast('Checking Test Bank Hub...', 'info', 1800);

    try {
      let payload = null;
      if (isElectronDesktop() && window.electronAPI.fetchSyncBank) {
        const res = await window.electronAPI.fetchSyncBank(url);
        if (!res.ok) throw new Error(res.error || 'Sync failed.');
        payload = res.payload;
      } else {
        const resp = await fetch(url, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        payload = await resp.json();
      }

      const outcome = store.syncFromHubPayload(payload, { sourceUrl: url });
      if (!outcome.ok) {
        showToast(outcome.error, 'warning', 4000);
        return;
      }
      bankPage = 1;
      showToast(
        outcome.unchanged
          ? `Already up to date (v${outcome.bankVersion} · ${outcome.count} items).`
          : `Synced v${outcome.bankVersion} (${outcome.count} items).`,
        'success',
        3500
      );
    } catch (err) {
      showToast(`Sync failed: ${err.message}. Use Import File for offline sync.`, 'warning', 4500);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  container.querySelector('#btn-reset-bundled')?.addEventListener('click', () => {
    if (window.confirm('Switch back to the bundled starter bank? Your progress and custom questions are kept.')) {
      store.resetToBundledBank();
      bankPage = 1;
      showToast('Restored bundled question bank.', 'info');
    }
  });

  container.querySelector('#chk-replace-mode')?.addEventListener('change', (e) => {
    importReplaceMode = e.target.checked;
  });

  const handleParsedBytes = (fileName, bytes) => {
    try {
      // Auto-detect official Hub bank-sync.json packs for non-destructive offline sync
      if (fileName.toLowerCase().endsWith('.json')) {
        try {
          const maybeSync = JSON.parse(new TextDecoder('utf-8').decode(bytes));
          if (maybeSync && maybeSync.schemaVersion === 1 && maybeSync.bankVersion && Array.isArray(maybeSync.questions)) {
            const syncRes = store.syncFromHubPayload(maybeSync, { sourceUrl: `Offline file: ${fileName}` });
            if (syncRes.ok) {
              bankPage = 1;
              showToast(`Offline sync applied: v${syncRes.bankVersion} (${syncRes.count} items).`, 'success', 3800);
              return;
            }
          }
        } catch {
          // Fall through to standard dataset parser
        }
      }

      const { questions, skipped, format } = parseDatasetBuffer({
        fileName,
        bytes,
        defaultSubjectId: selectedSubject,
      });

      if (questions.length === 0) {
        showToast(`No valid questions found in ${fileName}.`, 'warning', 4000);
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
        `Imported ${added} from ${format}${skipped > 0 ? ` (${skipped} skipped)` : ''}.`,
        'success',
        3500
      );
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'warning', 4000);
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
    if (ok) showToast(`Exported ${subjectQuestions.length} items.`, 'success');
  });

  container.querySelector('#btn-export-all-xlsx')?.addEventListener('click', async () => {
    const ok = await exportQuestionsToExcel(all, 'AE-Full-Question-Bank.xlsx');
    if (ok) showToast(`Exported ${all.length} items.`, 'success');
  });

  container.querySelector('#btn-export-all-json')?.addEventListener('click', async () => {
    const ok = await exportQuestionsToJson(all, 'AE-Full-Question-Bank.json');
    if (ok) showToast(`Exported ${all.length} items.`, 'success');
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
      showToast('Correct answer cannot be empty.', 'warning');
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
    showToast('Question added.', 'success');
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

  container.querySelector('#btn-admin-login')?.addEventListener('click', () => {
    openAdminLoginModal();
  });

  container.querySelector('#btn-admin-lock')?.addEventListener('click', () => {
    store.lockAdmin();
    showToast('Admin mode locked.', 'info', 1800);
  });

  container.querySelectorAll('[data-edit-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openEditQuestionModal(btn.dataset.editQ);
    });
  });

  container.querySelectorAll('[data-del-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.delQ;
      if (window.confirm(`Delete ${id}?`)) {
        store.deleteQuestion(id);
        showToast('Deleted.', 'info');
      }
    });
  });

  container.querySelector('#btn-clear-subject')?.addEventListener('click', () => {
    if (window.confirm(`Clear all ${subjectQuestions.length} items from ${sub?.name}?`)) {
      store.clearSubjectQuestions(selectedSubject);
      bankPage = 1;
      showToast('Subject cleared.', 'info');
    }
  });

  container.querySelector('#btn-restore-defaults')?.addEventListener('click', () => {
    store.restoreDefaultQuestions();
    showToast('Defaults restored.', 'success');
  });
}
