import { SUBJECTS, SUBJECT_CATEGORIES, getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from './icons.js';
import { showToast } from './toast.js';
import { escapeHtml } from '../utils.js';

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
  let timerPreset = defaultMode === 'study' ? 'untimed' : (store.data.preferences.defaultTimerPreset || 'proportional');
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
    } else if (selectedFilter === 'trouble') {
      pool = pool.filter((q) => store.isTroubleItem(q.id));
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
      <div class="modal-dialog modal-launch" role="dialog" aria-modal="true" aria-label="New Session">
        <div class="modal-header">
          <div>
            <h2 class="modal-title">${selectedMode === 'exam' ? 'New Exam' : 'New Study Session'}</h2>
            <p class="modal-subtitle">Pick subjects, topic, count, and timer.</p>
          </div>
          <button class="icon-btn" data-close-modal aria-label="Close">${icon('x')}</button>
        </div>

        <div class="modal-body launch-body">
          <!-- Mode Selector -->
          <div class="form-group">
            <label class="form-label">Mode</label>
            <div class="mode-toggle-grid">
              <button type="button" class="mode-card ${selectedMode === 'study' ? 'active' : ''}" data-mode="study">
                <div class="mode-card-head">${icon('book')} <strong>Study</strong></div>
                <span>Instant answers, explanations, hints, and spaced review.</span>
              </button>
              <button type="button" class="mode-card ${selectedMode === 'exam' ? 'active' : ''}" data-mode="exam">
                <div class="mode-card-head">${icon('exam')} <strong>Exam</strong></div>
                <span>Timed mock exam. Score shown at the end.</span>
              </button>
            </div>
          </div>

          <!-- Subject Selection -->
          <div class="form-group">
            <div class="label-row">
              <label class="form-label">Subjects (${selectedSubjects.size} selected &middot; ${totalWeight}%)</label>
              <div class="quick-select-links">
                <button type="button" class="link-btn" data-select-group="populated">All</button>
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
                      <span>${escapeHtml(cat.name)}</span>
                      <span class="muted">${escapeHtml(cat.typicalItemsLabel)}</span>
                    </div>
                    <div class="sub-check-list">
                      ${subs.map((s) => {
                        const checked = selectedSubjects.has(s.id);
                        const qCount = store.getQuestionsBySubject(s.id).length;
                        return `
                          <label class="sub-check-item ${checked ? 'checked' : ''} ${qCount === 0 ? 'sub-check-empty' : ''}">
                            <input type="checkbox" value="${s.id}" ${checked ? 'checked' : ''} data-subject-checkbox />
                            <span class="sub-icon-inline">${subjectIcon(s.id)}</span>
                            <span class="sub-check-name">${escapeHtml(s.name)}</span>
                            <span class="sub-check-meta">${s.weight}% &bull; ${qCount}</span>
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
              <label class="form-label" for="launch-filter">Filter</label>
              <select id="launch-filter" class="form-select">
                <option value="all" ${selectedFilter === 'all' ? 'selected' : ''}>All Questions</option>
                <option value="due" ${selectedFilter === 'due' ? 'selected' : ''}>Due for Review</option>
                <option value="trouble" ${selectedFilter === 'trouble' ? 'selected' : ''}>Trouble Items (2+ misses)</option>
                <option value="missed" ${selectedFilter === 'missed' ? 'selected' : ''}>Missed / Weak</option>
                <option value="flagged" ${selectedFilter === 'flagged' ? 'selected' : ''}>Flagged</option>
                <option value="unseen" ${selectedFilter === 'unseen' ? 'selected' : ''}>New / Unseen</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label" for="launch-topic">Topic</label>
              <select id="launch-topic" class="form-select" ${topics.length === 0 ? 'disabled' : ''}>
                <option value="all">All Topics (${topics.length || 'Pick 1 subject'})</option>
                ${topics.map((tp) => `
                  <option value="${escapeHtml(tp)}" ${selectedTopic === tp ? 'selected' : ''}>${escapeHtml(tp)}</option>
                `).join('')}
              </select>
            </div>
          </div>

          <!-- Question Count & Timer Row -->
          <div class="launch-two-col">
            <div class="form-group">
              <label class="form-label" for="launch-count">Count</label>
              <select id="launch-count" class="form-select">
                <option value="20" ${itemLimitPreset === '20' ? 'selected' : ''}>20 items</option>
                <option value="50" ${itemLimitPreset === '50' ? 'selected' : ''}>50 items</option>
                <option value="100" ${itemLimitPreset === '100' ? 'selected' : ''}>100 items</option>
                <option value="all" ${itemLimitPreset === 'all' ? 'selected' : ''}>All (${poolCount})</option>
                <option value="custom" ${itemLimitPreset === 'custom' ? 'selected' : ''}>Custom</option>
              </select>
              ${itemLimitPreset === 'custom' ? `
                <div class="custom-time-row">
                  <input type="number" id="launch-custom-limit" class="form-input" min="1" max="${Math.max(1, poolCount)}" value="${customLimit}" />
                  <span>items</span>
                </div>
              ` : ''}
            </div>

            <div class="form-group">
              <label class="form-label" for="launch-timer-preset">Timer</label>
              <select id="launch-timer-preset" class="form-select">
                <option value="proportional" ${timerPreset === 'proportional' ? 'selected' : ''}>Auto (${proportionalMin} min)</option>
                <option value="official" ${timerPreset === 'official' ? 'selected' : ''}>Official PRC (${officialMin} min)</option>
                <option value="custom" ${timerPreset === 'custom' ? 'selected' : ''}>Custom</option>
                ${selectedMode === 'study' ? `<option value="untimed" ${timerPreset === 'untimed' ? 'selected' : ''}>Untimed</option>` : ''}
              </select>
              ${timerPreset === 'custom' ? `
                <div class="custom-time-row">
                  <input type="number" id="launch-custom-min" class="form-input" min="1" max="480" value="${customMinutes}" />
                  <span>min</span>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Summary Strip -->
          <div class="launch-summary">
            <div>
              <span class="summary-k">Items</span>
              <strong class="summary-v">${sessionItemCount}</strong>
              <span class="summary-sub">${poolCount} available</span>
            </div>
            <div>
              <span class="summary-k">Timer</span>
              <strong class="summary-v">${resolvedMinutes > 0 ? `${resolvedMinutes} min` : 'Untimed'}</strong>
              <span class="summary-sub">${selectedMode === 'exam' ? 'Auto-grades at 00:00' : 'Can pause anytime'}</span>
            </div>
            <div>
              <span class="summary-k">Target</span>
              <strong class="summary-v">${store.data.preferences.passingScore}%</strong>
              <span class="summary-sub">PRC ref: 75%</span>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="button" class="btn btn-primary" id="btn-launch-start" ${sessionItemCount === 0 ? 'disabled' : ''}>
            ${icon('play')} Start ${selectedMode === 'exam' ? 'Exam' : 'Study'}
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
          timerPreset = store.data.preferences.defaultTimerPreset || 'proportional';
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
        showToast('Pick at least one subject.', 'warning');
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
