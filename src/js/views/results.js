import { store } from '../state.js';
import { formatDurationHuman, formatSeconds } from '../timer.js';
import { icon } from '../components/icons.js';
import { isElectronDesktop } from '../storage.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils.js';

let activeReviewFilter = 'all'; // 'all' | 'incorrect' | 'correct' | 'flagged'

export function renderResultsView(container) {
  const result = store.lastResult;
  if (!result) {
    store.setView('home');
    return;
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const missedUniqueIds = [...new Set(result.details.filter((d) => !d.isCorrect).map((d) => d.questionId))];
  const allUniqueIds = [...new Set(result.details.map((d) => d.questionId))];

  const filteredDetails = result.details.filter((d) => {
    if (activeReviewFilter === 'incorrect') return !d.isCorrect;
    if (activeReviewFilter === 'correct') return d.isCorrect;
    if (activeReviewFilter === 'flagged') return store.isFlagged(d.questionId);
    return true;
  });

  // Compute topic breakdown (backwards compatible with older saved history entries)
  let topicBreakdown = result.topicBreakdown;
  if (!Array.isArray(topicBreakdown)) {
    const map = new Map();
    for (const d of result.details || []) {
      const tp = d.topic || 'General';
      const key = `${d.subjectId}::${tp}`;
      if (!map.has(key)) {
        map.set(key, { subjectId: d.subjectId, topic: tp, correct: 0, total: 0 });
      }
      const e = map.get(key);
      e.total += 1;
      if (d.isCorrect) e.correct += 1;
    }
    topicBreakdown = Array.from(map.values())
      .map((t) => ({ ...t, percentage: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0 }))
      .sort((a, b) => a.percentage - b.percentage || b.total - a.total);
  }

  const avgSec = result.total > 0 ? Math.round(result.timeUsedSeconds / result.total) : 0;
  const dateFormatted = new Date(result.completedAt).toLocaleString();
  const requeuedCount = result.requeuedCount || 0;
  const recoveredCount = result.recoveredCount || 0;

  container.innerHTML = `
    <div class="view-page results-page">
      <!-- Score Banner -->
      <section class="result-banner ${result.passed ? 'banner-pass' : 'banner-fail'}">
        <div class="result-banner-left">
          <div class="result-badges">
            <span class="result-pill ${result.passed ? 'pill-pass' : 'pill-fail'}">
              ${result.passed ? `${icon('trophy')} ON TARGET` : `${icon('x')} NEEDS WORK`}
            </span>
            <span class="result-mode-tag">${result.mode === 'exam' ? 'EXAM' : 'STUDY'}</span>
            ${result.reason === 'timeout' ? `<span class="result-mode-tag tag-warn">TIME UP</span>` : ''}
          </div>
          <h1 class="result-title">${escapeHtml(result.title)}</h1>
          <p class="result-meta">${escapeHtml(dateFormatted)} &bull; Target: ${result.passingScore}%</p>

          <div class="result-actions no-print">
            ${missedUniqueIds.length > 0 ? `
              <button class="btn btn-gold" id="btn-retry-missed">
                ${icon('retry')} Drill Missed (${missedUniqueIds.length})
              </button>
            ` : ''}
            <button class="btn btn-outline-light" id="btn-retry-all">
              ${icon('retry')} Retry All
            </button>
            <button class="btn btn-outline-light" id="btn-print-report">
              ${icon('print')} Print
            </button>
            <button class="btn btn-outline-light" id="btn-back-subjects">
              Done
            </button>
          </div>
        </div>

        <div class="result-score-dial">
          <div class="score-circle ${result.passed ? 'circle-pass' : 'circle-fail'}">
            <span class="score-big">${result.percentage}%</span>
            <span class="score-frac">${result.correct} / ${result.total}</span>
          </div>
        </div>
      </section>

      <!-- Key Metrics Row -->
      <section class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Score</span>
          <strong class="kpi-value">${result.correct} Right &bull; ${result.incorrect} Wrong</strong>
          <span class="kpi-sub">${result.answered} of ${result.total} answered</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Time</span>
          <strong class="kpi-value">${formatDurationHuman(result.timeUsedSeconds)}</strong>
          <span class="kpi-sub">${avgSec}s/item &bull; ${result.timeLimitSeconds > 0 ? formatSeconds(result.timeLimitSeconds) : 'Untimed'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${requeuedCount > 0 ? 'Recovered' : 'Hints'}</span>
          <strong class="kpi-value">${requeuedCount > 0 ? `${recoveredCount}/${requeuedCount}` : result.hintsUsed}</strong>
          <span class="kpi-sub">${requeuedCount > 0 ? 'Missed items fixed on repeat' : 'Choices eliminated'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Retries</span>
          <strong class="kpi-value">${result.retriesUsed}</strong>
          <span class="kpi-sub">${requeuedCount > 0 ? `${result.hintsUsed} hints used` : 'Questions retried'}</span>
        </div>
      </section>

      <!-- By Subject -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>By Subject</h2>
          <span class="muted">Target: ${result.passingScore}%</span>
        </div>
        <div class="breakdown-list">
          ${result.subjectBreakdown.map((b) => `
            <div class="breakdown-row">
              <div class="breakdown-label">
                <strong>${escapeHtml(b.subjectName)}</strong>
                <span>${b.correct}/${b.total} (${b.percentage}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-bar ${b.percentage >= result.passingScore ? 'bar-pass' : 'bar-fail'}" style="width: ${b.percentage}%"></div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- By Topic (Weakest First + 1-Click Drill) -->
      ${topicBreakdown.length > 0 ? `
        <section class="panel-card">
          <div class="panel-head">
            <h2>By Topic</h2>
            <span class="muted">Lowest first &mdash; click Drill to master weak areas</span>
          </div>
          <div class="topic-results-list">
            ${topicBreakdown.map((t) => `
              <div class="topic-result-row">
                <div class="topic-result-main">
                  <div class="breakdown-label">
                    <strong>${escapeHtml(t.topic)}</strong>
                    <span class="mono ${t.percentage >= result.passingScore ? 'text-pass' : 'text-fail'}">${t.correct}/${t.total} (${t.percentage}%)</span>
                  </div>
                  <div class="progress-track">
                    <div class="progress-bar ${t.percentage >= result.passingScore ? 'bar-pass' : 'bar-fail'}" style="width: ${t.percentage}%"></div>
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-ghost btn-xs no-print"
                  data-drill-res-topic="${escapeHtml(t.topic)}"
                  data-drill-res-sub="${escapeHtml(t.subjectId)}"
                >
                  Drill
                </button>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      <!-- Detailed Review -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Review Answers</h2>
          <div class="filter-tabs no-print">
            <button class="tab-btn ${activeReviewFilter === 'all' ? 'active' : ''}" data-rev-filter="all">All (${result.details.length})</button>
            <button class="tab-btn ${activeReviewFilter === 'incorrect' ? 'active' : ''}" data-rev-filter="incorrect">Wrong (${result.incorrect})</button>
            <button class="tab-btn ${activeReviewFilter === 'correct' ? 'active' : ''}" data-rev-filter="correct">Right (${result.correct})</button>
            <button class="tab-btn ${activeReviewFilter === 'flagged' ? 'active' : ''}" data-rev-filter="flagged">Flagged</button>
          </div>
        </div>

        <div class="review-list">
          ${filteredDetails.length === 0 ? `
            <div class="empty-state">No items match this filter.</div>
          ` : filteredDetails.map((d, idx) => {
            const note = store.getNote(d.questionId);
            return `
              <article class="review-item ${d.isCorrect ? 'rev-pass' : 'rev-fail'}">
                <div class="review-item-head">
                  <div class="q-tags">
                    <span class="q-id-badge">${escapeHtml(d.questionId)}</span>
                    <span class="q-topic-badge">${escapeHtml(d.topic)}</span>
                    ${d.isRequeued ? `<span class="q-retry-badge">Retry Check</span>` : ''}
                    ${d.hintUsed ? `<span class="q-hint-badge">Hint</span>` : ''}
                    ${d.retried ? `<span class="q-retry-badge">Retried</span>` : ''}
                  </div>
                  <span class="rev-status ${d.isCorrect ? 'text-pass' : 'text-fail'}">
                    ${d.isCorrect ? `${icon('check')} Correct` : d.selectedIndex === null ? 'Skipped' : `${icon('x')} Wrong`}
                  </span>
                </div>

                <p class="review-question">${idx + 1}. ${escapeHtml(d.question)}</p>

                <div class="review-choices">
                  ${d.choices.map((ch, ci) => {
                    const isRight = ci === d.correctIndex;
                    const isPicked = ci === d.selectedIndex;
                    let cls = '';
                    if (isRight) cls = 'rev-ch-correct';
                    else if (isPicked) cls = 'rev-ch-wrong';
                    return `
                      <div class="rev-choice ${cls}">
                        <strong>${letters[ci]}.</strong> ${escapeHtml(ch)}
                        ${isRight ? '<span class="rev-tag tag-right">Answer</span>' : ''}
                        ${isPicked && !isRight ? '<span class="rev-tag tag-yours">Yours</span>' : ''}
                      </div>
                    `;
                  }).join('')}
                </div>

                ${(d.explanation || d.reference || note) ? `
                  <div class="review-explanation">
                    ${d.explanation ? `<div><strong>Explanation:</strong> ${escapeHtml(d.explanation)}</div>` : ''}
                    ${note ? `<div class="review-cue"><strong>Your cue:</strong> ${escapeHtml(note)}</div>` : ''}
                    ${d.reference ? `<div class="exp-ref">Ref: ${escapeHtml(d.reference)}</div>` : ''}
                  </div>
                ` : ''}
              </article>
            `;
          }).join('')}
        </div>
      </section>
    </div>
  `;

  container.querySelector('#btn-retry-missed')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: result.subjectIds,
      questionIds: missedUniqueIds,
      timeMinutes: 0,
      title: `Missed · ${result.title}`,
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#btn-retry-all')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: result.mode,
      subjectIds: result.subjectIds,
      questionIds: allUniqueIds,
      timeMinutes: Math.round(result.timeLimitSeconds / 60),
      title: result.title,
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelectorAll('[data-drill-res-topic]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = store.startWeakTopicSession(btn.dataset.drillResSub, btn.dataset.drillResTopic, 20);
      if (!res.ok) showToast(res.error, 'warning');
    });
  });

  container.querySelector('#btn-print-report')?.addEventListener('click', () => {
    if (isElectronDesktop()) {
      window.electronAPI.printReport();
    } else {
      window.print();
    }
  });

  container.querySelector('#btn-back-subjects')?.addEventListener('click', () => {
    store.setView('home');
  });

  container.querySelectorAll('[data-rev-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeReviewFilter = btn.dataset.revFilter;
      renderResultsView(container);
    });
  });
}
