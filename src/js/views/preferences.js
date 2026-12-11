import { store } from '../state.js';
import { isElectronDesktop } from '../storage.js';
import { showToast } from '../components/toast.js';

export async function renderPreferencesView(container) {
  const prefs = store.data.preferences;
  let storePath = 'Browser LocalStorage (Web Preview Mode)';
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
          <h1 class="page-title">AE Reviewer Settings</h1>
          <p class="page-subtitle">Customize study feedback, PRC AELE practice rules, timer presets, and local Windows data.</p>
        </div>
      </div>

      <div class="prefs-grid">
        <section class="panel-card">
          <div class="panel-head">
            <h2>Study &amp; Exam Rules</h2>
          </div>

          <div class="pref-list">
            <div class="pref-row">
              <div>
                <strong>Practice Benchmark Threshold</strong>
                <p>Target percentage used to badge practice sessions (PD 1570 Section 17 reference is 75% weighted average, 50% subject floor).</p>
              </div>
              <select id="pref-passing" class="form-select pref-select">
                <option value="70" ${prefs.passingScore === 70 ? 'selected' : ''}>70%</option>
                <option value="75" ${prefs.passingScore === 75 ? 'selected' : ''}>75% (PD 1570 Standard)</option>
                <option value="80" ${prefs.passingScore === 80 ? 'selected' : ''}>80% (Foundations Target)</option>
              </select>
            </div>

            <div class="pref-row">
              <div>
                <strong>Default Timer Allocation</strong>
                <p>Choose proportional pacing (~2.5 min/item) or full official PRC AELE subject slots (3–4 hours).</p>
              </div>
              <select id="pref-timer" class="form-select pref-select">
                <option value="proportional" ${prefs.defaultTimerPreset === 'proportional' ? 'selected' : ''}>Proportional to Item Count</option>
                <option value="official" ${prefs.defaultTimerPreset === 'official' ? 'selected' : ''}>Official PRC Slot (3–4 hrs)</option>
              </select>
            </div>

            <label class="pref-toggle-row">
              <div>
                <strong>Instant Feedback in Study Mode</strong>
                <p>Reveal correct answer, explanation, and live score immediately after selecting a choice.</p>
              </div>
              <input type="checkbox" id="pref-instant" ${prefs.instantFeedbackInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Allow Hint in Practice Exam Mode</strong>
                <p>Enable the "Hint: Remove 1 Wrong" button during timed practice exams.</p>
              </div>
              <input type="checkbox" id="pref-hint-exam" ${prefs.allowHintInExam ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Re-queue Missed Questions in Study Mode</strong>
                <p>Automatically repeats missed questions 3–4 items later in the same session to strengthen active recall.</p>
              </div>
              <input type="checkbox" id="pref-requeue" ${prefs.requeueMissedInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Allow Per-Question Retry in Study Mode</strong>
                <p>Show the "Retry" button to clear an attempt and recalculate live score.</p>
              </div>
              <input type="checkbox" id="pref-retry-study" ${prefs.allowRetryInStudy ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Show Source Reference Locators</strong>
                <p>Display textbook, handbook, and statute citations on questions when available.</p>
              </div>
              <input type="checkbox" id="pref-refs" ${prefs.showReferences ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Shuffle Question Order</strong>
                <p>Randomize question sequence each time a session launches.</p>
              </div>
              <input type="checkbox" id="pref-shuffle-q" ${prefs.shuffleQuestions ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Shuffle Answer Choices</strong>
                <p>Randomize option order so you master concepts rather than memorizing letters.</p>
              </div>
              <input type="checkbox" id="pref-shuffle-c" ${prefs.shuffleChoices ? 'checked' : ''} />
            </label>

            <label class="pref-toggle-row">
              <div>
                <strong>Audio Feedback Tones</strong>
                <p>Play subtle audio cues for correct answers, incorrect answers, and Hint activation.</p>
              </div>
              <input type="checkbox" id="pref-sound" ${prefs.soundEffects ? 'checked' : ''} />
            </label>
          </div>
        </section>

        <section class="panel-card">
          <div class="panel-head">
            <h2>Windows Desktop Data &amp; Shortcuts</h2>
          </div>

          <div class="storage-info-box">
            <span class="meta-k">Local Data Storage Location</span>
            <code class="storage-path">${storePath}</code>
            <p class="muted">Scores, spaced-repetition schedules, notes, flags, and imported Excel/JSON banks are stored offline on your PC.</p>
          </div>

          <div class="shortcut-reference-card">
            <h3>Keyboard Flow</h3>
            <div class="shortcut-grid">
              <div><kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> <kbd>D</kbd> <span>Select Answer Choice</span></div>
              <div><kbd>Enter</kbd> / <kbd>→</kbd> <span>Advance to Next Question</span></div>
              <div><kbd>H</kbd> <span>Hint (Remove 1 Wrong)</span></div>
              <div><kbd>R</kbd> <span>Retry Current Question</span></div>
              <div><kbd>F</kbd> <span>Flag / Unflag Question</span></div>
              <div><kbd>Alt</kbd> + <kbd>C</kbd> <span>Open AE Scientific Calculator</span></div>
            </div>
          </div>

          <div class="danger-zone">
            <div>
              <strong>Reset Scores &amp; Spaced Repetition Data</strong>
              <p>Clears all mastery boxes, streaks, and exam history. Your question bank and notes are preserved.</p>
            </div>
            <button type="button" class="btn btn-danger btn-sm" id="btn-reset-progress">Reset Progress</button>
          </div>
        </section>
      </div>
    </div>
  `;

  const bindSelect = (id, key, transform = (v) => v) => {
    container.querySelector(`#${id}`)?.addEventListener('change', (e) => {
      store.updatePreferences({ [key]: transform(e.target.value) });
      showToast('Setting saved.', 'success', 1600);
    });
  };

  const bindCheck = (id, key) => {
    container.querySelector(`#${id}`)?.addEventListener('change', (e) => {
      store.updatePreferences({ [key]: e.target.checked });
      showToast('Setting saved.', 'success', 1600);
    });
  };

  bindSelect('pref-passing', 'passingScore', Number);
  bindSelect('pref-timer', 'defaultTimerPreset');
  bindCheck('pref-instant', 'instantFeedbackInStudy');
  bindCheck('pref-hint-exam', 'allowHintInExam');
  bindCheck('pref-requeue', 'requeueMissedInStudy');
  bindCheck('pref-retry-study', 'allowRetryInStudy');
  bindCheck('pref-refs', 'showReferences');
  bindCheck('pref-shuffle-q', 'shuffleQuestions');
  bindCheck('pref-shuffle-c', 'shuffleChoices');
  bindCheck('pref-sound', 'soundEffects');

  container.querySelector('#btn-reset-progress')?.addEventListener('click', () => {
    if (window.confirm('Are you sure you want to reset all scores, mastery stats, and exam history?')) {
      store.resetAllProgress();
      showToast('All score progress and history cleared.', 'info');
    }
  });
}
