import { SUBJECTS } from '../../data/subjects.js';
import { store } from '../state.js';
import { formatDurationHuman } from '../timer.js';
import { icon, subjectIcon } from '../components/icons.js';
import { showToast } from '../components/toast.js';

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
          <h1 class="page-title">Progress &amp; Memory Retention</h1>
          <p class="page-subtitle">Spaced repetition mastery, PRC weighted practice benchmark, weakest topics, and session history.</p>
        </div>
        <div class="header-btn-group">
          ${memory.due > 0 ? `
            <button class="btn btn-primary btn-sm" id="btn-hist-smart-due">
              ${icon('play')} Review Due (${memory.due})
            </button>
          ` : ''}
          ${overall.totalMissed > 0 ? `
            <button class="btn btn-navy-soft btn-sm" id="btn-hist-retry-missed">
              ${icon('retry')} Drill Missed (${overall.totalMissed})
            </button>
          ` : ''}
        </div>
      </div>

      <!-- PD 1570 Weighted Practice Benchmark (Self-Paced Only) -->
      <section class="gwa-banner">
        <div class="gwa-banner-copy">
          <strong>PRC Weighted Practice Average (${weightedBenchmark.attemptedSubjects}/${SUBJECTS.length} subjects attempted)</strong>
          <p>
            Weighted by official PRC AELE weights (PD 1570 Sec. 17 reference: 75% overall, no subject below 50%).
            Self-paced practice metric only &mdash; not an official rating or board-pass probability.
          </p>
        </div>
        <div class="gwa-metric">
          <span class="gwa-value">${weightedBenchmark.weightedAvg !== null ? `${weightedBenchmark.weightedAvg}%` : '--%'}</span>
          ${weightedBenchmark.weightedAvg !== null
            ? weightedBenchmark.belowFloorSubjects.length > 0
              ? `<span class="badge-fail">${weightedBenchmark.belowFloorSubjects.length} subject &lt; 50%</span>`
              : weightedBenchmark.weightedAvg >= passingScore
                ? `<span class="badge-pass">Above ${passingScore}% target</span>`
                : `<span class="badge-neutral">Building foundations</span>`
            : '<span class="badge-neutral">Unstarted</span>'}
        </div>
      </section>

      <!-- 4-Box Leitner Memory Retention Overview -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Mastered (Box 4)</span>
          <strong class="kpi-value text-pass">${memory.mastered}</strong>
          <span class="kpi-sub">Reviewed at 7-day intervals</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Learning (Box 2–3)</span>
          <strong class="kpi-value">${memory.learning}</strong>
          <span class="kpi-sub">1–3 day spaced intervals</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Weak / Due Now</span>
          <strong class="kpi-value text-fail">${memory.weak} <span class="muted">(${memory.due} due)</span></strong>
          <span class="kpi-sub">Re-queued for active recall</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Daily Consistency</span>
          <strong class="kpi-value">${streak} ${streak === 1 ? 'day' : 'days'}</strong>
          <span class="kpi-sub">${todayCount} reviewed today &middot; ${overall.overallAccuracy !== null ? `${overall.overallAccuracy}% acc` : '--'}</span>
        </div>
      </section>

      <!-- Topic-Level Retention Breakdown (Focus on Weakest Topics) -->
      ${populatedSubs.length > 0 ? `
        <section class="panel-card">
          <div class="panel-head">
            <div>
              <h2>Topic Retention Breakdown</h2>
              <span class="muted">Sorted by weakest &amp; due items first for targeted recall</span>
            </div>
            ${populatedSubs.length > 1 ? `
              <select id="topic-sub-select" class="form-select pref-select">
                ${populatedSubs.map((s) => `
                  <option value="${s.id}" ${s.id === selectedTopicSubject ? 'selected' : ''}>${s.name} (${s.weight}%)</option>
                `).join('')}
              </select>
            ` : `<span class="pill-navy">${populatedSubs[0].name}</span>`}
          </div>

          <div class="topic-retention-grid">
            ${topicStats.map((tp) => {
              const mPct = tp.total > 0 ? (tp.mastered / tp.total) * 100 : 0;
              const lPct = tp.total > 0 ? (tp.learning / tp.total) * 100 : 0;
              const wPct = tp.total > 0 ? (tp.weak / tp.total) * 100 : 0;
              return `
                <div class="topic-ret-card">
                  <div class="topic-ret-top">
                    <strong class="topic-ret-name">${tp.topic}</strong>
                    <span class="mono muted">${tp.total}</span>
                  </div>
                  <div class="memory-bar-track">
                    <div class="mem-seg seg-mastered" style="width:${mPct}%"></div>
                    <div class="mem-seg seg-learning" style="width:${lPct}%"></div>
                    <div class="mem-seg seg-weak" style="width:${wPct}%"></div>
                  </div>
                  <div class="topic-ret-foot">
                    <span class="muted">${tp.mastered} mastered &middot; ${tp.weak} weak</span>
                    <button class="link-btn" data-drill-topic="${tp.topic.replace(/"/g, '&quot;')}">Drill &rarr;</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      ` : ''}

      <!-- Per-Subject Practice Overview -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>PRC AELE Subject Practice</h2>
          <span class="muted">Practice target: ${passingScore}% (subject floor: 50%)</span>
        </div>

        <div class="mastery-grid">
          ${SUBJECTS.map((sub) => {
            const p = store.getSubjectPerformance(sub.id);
            const acc = p.accuracy ?? 0;
            const isBlank = p.totalAvailable === 0;
            const badge = isBlank
              ? '<span class="badge-neutral">Blank</span>'
              : p.accuracy === null
                ? '<span class="badge-neutral">Not Started</span>'
                : p.accuracy >= 85
                  ? '<span class="badge-pass">Strong</span>'
                  : p.accuracy >= passingScore
                    ? '<span class="badge-gold">On Target</span>'
                    : p.accuracy < 50
                      ? '<span class="badge-fail">Below 50%</span>'
                      : '<span class="badge-neutral">Review</span>';

            return `
              <div class="mastery-row">
                <div class="mastery-info">
                  <div class="mastery-title-line">
                    <span class="sub-icon-inline">${subjectIcon(sub.id)}</span>
                    <strong>${sub.name}</strong>
                    <span class="weight-pill">${sub.weight}%</span>
                    ${badge}
                  </div>
                  <div class="mastery-sub-line">
                    ${p.totalAvailable} items &middot;
                    Mastered: <strong>${p.memory.mastered}</strong> &middot;
                    Latest: <strong>${p.latestScore !== null ? `${p.latestScore}%` : '--'}</strong> &middot;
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
                    <button class="btn btn-navy btn-xs" data-retest-sub="${sub.id}">Recall</button>
                  `}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <!-- Session History Log -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Session History</h2>
          <span class="muted">${history.length} recorded</span>
        </div>

        ${history.length === 0 ? `
          <div class="empty-state">
            No completed sessions yet. Start a Smart Recall or Practice Exam to log your progress.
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
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${history.map((h) => `
                  <tr>
                    <td class="muted">${new Date(h.completedAt).toLocaleDateString()}</td>
                    <td><strong>${h.title}</strong></td>
                    <td><span class="mode-tag-sm ${h.mode === 'exam' ? 'tag-exam' : 'tag-study'}">${h.mode === 'exam' ? 'Exam' : 'Study'}</span></td>
                    <td class="mono"><strong>${h.percentage}%</strong> <span class="muted">(${h.correct}/${h.total})</span></td>
                    <td><span class="${h.passed ? 'badge-pass' : 'badge-fail'}">${h.passed ? 'TARGET MET' : 'REVIEW'}</span></td>
                    <td class="mono">${formatDurationHuman(h.timeUsedSeconds)}</td>
                    <td><button class="btn btn-ghost btn-xs" data-view-report="${h.id}">Report</button></td>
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

  container.querySelector('#btn-hist-retry-missed')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: SUBJECTS.map((s) => s.id),
      filter: 'missed',
      timeMinutes: 0,
      title: 'Missed Questions Recall',
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#topic-sub-select')?.addEventListener('change', (e) => {
    selectedTopicSubject = e.target.value;
    renderHistoryView(container);
  });

  container.querySelectorAll('[data-drill-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const topic = btn.dataset.drillTopic;
      const res = store.startSession({
        mode: 'study',
        subjectIds: [selectedTopicSubject],
        topicFilter: topic,
        questionLimit: 20,
        timeMinutes: 0,
        title: topic,
      });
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
