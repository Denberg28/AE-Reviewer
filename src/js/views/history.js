import { SUBJECTS } from '../../data/subjects.js';
import { store } from '../state.js';
import { formatDurationHuman } from '../timer.js';
import { icon, subjectIcon } from '../components/icons.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils.js';

let selectedTopicSubject = 'aero';

export function renderHistoryView(container) {
  const overall = store.getOverallStats();
  const { memory, streak, todayCount, weightedBenchmark } = overall;
  const history = store.data.history || [];
  const passingScore = store.data.preferences.passingScore || 75;
  const populatedSubs = SUBJECTS.filter((s) => store.getQuestionsBySubject(s.id).length > 0);
  if (populatedSubs.length > 0 && !populatedSubs.some((s) => s.id === selectedTopicSubject)) {
    selectedTopicSubject = populatedSubs[0].id;
  }
  const topicStats = store.getTopicRetentionStats(selectedTopicSubject);

  container.innerHTML = `
    <div class="view-page history-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Progress</h1>
          <p class="page-subtitle">Mastery, weak topics, and past sessions.</p>
        </div>
        <div class="header-btn-group">
          ${memory.due > 0 ? `
            <button class="btn btn-primary btn-sm" id="btn-hist-smart-due">
              ${icon('play')} Review Due (${memory.due})
            </button>
          ` : ''}
          ${memory.trouble > 0 ? `
            <button class="btn btn-danger btn-sm" id="btn-hist-trouble">
              Trouble Items (${memory.trouble})
            </button>
          ` : ''}
          ${overall.totalMissed > 0 ? `
            <button class="btn btn-navy-soft btn-sm" id="btn-hist-retry-missed">
              ${icon('retry')} Drill Missed (${overall.totalMissed})
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Weighted Practice Average -->
      <section class="gwa-banner">
        <div class="gwa-banner-copy">
          <strong>Weighted Average (${weightedBenchmark.attemptedSubjects}/${SUBJECTS.length} subjects)</strong>
          <p>
            PRC weights &middot; Target 75% overall, 50% min per subject (practice only).
          </p>
        </div>
        <div class="gwa-metric">
          <span class="gwa-value">${weightedBenchmark.weightedAvg !== null ? `${weightedBenchmark.weightedAvg}%` : '--%'}</span>
          ${weightedBenchmark.weightedAvg !== null
            ? weightedBenchmark.belowFloorSubjects.length > 0
              ? `<span class="badge-fail">${weightedBenchmark.belowFloorSubjects.length} below 50%</span>`
              : weightedBenchmark.weightedAvg >= passingScore
                ? `<span class="badge-pass">On Target</span>`
                : `<span class="badge-neutral">In Progress</span>`
            : '<span class="badge-neutral">New</span>'}
        </div>
      </section>

      <!-- Mastery KPI Cards -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Mastered</span>
          <strong class="kpi-value text-pass">${memory.mastered}</strong>
          <span class="kpi-sub">7-day review cycle</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Learning</span>
          <strong class="kpi-value">${memory.learning}</strong>
          <span class="kpi-sub">1–3 day cycle</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Weak / Due</span>
          <strong class="kpi-value text-fail">${memory.weak} <span class="muted">(${memory.due} due)</span></strong>
          <span class="kpi-sub">${memory.trouble > 0 ? `${memory.trouble} trouble items` : 'Priority review'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Streak</span>
          <strong class="kpi-value">${streak} ${streak === 1 ? 'day' : 'days'}</strong>
          <span class="kpi-sub">${todayCount} today &middot; ${overall.overallAccuracy !== null ? `${overall.overallAccuracy}% acc` : '--'}</span>
        </div>
      </section>

      <!-- Weakest Topics First -->
      ${populatedSubs.length > 0 ? `
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <h2>Weakest Topics</h2>
              <span class="muted">Sorted by trouble and weak items first</span>
            </div>
            ${populatedSubs.length > 1 ? `
              <select id="topic-sub-select" class="form-select pref-select">
                ${populatedSubs.map((s) => `
                  <option value="${s.id}" ${s.id === selectedTopicSubject ? 'selected' : ''}>${escapeHtml(s.name)} (${s.weight}%)</option>
                `).join('')}
              </select>
            ` : `<span class="pill-navy">${escapeHtml(populatedSubs[0].name)}</span>`}
          </div>

          <div class="topic-retention-grid">
            ${topicStats.map((tp) => {
              const mPct = tp.total > 0 ? (tp.mastered / tp.total) * 100 : 0;
              const lPct = tp.total > 0 ? (tp.learning / tp.total) * 100 : 0;
              const wPct = tp.total > 0 ? (tp.weak / tp.total) * 100 : 0;
              return `
                <div class="topic-ret-card">
                  <div class="topic-ret-top">
                    <strong class="topic-ret-name">${escapeHtml(tp.topic)}</strong>
                    <span class="mono muted">${tp.total}</span>
                  </div>
                  <div class="memory-bar-track">
                    <div class="mem-seg seg-mastered" style="width:${mPct}%"></div>
                    <div class="mem-seg seg-learning" style="width:${lPct}%"></div>
                    <div class="mem-seg seg-weak" style="width:${wPct}%"></div>
                  </div>
                  <div class="topic-ret-foot">
                    <span class="muted">${tp.mastered} mastered &middot; ${tp.weak} weak${tp.trouble > 0 ? ` &middot; ${tp.trouble} trouble` : ''}</span>
                    <button class="link-btn" data-drill-topic="${escapeHtml(tp.topic)}">Drill &rarr;</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <!-- Per-Subject Overview -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Subjects</h2>
          <span class="muted">Target: ${passingScore}% &middot; Floor: 50%</span>
        </div>

        <div class="mastery-grid">
          ${SUBJECTS.map((sub) => {
            const p = store.getSubjectPerformance(sub.id);
            const acc = p.accuracy ?? 0;
            const isBlank = p.totalAvailable === 0;
            const badge = isBlank
              ? '<span class="badge-neutral">Empty</span>'
              : p.accuracy === null
                ? '<span class="badge-neutral">New</span>'
                : p.accuracy >= 85
                  ? '<span class="badge-pass">Strong</span>'
                  : p.accuracy >= passingScore
                    ? '<span class="badge-gold">On Target</span>'
                    : p.accuracy < 50
                      ? '<span class="badge-fail">&lt; 50%</span>'
                      : '<span class="badge-neutral">Review</span>';

            return `
              <div class="mastery-row">
                <div class="mastery-info">
                  <div class="mastery-title-line">
                    <span class="sub-icon-inline">${subjectIcon(sub.id)}</span>
                    <strong>${escapeHtml(sub.name)}</strong>
                    <span class="weight-pill">${sub.weight}%</span>
                    ${badge}
                  </div>
                  <div class="mastery-sub-line">
                    ${p.totalAvailable} items &middot;
                    Mastered: <strong>${p.memory.mastered}</strong> &middot;
                    Last: <strong>${p.latestScore !== null ? `${p.latestScore}%` : '--'}</strong> &middot;
                    Best: <strong>${p.bestScore !== null ? `${p.bestScore}%` : '--'}</strong>
                  </div>
                </div>

                <div class="mastery-bar-col">
                  <div class="progress-track">
                    <div class="progress-bar ${acc >= passingScore ? 'bar-pass' : p.accuracy !== null ? 'bar-fail' : ''}" style="width: ${acc}%"></div>
                  </div>
                  <span class="mastery-pct">${p.accuracy !== null ? `${acc}%` : '--'}</span>
                </div>

                <div class="mastery-actions">
                  ${isBlank ? `
                    <button class="btn btn-ghost btn-xs" data-upload-sub="${sub.id}">Import</button>
                  ` : `
                    <button class="btn btn-navy btn-xs" data-retest-sub="${sub.id}">Study</button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Session History -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Recent Sessions</h2>
          <span class="muted">${history.length} saved</span>
        </div>

        ${history.length === 0 ? `
          <div class="empty-state">
            No completed sessions yet. Start studying any subject to track progress.
          </div>
        ` : `
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Session</th>
                  <th>Mode</th>
                  <th>Score</th>
                  <th>Status</th>
                  <th>Time</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${history.map((h) => `
                  <tr>
                    <td class="muted">${new Date(h.completedAt).toLocaleDateString()}</td>
                    <td><strong>${escapeHtml(h.title)}</strong></td>
                    <td><span class="mode-tag-sm ${h.mode === 'exam' ? 'tag-exam' : 'tag-study'}">${h.mode === 'exam' ? 'Exam' : 'Study'}</span></td>
                    <td class="mono"><strong>${h.percentage}%</strong> <span class="muted">(${h.correct}/${h.total})</span></td>
                    <td><span class="${h.passed ? 'badge-pass' : 'badge-fail'}">${h.passed ? 'PASS' : 'REVIEW'}</span></td>
                    <td class="mono">${formatDurationHuman(h.timeUsedSeconds)}</td>
                    <td><button class="btn btn-ghost btn-xs" data-view-report="${h.id}">View</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>
    </div>
  `;

  container.querySelector('#btn-hist-smart-due')?.addEventListener('click', () => {
    const res = store.startSmartReviewSession({ targetCount: 20 });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#btn-hist-trouble')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: SUBJECTS.map((s) => s.id),
      filter: 'trouble',
      timeMinutes: 0,
      title: 'Trouble Items',
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#btn-hist-retry-missed')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: SUBJECTS.map((s) => s.id),
      filter: 'missed',
      timeMinutes: 0,
      title: 'Missed Questions',
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#topic-sub-select')?.addEventListener('change', (e) => {
    selectedTopicSubject = e.target.value;
    renderHistoryView(container);
  });

  container.querySelectorAll('[data-drill-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = store.startWeakTopicSession(selectedTopicSubject, btn.dataset.drillTopic, 20);
      if (!res.ok) showToast(res.error, 'warning');
    });
  });

  container.querySelectorAll('[data-upload-sub]').forEach((btn) => {
    btn.addEventListener('click', () => store.openBankForSubject(btn.dataset.uploadSub));
  });

  container.querySelectorAll('[data-retest-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = store.startSmartReviewSession({ subjectId: btn.dataset.retestSub, targetCount: 20 });
      if (!res.ok) showToast(res.error, 'warning');
    });
  });

  container.querySelectorAll('[data-view-report]').forEach((btn) => {
    btn.addEventListener('click', () => store.viewHistoryResult(btn.dataset.viewReport));
  });
}
