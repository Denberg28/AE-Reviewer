import { SUBJECTS, SUBJECT_CATEGORIES } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon, subjectIcon } from '../components/icons.js';
import { openLaunchModal } from '../components/launchModal.js';
import { showToast } from '../components/toast.js';

export function renderHomeView(container) {
  const overall = store.getOverallStats();
  const { memory, streak, todayCount } = overall;
  const passingScore = store.data.preferences.passingScore || 75;
  const populatedSubjectIds = SUBJECTS
    .filter((s) => store.getQuestionsBySubject(s.id).length > 0)
    .map((s) => s.id);

  container.innerHTML = `
    <div class="view-page home-page">
      <!-- Minimalist Study Hub Header -->
      <section class="hub-header">
        <div class="hub-header-main">
          <div>
            <h1 class="page-title">AE Study Hub</h1>
            <p class="page-subtitle">
              ${overall.totalBank} questions loaded across ${overall.populatedSubjects} of ${SUBJECTS.length} PRC AELE subjects
            </p>
          </div>
          <div class="hub-actions">
            <button class="btn btn-primary" id="hero-smart-recall" ${overall.totalBank === 0 ? 'disabled' : ''}>
              ${icon('play')} Smart Recall${memory.due > 0 ? ` (${memory.due} due)` : ' (20)'}
            </button>
            <button class="btn btn-navy-soft" id="hero-start-exam" ${populatedSubjectIds.length === 0 ? 'disabled' : ''}>
              ${icon('exam')} Practice Exam
            </button>
            <button class="btn btn-ghost" id="hero-open-bank">
              ${icon('upload')} Import Excel / JSON
            </button>
          </div>
        </div>

        <!-- Quiet Memory Retention Telemetry Strip -->
        <div class="retention-strip">
          <div class="ret-stat">
            <span class="ret-label">Due for Review</span>
            <strong class="ret-val">${memory.due}</strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Weak / Missed</span>
            <strong class="ret-val ${memory.weak > 0 ? 'val-fail' : ''}">${memory.weak}</strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Mastered</span>
            <strong class="ret-val val-pass">${memory.mastered} <span class="ret-of">/ ${overall.totalBank}</span></strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Reviewed Today</span>
            <strong class="ret-val">${todayCount}</strong>
          </div>
          <div class="ret-divider"></div>
          <div class="ret-stat">
            <span class="ret-label">Study Streak</span>
            <strong class="ret-val">${streak} ${streak === 1 ? 'day' : 'days'}</strong>
          </div>
        </div>
      </section>

      <!-- Official 3-Day PRC AELE Subject Blueprint -->
      ${SUBJECT_CATEGORIES.map((category) => {
        const subjects = SUBJECTS.filter((s) => s.category === category.id);
        return `
          <section class="category-section" aria-labelledby="cat-${category.id}">
            <div class="section-header">
              <h2 class="section-title" id="cat-${category.id}">${category.name}</h2>
              <span class="section-spec">${category.typicalItemsLabel} &middot; ${category.typicalTimeLabel}</span>
            </div>

            <div class="subject-grid-ae">
              ${subjects.map((sub) => {
                const perf = store.getSubjectPerformance(sub.id);
                const mem = perf.memory;
                const isBlank = perf.totalAvailable === 0;

                const masteredPct = mem.total > 0 ? (mem.mastered / mem.total) * 100 : 0;
                const learningPct = mem.total > 0 ? (mem.learning / mem.total) * 100 : 0;
                const weakPct = mem.total > 0 ? (mem.weak / mem.total) * 100 : 0;

                let statusPill = '<span class="pill-quiet">Blank</span>';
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
                          <h3 class="subject-name">${sub.name}</h3>
                          <div class="subject-inline-spec">
                            ${isBlank
                              ? `<span>0 loaded &middot; ${sub.timeAllocationLabel} PRC slot</span>`
                              : `<span>${perf.totalAvailable} loaded &middot; ${sub.timeAllocationLabel} PRC slot</span>`}
                          </div>
                        </div>
                      </div>
                      <div class="subject-card-badges">
                        <span class="weight-pill" title="Official PRC AELE Exam Weight">${sub.weight}%</span>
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
                          <span>${perf.accuracy !== null ? `${perf.accuracy}% acc` : 'Unstarted'}</span>
                        </div>
                      </div>
                    ` : ''}

                    <div class="subject-card-actions">
                      ${isBlank ? `
                        <button class="btn btn-ghost btn-sm" data-action="upload" data-subject="${sub.id}" style="flex:1;">
                          ${icon('upload')} Import Excel / Add Questions
                        </button>
                      ` : `
                        <button class="btn btn-navy btn-sm" data-action="smart" data-subject="${sub.id}">
                          ${icon('book')} Smart Study (${drillCount})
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

  container.querySelector('#hero-smart-recall')?.addEventListener('click', () => {
    const res = store.startSmartReviewSession({ targetCount: 20 });
    if (!res.ok) showToast(res.error, 'warning');
  });

  container.querySelector('#hero-start-exam')?.addEventListener('click', () => {
    openLaunchModal({ defaultMode: 'exam', preselectedSubjectIds: populatedSubjectIds });
  });

  container.querySelector('#hero-open-bank')?.addEventListener('click', () => {
    store.setView('bank');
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

      if (action === 'smart') {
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
