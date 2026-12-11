import { store } from '../state.js';
import { formatDurationHuman, formatSeconds } from '../timer.js';
import { icon } from '../components/icons.js';
import { isElectronDesktop } from '../storage.js';
import { showToast } from '../components/toast.js';

let activeReviewFilter = 'all'; // 'all' | 'incorrect' | 'correct' | 'flagged'

export function renderResultsView(container) {
  const result = store.lastResult;
  if (!result) {
    store.setView('home');
    return;
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const missedIds = result.details.filter((d) => !d.isCorrect).map((d) => d.questionId);
  const allIds = result.details.map((d) => d.questionId);

  const filteredDetails = result.details.filter((d) => {
    if (activeReviewFilter === 'incorrect') return !d.isCorrect;
    if (activeReviewFilter === 'correct') return d.isCorrect;
    if (activeReviewFilter === 'flagged') return store.isFlagged(d.questionId);
    return true;
  });

  const avgSec = result.total > 0 ? Math.round(result.timeUsedSeconds / result.total) : 0;
  const dateFormatted = new Date(result.completedAt).toLocaleString();

  container.innerHTML = `
    <div class="view-page results-page">
      <!-- Score Report Banner -->
      <section class="result-banner ${result.passed ? 'banner-pass' : 'banner-fail'}">
        <div class="result-banner-left">
          <div class="result-badges">
            <span class="result-pill ${result.passed ? 'pill-pass' : 'pill-fail'}">
              ${result.passed ? `${icon('trophy')} TARGET MET` : `${icon('x')} NEEDS REVIEW`}
            </span>
            <span class="result-mode-tag">${result.mode === 'exam' ? 'PRACTICE EXAM' : 'STUDY SESSION'}</span>
            ${result.reason === 'timeout' ? `<span class="result-mode-tag tag-warn">TIME EXPIRED</span>` : ''}
          </div>
          <h1 class="result-title">${result.title}</h1>
          <p class="result-meta">Completed ${dateFormatted} &bull; Practice benchmark: ${result.passingScore}% (self-paced practice only)</p>

          <div class="result-actions no-print">
            ${missedIds.length > 0 ? `
              <button class="btn btn-gold" id="btn-retry-missed">
                ${icon('retry')} Retry Missed Questions (${missedIds.length})
              </button>
            ` : ''}
            <button class="btn btn-outline-light" id="btn-retry-all">
              ${icon('retry')} Retry Full Session
            </button>
            <button class="btn btn-outline-light" id="btn-print-report">
              ${icon('print')} Print Report
            </button>
            <button class="btn btn-outline-light" id="btn-back-subjects">
              Back to Subjects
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
          <span class="kpi-label">Score Breakdown</span>
          <strong class="kpi-value">${result.correct} Correct &bull; ${result.incorrect} Missed</strong>
          <span class="kpi-sub">${result.answered} of ${result.total} answered</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Time Used</span>
          <strong class="kpi-value">${formatDurationHuman(result.timeUsedSeconds)}</strong>
          <span class="kpi-sub">Avg ${avgSec}s/item &bull; Limit ${result.timeLimitSeconds > 0 ? formatSeconds(result.timeLimitSeconds) : 'Untimed'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Hints Used</span>
          <strong class="kpi-value">${result.hintsUsed}</strong>
          <span class="kpi-sub">1 wrong choice eliminated per hint</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Question Retries</span>
          <strong class="kpi-value">${result.retriesUsed}</strong>
          <span class="kpi-sub">Live score recalculated on retry</span>
        </div>
      </section>

      <!-- Per-Subject Performance Breakdown -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Subject Performance Breakdown</h2>
          <span class="muted">Passing target: ${result.passingScore}%</span>
        </div>
        <div class="breakdown-list">
          ${result.subjectBreakdown.map((b) => `
            <div class="breakdown-row">
              <div class="breakdown-label">
                <strong>${b.subjectName}</strong>
                <span>${b.correct}/${b.total} (${b.percentage}%)</span>
              </div>
              <div class="progress-track">
                <div class="progress-bar ${b.percentage >= result.passingScore ? 'bar-pass' : 'bar-fail'}" style="width: ${b.percentage}%"></div>
              </div>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Detailed Question Review -->
      <section class="panel-card">
        <div class="panel-head">
          <h2>Question-by-Question Review</h2>
          <div class="filter-tabs no-print">
            <button class="tab-btn ${activeReviewFilter === 'all' ? 'active' : ''}" data-rev-filter="all">All (${result.details.length})</button>
            <button class="tab-btn ${activeReviewFilter === 'incorrect' ? 'active' : ''}" data-rev-filter="incorrect">Incorrect (${missedIds.length})</button>
            <button class="tab-btn ${activeReviewFilter === 'correct' ? 'active' : ''}" data-rev-filter="correct">Correct (${result.correct})</button>
            <button class="tab-btn ${activeReviewFilter === 'flagged' ? 'active' : ''}" data-rev-filter="flagged">Flagged</button>
          </div>
        </div>

        <div class="review-list">
          ${filteredDetails.length === 0 ? `
            <div class="empty-state">No questions match this filter.</div>
          ` : filteredDetails.map((d, idx) => `
            <article class="review-item ${d.isCorrect ? 'rev-pass' : 'rev-fail'}">
              <div class="review-item-head">
                <div class="q-tags">
                  <span class="q-id-badge">${d.questionId}</span>
                  <span class="q-topic-badge">${d.topic}</span>
                  ${d.hintUsed ? `<span class="q-hint-badge">Hint Used</span>` : ''}
                  ${d.retried ? `<span class="q-retry-badge">Retried</span>` : ''}
                </div>
                <span class="rev-status ${d.isCorrect ? 'text-pass' : 'text-fail'}">
                  ${d.isCorrect ? `${icon('check')} Correct` : d.selectedIndex === null ? 'Unanswered' : `${icon('x')} Incorrect`}
                </span>
              </div>

              <p class="review-question">${idx + 1}. ${d.question}</p>

              <div class="review-choices">
                ${d.choices.map((ch, ci) => {
                  const isRight = ci === d.correctIndex;
                  const isPicked = ci === d.selectedIndex;
                  let cls = '';
                  if (isRight) cls = 'rev-ch-correct';
                  else if (isPicked) cls = 'rev-ch-wrong';
                  return `
                    <div class="rev-choice ${cls}">
                      <strong>${letters[ci]}.</strong> ${ch}
                      ${isRight ? '<span class="rev-tag tag-right">Correct Answer</span>' : ''}
                      ${isPicked && !isRight ? '<span class="rev-tag tag-yours">Your Answer</span>' : ''}
                    </div>
                  `;
                }).join('')}
              </div>

              ${(d.explanation || d.reference) ? `
                <div class="review-explanation">
                  ${d.explanation ? `<div><strong>Explanation:</strong> ${d.explanation}</div>` : ''}
                  ${d.reference ? `<div class="exp-ref">Ref: ${d.reference}</div>` : ''}
                </div>
              ` : ''}
            </article>
          `).join('')}
        </div>
      </section>
    </div>
  `;

  container.querySelector('#btn-retry-missed')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: result.subjectIds,
      questionIds: missedIds,
      timeMinutes: Math.max(5, missedIds.length * 2),
      title: `Retry Missed — ${result.title}`,
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#btn-retry-all')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: result.mode,
      subjectIds: result.subjectIds,
      questionIds: allIds,
      timeMinutes: Math.round(result.timeLimitSeconds / 60),
      title: result.title,
    });
    if (!res.ok) showToast(res.error, 'warning');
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
