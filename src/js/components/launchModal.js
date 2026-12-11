import { SUBJECTS, SUBJECT_CATEGORIES, getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from './icons.js';
import { showToast } from './toast.js';

export function openLaunchModal({ defaultMode = 'study', preselectedSubjectIds = [] } = {}) {
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  const populatedIds = SUBJECTS
    .filter((s) => store.getQuestionsBySubject(s.id).length > 0)
    .map((s) => s.id);

  let selectedMode = defaultMode;
  let selectedSubjects = new Set(
    preselectedSubjectIds.length
      ? preselectedSubjectIds
      : [populatedIds[0] || SUBJECTS[0].id]
  );
  let selectedFilter = 'all';
  let selectedTopic = 'all';
  let itemLimitPreset = '20'; // '20' | '50' | '100' | 'all' | 'custom'
  let customLimit = 30;
  let timerPreset = store.data.preferences.defaultTimerPreset || 'proportional';
  let customMinutes = 60;

  const getAvailableTopics = () => {
    if (selectedSubjects.size !== 1) return [];
    const onlyId = Array.from(selectedSubjects)[0];
    return store.getTopicsBySubject(onlyId);
  };

  const computePoolCount = () => {
    let pool = store.getAllQuestions().filter((q) => selectedSubjects.has(q.subjectId));
    if (selectedSubjects.size === 1 && selectedTopic !== 'all') {
      pool = pool.filter((q) => q.topic === selectedTopic);
    }
    if (selectedFilter === 'due') {
      pool = pool.filter((q) => store.isDueForReview(q.id));
    } else if (selectedFilter === 'missed') {
      pool = pool.filter((q) => store.data.questionStats[q.id]?.missed);
    } else if (selectedFilter === 'flagged') {
      pool = pool.filter((q) => store.isFlagged(q.id));
    } else if (selectedFilter === 'unseen') {
      pool = pool.filter((q) => !store.data.questionStats[q.id]?.attempts);
    }
    return pool.length;
  };

  const computeMetrics = () => {
    let officialMin = 0;
    let totalWeight = 0;
    selectedSubjects.forEach((sid) => {
      const s = getSubjectById(sid);
      if (s) {
        officialMin += s.officialTimeMinutes;
        totalWeight += s.weight;
      }
    });
    const poolCount = computePoolCount();

    let sessionItemCount = poolCount;
    if (itemLimitPreset === '20') sessionItemCount = Math.min(poolCount, 20);
    else if (itemLimitPreset === '50') sessionItemCount = Math.min(poolCount, 50);
    else if (itemLimitPreset === '100') sessionItemCount = Math.min(poolCount, 100);
    else if (itemLimitPreset === 'custom') sessionItemCount = Math.min(poolCount, Math.max(1, Number(customLimit) || 10));

    const proportionalMin = Math.max(5, Math.round(sessionItemCount * 2.5));

    return { officialMin, totalWeight, proportionalMin, poolCount, sessionItemCount };
  };

  const closeModal = () => {
    modalRoot.classList.remove('open');
    modalRoot.setAttribute('aria-hidden', 'true');
    modalRoot.innerHTML = '';
  };

  const render = () => {
    const topics = getAvailableTopics();
    if (!topics.includes(selectedTopic)) selectedTopic = 'all';

    const { officialMin, totalWeight, proportionalMin, poolCount, sessionItemCount } = computeMetrics();

    let resolvedMinutes = officialMin;
    if (timerPreset === 'proportional') resolvedMinutes = proportionalMin;
    else if (timerPreset === 'custom') resolvedMinutes = Math.max(1, Number(customMinutes) || 10);
    else if (timerPreset === 'untimed') resolvedMinutes = 0;

    modalRoot.setAttribute('aria-hidden', 'false');
    modalRoot.classList.add('open');
    modalRoot.innerHTML = `
      <div class="modal-backdrop" data-close-modal></div>
      <div class="modal-dialog modal-launch" role="dialog" aria-modal="true" aria-label="Configure AE Session">
        <div class="modal-header">
          <div>
            <h2 class="modal-title">Configure ${selectedMode === 'exam' ? 'Practice Exam' : 'Study Session'}</h2>
            <p class="modal-subtitle">Select PRC AELE subjects, topic filter, question count, and timer allocation</p>
          </div>
          <button class="icon-btn" data-close-modal aria-label="Close">${icon('x')}</button>
        </div>

        <div class="modal-body launch-body">
          <!-- Mode Selector -->
          <div class="form-group">
            <label class="form-label">Session Mode</label>
            <div class="mode-toggle-grid">
              <button type="button" class="mode-card ${selectedMode === 'study' ? 'active' : ''}" data-mode="study">
                <div class="mode-card-head">${icon('book')} <strong>Study Mode</strong></div>
                <span>Instant answers &amp; explanations, Hint (remove 1 wrong), Per-Question Retry, Live Score.</span>
              </button>
              <button type="button" class="mode-card ${selectedMode === 'exam' ? 'active' : ''}" data-mode="exam">
                <div class="mode-card-head">${icon('exam')} <strong>Practice Exam</strong></div>
                <span>Timed PRC-style simulation. Score &amp; detailed review revealed after grading.</span>
              </button>
            </div>
          </div>

          <!-- Subject Selection -->
          <div class="form-group">
            <div class="label-row">
              <label class="form-label">PRC AELE Subjects (${selectedSubjects.size} selected &middot; ${totalWeight}% weight)</label>
              <div class="quick-select-links">
                <button type="button" class="link-btn" data-select-group="populated">All Populated</button>
                <button type="button" class="link-btn" data-select-group="day1">Day 1</button>
                <button type="button" class="link-btn" data-select-group="day2">Day 2</button>
                <button type="button" class="link-btn" data-select-group="day3">Day 3</button>
              </div>
            </div>
            <div class="subject-check-groups">
              ${SUBJECT_CATEGORIES.map((cat) => {
                const subs = SUBJECTS.filter((s) => s.category === cat.id);
                return `
                  <div class="sub-check-group">
                    <div class="sub-check-group-title">
                      <span>${cat.name}</span>
                      <span class="muted">${cat.typicalItemsLabel}</span>
                    </div>
                    <div class="sub-check-list">
                      ${subs.map((s) => {
                        const checked = selectedSubjects.has(s.id);
                        const qCount = store.getQuestionsBySubject(s.id).length;
                        return `
                          <label class="sub-check-item ${checked ? 'checked' : ''} ${qCount === 0 ? 'sub-check-empty' : ''}">
                            <input type="checkbox" value="${s.id}" ${checked ? 'checked' : ''} data-subject-checkbox />
                            <span class="sub-icon-inline">${subjectIcon(s.id)}</span>
                            <span class="sub-check-name">${s.name}</span>
                            <span class="sub-check-meta">${s.weight}% &bull; ${qCount} loaded</span>
                          </label>
                        `;
                      }).join('')}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- Topic & Filter Row -->
          <div class="launch-two-col">
            <div class="form-group">
              <label class="form-label" for="launch-filter">Question Filter</label>
              <select id="launch-filter" class="form-select">
                <option value="all" ${selectedFilter === 'all' ? 'selected' : ''}>All Questions in Selection</option>
                <option value="due" ${selectedFilter === 'due' ? 'selected' : ''}>Due for Review (Spaced Repetition)</option>
                <option value="missed" ${selectedFilter === 'missed' ? 'selected' : ''}>Missed / Weak Questions Only</option>
                <option value="flagged" ${selectedFilter === 'flagged' ? 'selected' : ''}>Flagged / Bookmarked Only</option>
                <option value="unseen" ${selectedFilter === 'unseen' ? 'selected' : ''}>New / Unseen Questions Only</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="launch-topic">Topic Filter</label>
              <select id="launch-topic" class="form-select" ${topics.length === 0 ? 'disabled' : ''}>
                <option value="all">All Topics (${topics.length || 'Select 1 subject'})</option>
                ${topics.map((tp) => `
                  <option value="${tp.replace(/"/g, '&quot;')}" ${selectedTopic === tp ? 'selected' : ''}>${tp}</option>
                `).join('')}
              </select>
            </div>
          </div>

          <!-- Question Count & Timer Row -->
          <div class="launch-two-col">
            <div class="form-group">
              <label class="form-label" for="launch-count">Number of Questions</label>
              <select id="launch-count" class="form-select">
                <option value="20" ${itemLimitPreset === '20' ? 'selected' : ''}>20 Questions (PRC Foundations Drill)</option>
                <option value="50" ${itemLimitPreset === '50' ? 'selected' : ''}>50 Questions (Subject Drill)</option>
                <option value="100" ${itemLimitPreset === '100' ? 'selected' : ''}>100 Questions (Full Subject Mock)</option>
                <option value="all" ${itemLimitPreset === 'all' ? 'selected' : ''}>All Matching (${poolCount} items)</option>
                <option value="custom" ${itemLimitPreset === 'custom' ? 'selected' : ''}>Custom Count</option>
              </select>
              ${itemLimitPreset === 'custom' ? `
                <div class="custom-time-row">
                  <input type="number" id="launch-custom-limit" class="form-input" min="1" max="${Math.max(1, poolCount)}" value="${customLimit}" />
                  <span>questions</span>
                </div>
              ` : ''}
            </div>

            <div class="form-group">
              <label class="form-label" for="launch-timer-preset">Time Allocation</label>
              <select id="launch-timer-preset" class="form-select">
                <option value="proportional" ${timerPreset === 'proportional' ? 'selected' : ''}>Proportional (~2.5 min/item: ${proportionalMin} min)</option>
                <option value="official" ${timerPreset === 'official' ? 'selected' : ''}>Official PRC Exam Slot (${officialMin} min)</option>
                <option value="custom" ${timerPreset === 'custom' ? 'selected' : ''}>Custom Duration</option>
                ${selectedMode === 'study' ? `<option value="untimed" ${timerPreset === 'untimed' ? 'selected' : ''}>Untimed (Elapsed Clock Only)</option>` : ''}
              </select>
              ${timerPreset === 'custom' ? `
                <div class="custom-time-row">
                  <input type="number" id="launch-custom-min" class="form-input" min="1" max="480" value="${customMinutes}" />
                  <span>minutes</span>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Summary Strip -->
          <div class="launch-summary">
            <div>
              <span class="summary-k">Session Length</span>
              <strong class="summary-v">${sessionItemCount} ${sessionItemCount === 1 ? 'item' : 'items'}</strong>
              <span class="summary-sub">Pool: ${poolCount} available</span>
            </div>
            <div>
              <span class="summary-k">Timer</span>
              <strong class="summary-v">${resolvedMinutes > 0 ? `${resolvedMinutes} min` : 'Untimed'}</strong>
              <span class="summary-sub">${selectedMode === 'exam' ? 'Auto-submits at 00:00' : 'Pauseable countdown'}</span>
            </div>
            <div>
              <span class="summary-k">Practice Benchmark</span>
              <strong class="summary-v">${store.data.preferences.passingScore}%</strong>
              <span class="summary-sub">PD 1570 target: 75% GWA</span>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="button" class="btn btn-primary" id="btn-launch-start" ${sessionItemCount === 0 ? 'disabled' : ''}>
            ${icon('play')} Start ${selectedMode === 'exam' ? 'Practice Exam' : 'Study Session'}
          </button>
        </div>
      </div>
    `;

    modalRoot.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.addEventListener('click', closeModal);
    });

    modalRoot.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMode = btn.dataset.mode;
        if (selectedMode === 'exam' && timerPreset === 'untimed') {
          timerPreset = 'proportional';
        }
        render();
      });
    });

    modalRoot.querySelectorAll('[data-select-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grp = btn.dataset.selectGroup;
        if (grp === 'populated') {
          selectedSubjects = new Set(populatedIds);
        } else {
          selectedSubjects = new Set(SUBJECTS.filter((s) => s.category === grp).map((s) => s.id));
        }
        selectedTopic = 'all';
        render();
      });
    });

    modalRoot.querySelectorAll('[data-subject-checkbox]').forEach((cb) => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedSubjects.add(cb.value);
        else selectedSubjects.delete(cb.value);
        selectedTopic = 'all';
        render();
      });
    });

    modalRoot.querySelector('#launch-filter')?.addEventListener('change', (e) => {
      selectedFilter = e.target.value;
      render();
    });

    modalRoot.querySelector('#launch-topic')?.addEventListener('change', (e) => {
      selectedTopic = e.target.value;
      render();
    });

    modalRoot.querySelector('#launch-count')?.addEventListener('change', (e) => {
      itemLimitPreset = e.target.value;
      render();
    });

    modalRoot.querySelector('#launch-custom-limit')?.addEventListener('input', (e) => {
      customLimit = Math.max(1, Number(e.target.value) || 1);
    });

    modalRoot.querySelector('#launch-timer-preset')?.addEventListener('change', (e) => {
      timerPreset = e.target.value;
      render();
    });

    modalRoot.querySelector('#launch-custom-min')?.addEventListener('input', (e) => {
      customMinutes = Math.max(1, Number(e.target.value) || 1);
    });

    modalRoot.querySelector('#btn-launch-start')?.addEventListener('click', () => {
      if (selectedSubjects.size === 0) {
        showToast('Select at least one subject.', 'warning');
        return;
      }
      const timeToUse =
        timerPreset === 'custom'
          ? Math.max(1, Number(customMinutes) || 10)
          : resolvedMinutes;

      let limitToUse = null;
      if (itemLimitPreset === '20') limitToUse = 20;
      else if (itemLimitPreset === '50') limitToUse = 50;
      else if (itemLimitPreset === '100') limitToUse = 100;
      else if (itemLimitPreset === 'custom') limitToUse = Math.max(1, Number(customLimit) || 10);

      const res = store.startSession({
        mode: selectedMode,
        subjectIds: Array.from(selectedSubjects),
        filter: selectedFilter,
        topicFilter: selectedTopic,
        questionLimit: limitToUse,
        timeMinutes: timeToUse,
      });

      if (!res.ok) {
        showToast(res.error || 'Could not start session.', 'warning');
        return;
      }
      closeModal();
    });
  };

  render();
}
