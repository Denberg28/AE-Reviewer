import { SUBJECTS } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon } from './icons.js';
import { showToast } from './toast.js';
import { escapeHtml } from '../utils.js';

const LETTERS = ['A', 'B', 'C', 'D'];

function closeModalRoot(modalRoot, onKeyDown) {
  if (onKeyDown) window.removeEventListener('keydown', onKeyDown);
  modalRoot.classList.remove('open');
  modalRoot.setAttribute('aria-hidden', 'true');
  modalRoot.innerHTML = '';
}

export function openAdminLoginModal({ onSuccess = null } = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.setAttribute('aria-hidden', 'false');
  modalRoot.classList.add('open');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-modal></div>
    <div class="modal-dialog modal-admin-login" role="dialog" aria-modal="true" aria-label="Admin Login">
      <div class="modal-header">
        <div>
          <h2 class="modal-title">${icon('lock')} Admin Login</h2>
          <p class="modal-subtitle">Enter the faculty admin passcode to edit question entries and answer keys.</p>
        </div>
        <button class="icon-btn" data-close-modal aria-label="Close">${icon('x')}</button>
      </div>

      <form id="admin-login-form">
        <div class="modal-body">
          <div class="form-group">
            <label class="form-label" for="admin-passcode-input">Admin Passcode</label>
            <input
              type="password"
              id="admin-passcode-input"
              class="form-input"
              placeholder="Enter admin passcode..."
              autocomplete="current-password"
              required
            />
            <div class="form-error-inline" id="admin-login-error" style="display:none;"></div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary" id="btn-admin-unlock-submit">
            ${icon('unlock')} Unlock Admin
          </button>
        </div>
      </form>
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModalRoot(modalRoot, onKeyDown);
  };
  window.addEventListener('keydown', onKeyDown);

  modalRoot.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => closeModalRoot(modalRoot, onKeyDown));
  });

  const input = modalRoot.querySelector('#admin-passcode-input');
  const errBox = modalRoot.querySelector('#admin-login-error');
  input?.focus();

  modalRoot.querySelector('#admin-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await store.unlockAdmin(input?.value || '');
    if (!res.ok) {
      if (errBox) {
        errBox.textContent = res.error || 'Invalid admin passcode.';
        errBox.style.display = 'block';
      }
      input?.select();
      return;
    }
    closeModalRoot(modalRoot, onKeyDown);
    showToast('Admin mode unlocked.', 'success', 2000);
    if (typeof onSuccess === 'function') onSuccess();
  });
}

export function openEditQuestionModal(questionId) {
  if (!store.isAdminUnlocked) {
    openAdminLoginModal({
      onSuccess: () => openEditQuestionModal(questionId),
    });
    return;
  }

  const q = store.getQuestionById(questionId);
  if (!q) {
    showToast('Question not found.', 'warning');
    return;
  }

  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const choices = Array.isArray(q.choices) ? q.choices : [];
  let selectedCorrect = Math.min(Math.max(0, Number(q.correctIndex) || 0), 3);

  modalRoot.setAttribute('aria-hidden', 'false');
  modalRoot.classList.add('open');
  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-close-modal></div>
    <div class="modal-dialog modal-edit-question" role="dialog" aria-modal="true" aria-label="Edit Question">
      <div class="modal-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="modal-title">${icon('edit')} Edit Question</h2>
            <span class="q-id-badge">${escapeHtml(q.id)}</span>
            ${q.isEdited ? `<span class="pill-navy">Edited</span>` : ''}
          </div>
          <p class="modal-subtitle">Update question text, choices, and correct answer (Admin only).</p>
        </div>
        <button class="icon-btn" data-close-modal aria-label="Close">${icon('x')}</button>
      </div>

      <form id="edit-question-form">
        <div class="modal-body edit-q-body">
          <div class="edit-q-meta-grid">
            <div class="form-group">
              <label class="form-label" for="eq-subject">Subject</label>
              <select id="eq-subject" class="form-select">
                ${SUBJECTS.map((s) => `
                  <option value="${s.id}" ${s.id === q.subjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>
                `).join('')}
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="eq-topic">Topic</label>
              <input type="text" id="eq-topic" class="form-input" value="${escapeHtml(q.topic || 'General')}" required />
            </div>

            <div class="form-group">
              <label class="form-label" for="eq-source">Source</label>
              <select id="eq-source" class="form-select">
                ${['IN', 'AI', 'Custom'].map((src) => {
                  const cur = q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI');
                  return `<option value="${src}" ${cur === src ? 'selected' : ''}>${src}</option>`;
                }).join('')}
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="eq-reference">Reference (optional)</label>
            <input type="text" id="eq-reference" class="form-input" value="${escapeHtml(q.reference || '')}" placeholder="Textbook, handbook, or statute..." />
          </div>

          <div class="form-group">
            <label class="form-label" for="eq-question">Question Text</label>
            <textarea id="eq-question" class="form-textarea" rows="3" required>${escapeHtml(q.question || '')}</textarea>
          </div>

          <div class="form-group">
            <label class="form-label">Answer Choices (select radio button for the correct answer)</label>
            <div class="choice-inputs" id="eq-choices-wrap">
              ${[0, 1, 2, 3].map((i) => `
                <div class="choice-input-row ${i === selectedCorrect ? 'is-correct-row' : ''}" data-eq-row="${i}">
                  <label class="radio-correct" title="Set ${LETTERS[i]} as correct answer">
                    <input type="radio" name="eq-correct" value="${i}" ${i === selectedCorrect ? 'checked' : ''} />
                    <span>${LETTERS[i]}</span>
                  </label>
                  <input
                    type="text"
                    id="eq-choice-${i}"
                    class="form-input"
                    value="${escapeHtml(choices[i] || '')}"
                    placeholder="Choice ${LETTERS[i]}${i >= 2 ? ' (optional)' : ''}"
                    ${i < 2 ? 'required' : ''}
                  />
                </div>
              `).join('')}
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="eq-explanation">Explanation (optional)</label>
            <textarea id="eq-explanation" class="form-textarea" rows="2" placeholder="Formula, rule, or rationale...">${escapeHtml(q.explanation || '')}</textarea>
          </div>
        </div>

        <div class="modal-footer edit-q-footer">
          <div class="edit-q-footer-left">
            ${q.isEdited && !q.isCustom ? `
              <button type="button" class="btn btn-ghost btn-sm" id="btn-eq-revert">Revert Original</button>
            ` : ''}
          </div>
          <div class="edit-q-footer-right">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary" id="btn-eq-save">
              ${icon('check')} Save Changes
            </button>
          </div>
        </div>
      </form>
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeModalRoot(modalRoot, onKeyDown);
  };
  window.addEventListener('keydown', onKeyDown);

  modalRoot.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => closeModalRoot(modalRoot, onKeyDown));
  });

  // Live highlight of whichever choice row is marked correct
  modalRoot.querySelectorAll('input[name="eq-correct"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      selectedCorrect = Number(radio.value);
      modalRoot.querySelectorAll('[data-eq-row]').forEach((row) => {
        row.classList.toggle('is-correct-row', Number(row.dataset.eqRow) === selectedCorrect);
      });
    });
  });

  modalRoot.querySelector('#btn-eq-revert')?.addEventListener('click', () => {
    if (!window.confirm(`Revert ${q.id} back to its original bundled/synced text?`)) return;
    const res = store.revertEditedQuestion(q.id);
    if (res.ok) {
      closeModalRoot(modalRoot, onKeyDown);
      showToast(`Reverted ${q.id}.`, 'info');
    } else if (res.error) {
      showToast(res.error, 'warning');
    }
  });

  modalRoot.querySelector('#edit-question-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const subjectId = modalRoot.querySelector('#eq-subject').value;
    const topic = modalRoot.querySelector('#eq-topic').value;
    const sourceOrigin = modalRoot.querySelector('#eq-source').value;
    const reference = modalRoot.querySelector('#eq-reference').value;
    const questionText = modalRoot.querySelector('#eq-question').value;
    const explanation = modalRoot.querySelector('#eq-explanation').value;

    const rawChoices = [0, 1, 2, 3].map((i) => modalRoot.querySelector(`#eq-choice-${i}`).value.trim());
    const chosenSlot = Number(modalRoot.querySelector('input[name="eq-correct"]:checked')?.value ?? 0);

    if (!rawChoices[chosenSlot]) {
      showToast(`Choice ${LETTERS[chosenSlot]} is empty — enter text or pick another correct answer.`, 'warning', 3200);
      return;
    }

    // Build compact non-empty choice list while preserving exact selected choice index
    const compactedChoices = [];
    let mappedCorrectIndex = -1;
    rawChoices.forEach((text, i) => {
      if (text) {
        if (i === chosenSlot) mappedCorrectIndex = compactedChoices.length;
        compactedChoices.push(text);
      }
    });

    const res = store.updateQuestion(q.id, {
      subjectId,
      topic,
      sourceOrigin,
      reference,
      question: questionText,
      choices: compactedChoices,
      correctIndex: mappedCorrectIndex,
      explanation,
    });

    if (!res.ok) {
      showToast(res.error || 'Could not save changes.', 'warning');
      return;
    }

    if (subjectId !== store.selectedBankSubject) {
      store.selectedBankSubject = subjectId;
    }
    closeModalRoot(modalRoot, onKeyDown);
    showToast(`Saved ${q.id} (Answer: ${LETTERS[mappedCorrectIndex]}).`, 'success', 2400);
  });
}
