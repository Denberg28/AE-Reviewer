import { store } from '../state.js';
import { isElectronDesktop } from '../storage.js';
import { icon } from '../components/icons.js';
import { showToast } from '../components/toast.js';
import { openAdminLoginModal } from '../components/adminModal.js';
import { escapeHtml } from '../utils.js';

export async function renderPreferencesView(container) {
  const prefs = store.data.preferences;
  let storePath = 'Browser LocalStorage';
  if (isElectronDesktop()) {
    try {
      storePath = await window.electronAPI.getStorePath();
    } catch {
      storePath = '%APPDATA%\\AE-Reviewer\\ae-reviewer-data.json';
    }
  }

  container.innerHTML = `
    <div class="view-page prefs-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Settings</h1>
          <p class="page-subtitle">Study rules, recall aids, and local data.</p>
        </div>
      </div>

      <div class="prefs-grid">
        <section class="panel-card">
          <div class="panel-head">
            <h2>Study &amp; Exam</h2>
          </div>

          <div class="pref-list">
            <div class="pref-row">
              <div>
                <strong>Passing Target</strong>
                <p>Target score for badges (PRC reference: 75%).</p>
              </div>
              <select id="pref-passing" class="form-select pref-select">
                <option value="70" ${prefs.passingScore === 70 ? 'selected' : ''}>70%</option>
                <option value="75" ${prefs.passingScore === 75 ? 'selected' : ''}>75% (PRC)</option>
                <option value="80" ${prefs.passingScore === 80 ? 'selected' : ''}>80%</option>
              </select>
            </div>

            <div class="pref-row">
              <div>
                <strong>Daily Goal</strong>
                <p>Target items to review each day.</p>
              </div>
              <select id="pref-daily-goal" class="form-select pref-select">
                <option value="10" ${prefs.dailyGoal === 10 ? 'selected' : ''}>10 / day</option>
                <option value="20" ${(prefs.dailyGoal || 20) === 20 ? 'selected' : ''}>20 / day</option>
                <option value="35" ${prefs.dailyGoal === 35 ? 'selected' : ''}>35 / day</option>
                <option value="50" ${prefs.dailyGoal === 50 ? 'selected' : ''}>50 / day</option>
              </select>
            </div>

            <div class="pref-row">
              <div>
                <strong>Exam Timer</strong>
                <p>Default pacing for mock exams.</p>
              </div>
              <select id="pref-timer" class="form-select pref-select">
                <option value="proportional" ${prefs.defaultTimerPreset === 'proportional' ? 'selected' : ''}>Auto (~2.5 min/item)</option>
                <option value="official" ${prefs.defaultTimerPreset === 'official' ? 'selected' : ''}>Official PRC (3–4 hrs)</option>
              </select>
            </div>

            <label class="pref-toggle-row">
              <div>
                <strong>Shuffle Answer Choices</strong>
                <p>Randomize A–D order every session and retry.</p>
              </div>
              <input type="checkbox" id="pref-shuffle-c" ${prefs.shuffleChoices ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Shuffle Question Order</strong>
                <p>Randomize question sequence on launch.</p>
              </div>
              <input type="checkbox" id="pref-shuffle-q" ${prefs.shuffleQuestions ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Think Before Choices (Study)</strong>
                <p>Hide choices until you press Space to test free recall first.</p>
              </div>
              <input type="checkbox" id="pref-recall-first" ${prefs.recallFirstMode ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Repeat Missed Items (Study)</strong>
                <p>Re-queue missed items 3 cards later with shuffled choices.</p>
              </div>
              <input type="checkbox" id="pref-requeue" ${prefs.requeueMissedInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Auto-Advance After Rating</strong>
                <p>Move to the next question when clicking Again / Hard / Good / Easy.</p>
              </div>
              <input type="checkbox" id="pref-auto-advance" ${prefs.autoAdvanceOnRate !== false ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Instant Feedback (Study)</strong>
                <p>Show answer and explanation immediately.</p>
              </div>
              <input type="checkbox" id="pref-instant" ${prefs.instantFeedbackInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Allow Retry (Study)</strong>
                <p>Let you clear an attempt and try again.</p>
              </div>
              <input type="checkbox" id="pref-retry-study" ${prefs.allowRetryInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Allow Hint in Exams</strong>
                <p>Enable removing 1 wrong choice during timed exams.</p>
              </div>
              <input type="checkbox" id="pref-hint-exam" ${prefs.allowHintInExam ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Show References</strong>
                <p>Show textbook or statute citation on questions.</p>
              </div>
              <input type="checkbox" id="pref-refs" ${prefs.showReferences ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Sound Effects</strong>
                <p>Play subtle tones for right, wrong, and hints.</p>
              </div>
              <input type="checkbox" id="pref-sound" ${prefs.soundEffects ? 'checked' : ''} />
            </label>
          </div>
        </section>

        <section class="panel-card">
          <div class="panel-head">
            <h2>Shortcuts &amp; Data</h2>
          </div>

          <div class="shortcut-reference-card">
            <h3>Keyboard Shortcuts</h3>
            <div class="shortcut-grid">
              <div><kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> <kbd>D</kbd> <span>Pick Choice</span></div>
              <div><kbd>Space</kbd> <span>Reveal Choices (Think First)</span></div>
              <div><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> <span>Rate Again / Hard / Good / Easy</span></div>
              <div><kbd>Enter</kbd> / <kbd>→</kbd> <span>Next Question</span></div>
              <div><kbd>H</kbd> <span>Hint (-1 Wrong)</span></div>
              <div><kbd>R</kbd> <span>Retry</span></div>
              <div><kbd>F</kbd> <span>Flag</span></div>
              <div><kbd>N</kbd> <span>Memory Cue / Note</span></div>
              <div><kbd>G</kbd> <span>Question Grid</span></div>
              <div><kbd>Alt</kbd> + <kbd>C</kbd> <span>Calculator</span></div>
            </div>
          </div>

          <div class="storage-info-box">
            <span class="meta-k">Local Data File</span>
            <code class="storage-path">${escapeHtml(storePath)}</code>
            <p class="muted">All progress, notes, flags, and imported decks stay offline on your PC.</p>
          </div>

          <div class="backup-zone">
            <div>
              <strong>Progress Backup &amp; Device Transfer</strong>
              <p>Export or merge progress (.json) across offline PCs or inspect in the Streamlit Hub.</p>
            </div>
            <div class="header-btn-group">
              <button type="button" class="btn btn-navy-soft btn-sm" id="btn-export-progress">Export Backup</button>
              <button type="button" class="btn btn-ghost btn-sm" id="btn-import-progress">Import / Merge</button>
              <input type="file" id="hidden-progress-input" accept=".json,application/json" style="display:none;" />
            </div>
          </div>

          <div class="backup-zone">
            <div>
              <strong>Admin Account</strong>
              <p>${store.isAdminUnlocked ? 'Unlocked — question editing enabled in Question Bank.' : 'Locked — sign in to edit question entries and answer keys.'}</p>
            </div>
            <div class="header-btn-group">
              ${store.isAdminUnlocked ? `
                <button type="button" class="btn btn-ghost btn-sm" id="btn-pref-admin-lock">${icon('lock')} Lock Admin</button>
              ` : `
                <button type="button" class="btn btn-navy btn-sm" id="btn-pref-admin-login">${icon('lock')} Admin Login</button>
              `}
            </div>
          </div>

          ${store.isAdminUnlocked ? `
            <form id="change-admin-pass-form" class="admin-pass-card">
              <strong>Change Admin Passcode</strong>
              <div class="admin-pass-inputs">
                <input type="password" id="adm-cur-pass" class="form-input" placeholder="Current passcode" required />
                <input type="password" id="adm-new-pass" class="form-input" placeholder="New passcode (min 6 chars)" minlength="6" required />
                <input type="password" id="adm-cfm-pass" class="form-input" placeholder="Confirm new passcode" minlength="6" required />
              </div>
              <button type="submit" class="btn btn-primary btn-xs">Update Passcode</button>
            </form>
          ` : ''}

          <div class="danger-zone">
            <div>
              <strong>Reset Progress</strong>
              <p>Clears scores, mastery, and history. Keeps your questions and notes.</p>
            </div>
            <button type="button" class="btn btn-danger btn-sm" id="btn-reset-progress">Reset</button>
          </div>
        </section>
      </div>
    </div>
  `;

  const bindSelect = (id, key, transform = (v) => v) => {
    container.querySelector(`#${id}`)?.addEventListener('change', (e) => {
      store.updatePreferences({ [key]: transform(e.target.value) });
      showToast('Saved.', 'success', 1400);
    });
  };

  const bindCheck = (id, key) => {
    container.querySelector(`#${id}`)?.addEventListener('change', (e) => {
      store.updatePreferences({ [key]: e.target.checked });
      showToast('Saved.', 'success', 1400);
    });
  };

  bindSelect('pref-passing', 'passingScore', Number);
  bindSelect('pref-daily-goal', 'dailyGoal', Number);
  bindSelect('pref-timer', 'defaultTimerPreset');
  bindCheck('pref-instant', 'instantFeedbackInStudy');
  bindCheck('pref-hint-exam', 'allowHintInExam');
  bindCheck('pref-requeue', 'requeueMissedInStudy');
  bindCheck('pref-recall-first', 'recallFirstMode');
  bindCheck('pref-auto-advance', 'autoAdvanceOnRate');
  bindCheck('pref-retry-study', 'allowRetryInStudy');
  bindCheck('pref-refs', 'showReferences');
  bindCheck('pref-shuffle-q', 'shuffleQuestions');
  bindCheck('pref-shuffle-c', 'shuffleChoices');
  bindCheck('pref-sound', 'soundEffects');

  container.querySelector('#btn-pref-admin-login')?.addEventListener('click', () => {
    openAdminLoginModal();
  });

  container.querySelector('#btn-pref-admin-lock')?.addEventListener('click', () => {
    store.lockAdmin();
    showToast('Admin mode locked.', 'info', 1800);
  });

  container.querySelector('#change-admin-pass-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = container.querySelector('#adm-cur-pass')?.value || '';
    const next = container.querySelector('#adm-new-pass')?.value || '';
    const cfm = container.querySelector('#adm-cfm-pass')?.value || '';
    if (next !== cfm) {
      showToast('New passcodes do not match.', 'warning');
      return;
    }
    const res = await store.changeAdminPasscode(cur, next);
    if (!res.ok) {
      showToast(res.error || 'Could not update passcode.', 'warning');
      return;
    }
    showToast('Admin passcode updated.', 'success');
  });

  container.querySelector('#btn-export-progress')?.addEventListener('click', async () => {
    const backup = store.exportProgressBackup();
    const content = JSON.stringify(backup, null, 2);
    const fileName = `ae-reviewer-progress-${new Date().toISOString().slice(0, 10)}.json`;
    if (isElectronDesktop() && window.electronAPI.exportFile) {
      const res = await window.electronAPI.exportFile({
        defaultName: fileName,
        content,
        encoding: 'utf8',
        filters: [{ name: 'JSON Backup (*.json)', extensions: ['json'] }],
      });
      if (!res.canceled) showToast('Progress backup exported.', 'success');
    } else {
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Progress backup downloaded.', 'success');
    }
  });

  const applyProgressText = (rawText) => {
    try {
      const parsed = JSON.parse(rawText);
      const res = store.importProgressBackup(parsed, { mode: 'merge' });
      if (!res.ok) {
        showToast(res.error, 'warning', 3500);
        return;
      }
      showToast(`Merged progress (${res.statsCount} tracked items, ${res.sessions} sessions).`, 'success', 3500);
    } catch (err) {
      showToast(`Invalid backup JSON: ${err.message}`, 'warning', 3500);
    }
  };

  container.querySelector('#btn-import-progress')?.addEventListener('click', async () => {
    if (isElectronDesktop() && window.electronAPI.importJson) {
      const res = await window.electronAPI.importJson();
      if (!res.canceled && res.content) {
        applyProgressText(res.content);
      }
    } else {
      container.querySelector('#hidden-progress-input')?.click();
    }
  });

  container.querySelector('#hidden-progress-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => applyProgressText(String(reader.result || ''));
    reader.readAsText(file);
  });

  container.querySelector('#btn-reset-progress')?.addEventListener('click', () => {
    if (window.confirm('Reset all scores, mastery stats, and history?')) {
      store.resetAllProgress();
      showToast('Progress cleared.', 'info');
    }
  });
}
