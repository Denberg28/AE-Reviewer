import { SUBJECTS, SUBJECT_CATEGORIES } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from '../components/icons.js';
import { openLaunchModal } from '../components/launchModal.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils.js';

export function renderHomeView(container) {
  const overall = store.getOverallStats();
  const rec = store.getNextBestRecommendation();
  const { memory, streak, todayCount } = overall;
  const passingScore = store.data.preferences.passingScore || 75;
  const dailyGoal = rec.dailyGoal || 20;
  const goalPct = Math.min(100, Math.round((todayCount / dailyGoal) * 100));
  const populatedSubjectIds = SUBJECTS
    .filter((s) => store.getQuestionsBySubject(s.id).length > 0)
    .map((s) => s.id);

  container.innerHTML = `
    <div class="view-page home-page">
      <!-- Clean Study Header -->
      <section class="hub-header">
        <div class="hub-header-main">
          <div>
            <h1 class="page-title">Subjects</h1>
            <p class="page-subtitle">
              ${overall.totalBank} questions &middot; ${overall.populatedSubjects} of ${SUBJECTS.length} subjects
            </p>
          </div>
          <div class="hub-actions">
            <button class="btn btn-primary" id="hero-start-review" ${overall.totalBank === 0 ? 'disabled' : ''}>
              ${icon('play')} ${memory.due > 0 ? `Review Due (${memory.due})` : 'Mixed Review (20)'}
            </button>
            <button class="btn btn-navy-soft" id="hero-start-exam" ${populatedSubjectIds.length === 0 ? 'disabled' : ''}>
              ${icon('exam')} Mock Exam
            </button>
            <button class="btn btn-ghost" id="hero-open-bank">
              ${icon('upload')} Import
            </button>
          </div>
        </div>

        <!-- Telemetry Strip with Daily Goal -->
        <div class="retention-strip">
          <div class="ret-stat">
            <span class="ret-label">Due</span>
            <strong class="ret-val">${memory.due}</strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Weak</span>
            <strong class="ret-val ${memory.weak > 0 ? 'val-fail' : ''}">${memory.weak}</strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Mastered</span>
            <strong class="ret-val val-pass">${memory.mastered} <span class="ret-of">/ ${overall.totalBank}</span></strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat ret-goal-stat">
            <span class="ret-label">Today</span>
            <strong class="ret-val ${rec.goalMet ? 'val-pass' : ''}">${todayCount} <span class="ret-of">/ ${dailyGoal}</span></strong>
            <div class="goal-mini-bar"><div class="goal-mini-fill" style="width:${goalPct}%"></div></div>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Streak</span>
            <strong class="ret-val">${streak} ${streak === 1 ? 'day' : 'days'}</strong>
          </div>
        </div>

        <!-- Next Best Focus Strip (shown when there are weak, trouble, or due topics) -->
        ${(rec.weakestTopic || rec.troubleCount > 0) ? `
          <div class="focus-action-bar">
            <div class="focus-copy">
              <span class="focus-tag">Focus Next</span>
              ${rec.weakestTopic ? `
                <span>
                  <strong>${escapeHtml(rec.weakestTopic.topic)}</strong>
                  <span class="muted">(${escapeHtml(rec.weakestTopic.shortName)} &middot; ${rec.weakestTopic.weak} weak${rec.weakestTopic.trouble > 0 ? `, ${rec.weakestTopic.trouble} trouble` : ''})</span>
                </span>
              ` : `
                <span><strong>${rec.troubleCount} trouble ${rec.troubleCount === 1 ? 'item' : 'items'}</strong> missed multiple times</span>
              `}
            </div>
            <div class="focus-btns">
              ${rec.weakestTopic ? `
                <button
                  type="button"
                  class="btn btn-navy btn-xs"
                  id="btn-drill-weakest-topic"
                  data-subject="${escapeHtml(rec.weakestTopic.subjectId)}"
                  data-topic="${escapeHtml(rec.weakestTopic.topic)}"
                >
                  Drill Topic
                </button>
              ` : ''}
              ${rec.troubleCount > 0 ? `
                <button type="button" class="btn btn-ghost btn-xs" id="btn-drill-trouble-home">
                  Trouble Items (${rec.troubleCount})
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}
      </section>

      <!-- Official 3-Day PRC AELE Subject Grid -->
      ${SUBJECT_CATEGORIES.map((category) => {
        const subjects = SUBJECTS.filter((s) => s.category === category.id);
        return `
          <section class="category-section" aria-labelledby="cat-${category.id}">
            <div class="section-header">
              <h2 class="section-title" id="cat-${category.id}">${escapeHtml(category.name)}</h2>
              <span class="section-spec">${escapeHtml(category.typicalItemsLabel)} &middot; ${escapeHtml(category.typicalTimeLabel)}</span>
            </div>

            <div class="subject-grid-ae">
              ${subjects.map((sub) => {
                const perf = store.getSubjectPerformance(sub.id);
                const mem = perf.memory;
                const isBlank = perf.totalAvailable === 0;

                const masteredPct = mem.total > 0 ? (mem.mastered / mem.total) * 100 : 0;
                const learningPct = mem.total > 0 ? (mem.learning / mem.total) * 100 : 0;
                const weakPct = mem.total > 0 ? (mem.weak / mem.total) * 100 : 0;

                let statusPill = '<span class="pill-quiet">Empty</span>';
                if (!isBlank) {
                  if (mem.due > 0) {
                    statusPill = `<span class="pill-navy">${mem.due} due</span>`;
                  } else if (perf.latestScore !== null) {
                    statusPill = `<span class="${perf.latestScore >= passingScore ? 'pill-pass' : 'pill-fail'}">${perf.latestScore}%</span>`;
                  } else {
                    statusPill = `<span class="pill-quiet">${perf.totalAvailable} items</span>`;
                  }
                }

                const drillCount = Math.min(20, perf.totalAvailable);

                return `
                  <article class="subject-card ${isBlank ? 'subject-card-blank' : ''}" data-subject-id="${sub.id}">
                    <div class="subject-card-top">
                      <div class="subject-card-head-left">
                        <span class="subject-icon-chip" aria-hidden="true">${subjectIcon(sub.id)}</span>
                        <div class="subject-title-wrap">
                          <h3 class="subject-name">${escapeHtml(sub.name)}</h3>
                          <div class="subject-inline-spec">
                            <span>${perf.totalAvailable} items &middot; ${sub.timeAllocationLabel}</span>
                          </div>
                        </div>
                      </div>
                      <div class="subject-card-badges">
                        <span class="weight-pill" title="PRC AELE Weight">${sub.weight}%</span>
                        ${statusPill}
                      </div>
                    </div>

                    ${!isBlank ? `
                      <div class="memory-bar-wrap" title="Mastered: ${mem.mastered} | Learning: ${mem.learning} | Weak: ${mem.weak} | New: ${mem.unseen}">
                        <div class="memory-bar-track">
                          <div class="mem-seg seg-mastered" style="width:${masteredPct}%"></div>
                          <div class="mem-seg seg-learning" style="width:${learningPct}%"></div>
                          <div class="mem-seg seg-weak" style="width:${weakPct}%"></div>
                        </div>
                        <div class="memory-bar-meta">
                          <span>${mem.mastered} mastered &middot; ${mem.learning} learning</span>
                          <span>${perf.accuracy !== null ? `${perf.accuracy}%` : 'New'}</span>
                        </div>
                      </div>
                    ` : ''}

                    <div class="subject-card-actions">
                      ${isBlank ? `
                        <button class="btn btn-ghost btn-sm" data-action="upload" data-subject="${sub.id}" style="flex:1;">
                          ${icon('upload')} Add Questions
                        </button>
                      ` : `
                        <button class="btn btn-navy btn-sm" data-action="study" data-subject="${sub.id}">
                          ${icon('book')} Study (${drillCount})
                        </button>
                        <button class="btn btn-navy-soft btn-sm" data-action="exam" data-subject="${sub.id}">
                          ${icon('clock')} Exam (${Math.min(sub.officialItemCount, perf.totalAvailable)})
                        </button>
                        <button class="btn btn-ghost btn-sm" data-action="configure" data-subject="${sub.id}" title="Filter by topic, count, or timer">
                          Topics
                        </button>
                      `}
                    </div>
                  </article>
                `;
              }).join('')}
            </div>
          </section>
        `;
      }).join('')}
    </div>
  `;

  container.querySelector('#hero-start-review')?.addEventListener('click', () => {
    const res = store.startSmartReviewSession({ targetCount: 20 });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#hero-start-exam')?.addEventListener('click', () => {
    openLaunchModal({ defaultMode: 'exam', preselectedSubjectIds: populatedSubjectIds });
  });

  container.querySelector('#hero-open-bank')?.addEventListener('click', () => {
    store.setView('bank');
  });

  container.querySelector('#btn-drill-weakest-topic')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const res = store.startWeakTopicSession(btn.dataset.subject, btn.dataset.topic, 20);
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#btn-drill-trouble-home')?.addEventListener('click', () => {
    const res = store.startSession({
      mode: 'study',
      subjectIds: SUBJECTS.map((s) => s.id),
      filter: 'trouble',
      timeMinutes: 0,
      title: 'Trouble Items',
    });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const subjectId = btn.dataset.subject;
      const sub = SUBJECTS.find((s) => s.id === subjectId);
      if (!sub) return;

      if (action === 'upload') {
        store.openBankForSubject(subjectId);
        return;
      }

      if (action === 'configure') {
        openLaunchModal({ defaultMode: 'study', preselectedSubjectIds: [subjectId] });
        return;
      }

      if (action === 'study') {
        const res = store.startSmartReviewSession({ subjectId, targetCount: 20 });
        if (!res.ok) showToast(res.error, 'warning');
        return;
      }

      const loadedCount = store.getQuestionsBySubject(subjectId).length;
      if (loadedCount === 0) {
        showToast(`${sub.name} has no questions yet.`, 'warning');
        return;
      }

      const itemCount = Math.min(sub.officialItemCount, loadedCount);
      const preset = store.data.preferences.defaultTimerPreset || 'proportional';
      const minutes =
        preset === 'official'
          ? sub.officialTimeMinutes
          : Math.max(10, Math.round(itemCount * 2.5));

      const res = store.startSession({
        mode: 'exam',
        subjectIds: [subjectId],
        filter: 'all',
        questionLimit: itemCount,
        timeMinutes: minutes,
        title: sub.name,
      });
      if (!res.ok) showToast(res.error, 'warning');
    });
  });
}
