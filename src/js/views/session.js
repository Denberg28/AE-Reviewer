import { getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { formatSeconds } from '../timer.js';
import { icon } from '../components/icons.js';
import { openCalculatorModal } from '../components/calculator.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils.js';

let notePanelOpen = false;
let paletteDrawerOpen = false;
let lastRenderedQuestionId = null;

const BOX_LABELS = {
  0: { label: 'New', cls: 'box-new' },
  1: { label: 'Weak', cls: 'box-weak' },
  2: { label: 'Learning', cls: 'box-learning' },
  3: { label: 'Reviewing', cls: 'box-reviewing' },
  4: { label: 'Mastered', cls: 'box-mastered' },
};

function playTone(type) {
  if (!store.data.preferences.soundEffects) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'correct') {
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.1);
    } else if (type === 'incorrect') {
      osc.frequency.setValueAtTime(280, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(210, ctx.currentTime + 0.13);
    } else {
      osc.frequency.setValueAtTime(520, ctx.currentTime);
    }
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch {
    // Ignore audio context restrictions
  }
}

export function handleSessionAnswerSelect(choiceIdx) {
  const ses = store.activeSession;
  if (!ses) return;
  const isStudy = ses.mode === 'study';
  const outcome = store.selectAnswer(choiceIdx);
  if (outcome && isStudy) {
    playTone(outcome.isCorrect ? 'correct' : 'incorrect');
    if (outcome.recovered) {
      showToast('Recovered! Scheduled for tomorrow.', 'success', 2000);
    } else if (outcome.requeued) {
      showToast('Missed — will repeat in 3 items.', 'info', 2200);
    }
  }
}

export function handleSessionConfidenceRate(rating) {
  const ses = store.activeSession;
  if (!ses || ses.mode !== 'study') return;
  const currentIdx = ses.currentIndex;
  store.rateMemoryConfidence(rating);

  const msg =
    rating === 'again'
      ? 'Repeating soon.'
      : rating === 'hard'
        ? 'Review in 1 day.'
        : rating === 'good'
          ? 'Review in 3 days.'
          : 'Mastered · 7 days.';
  showToast(msg, 'info', 1600);

  if (store.data.preferences.autoAdvanceOnRate && store.activeSession && currentIdx < store.activeSession.items.length - 1) {
    store.goToQuestion(currentIdx + 1);
  }
}

export function toggleSessionNotePanel(container) {
  notePanelOpen = !notePanelOpen;
  renderSessionView(container);
  if (notePanelOpen) {
    container.querySelector('#q-note-textarea')?.focus();
  }
}

export function toggleSessionGridDrawer(container) {
  paletteDrawerOpen = !paletteDrawerOpen;
  renderSessionView(container);
}

export function updateSessionTimerDOM(snapshot) {
  const clockEl = document.getElementById('session-clock-value');
  const pillEl = document.getElementById('session-timer-pill');
  if (!clockEl || !pillEl) return;

  const isCountdown = snapshot.totalSeconds > 0;
  clockEl.textContent = isCountdown
    ? formatSeconds(snapshot.remainingSeconds)
    : formatSeconds(snapshot.elapsedSeconds);

  pillEl.classList.remove('timer-normal', 'timer-warning', 'timer-critical', 'timer-paused');
  if (snapshot.paused) pillEl.classList.add('timer-paused');
  else pillEl.classList.add(`timer-${snapshot.urgency}`);
}

export function renderSessionView(container) {
  const ses = store.activeSession;
  if (!ses) {
    store.setView('home');
    return;
  }

  const idx = ses.currentIndex;
  const q = ses.items[idx];
  const sub = getSubjectById(q.subjectId);
  const answer = ses.answers[idx] || null;
  const isAnswered = Boolean(answer && answer.selectedIndex !== null);
  const eliminated = ses.eliminatedChoices[idx] || [];
  const hintAlreadyUsed = eliminated.length >= 1;
  const isStudy = ses.mode === 'study';
  const showInstantFeedback = isStudy && store.data.preferences.instantFeedbackInStudy && isAnswered;
  const choicesHidden = isStudy && ses.recallFirst && !ses.revealedChoices[idx] && !isAnswered;
  const isFlagged = store.isFlagged(q.id);
  const savedNote = store.getNote(q.id);
  const liveScore = store.getLiveScore();
  const snap = ses.timerSnapshot;
  const boxNum = store.getQuestionBox(q.id);
  const boxInfo = BOX_LABELS[boxNum] || BOX_LABELS[0];
  const isTrouble = store.isTroubleItem(q.id);
  const rating = ses.confidenceRatings[idx] || null;
  const nextUnansweredIdx = store.findNextUnansweredIndex(idx);

  if (lastRenderedQuestionId !== `${q.id}-${idx}`) {
    notePanelOpen = false;
    lastRenderedQuestionId = `${q.id}-${idx}`;
  }

  const canUseHint =
    !hintAlreadyUsed &&
    !(isStudy && isAnswered) &&
    (isStudy || store.data.preferences.allowHintInExam);

  const canRetryCurrent =
    isAnswered &&
    ((isStudy && store.data.preferences.allowRetryInStudy) || !isStudy);

  const isCountdown = snap.totalSeconds > 0;
  const timerDisplay = isCountdown
    ? formatSeconds(snap.remainingSeconds)
    : formatSeconds(snap.elapsedSeconds);

  const progressPct = ses.items.length > 0 ? Math.round(((idx + 1) / ses.items.length) * 100) : 0;
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  container.innerHTML = `
    <div class="session-page zen-session">
      <!-- Slim Top Progress Line -->
      <div class="session-progress-rail" aria-hidden="true">
        <div class="session-progress-fill" style="width:${progressPct}%"></div>
      </div>

      <!-- Clean Single-Row Session Header -->
      <header class="session-topbar minimal-topbar">
        <div class="session-title-block">
          ${!isStudy ? `<span class="mode-badge badge-exam">EXAM</span>` : ''}
          <strong class="session-name">${escapeHtml(ses.title)}</strong>
          <span class="session-sep">&middot;</span>
          <span class="session-counter mono">${idx + 1} / ${ses.items.length}</span>
        </div>

        <div class="session-metrics-group">
          <div class="live-score-inline" id="live-score-box" title="Live score">
            ${isStudy ? `
              <span class="score-label">Score</span>
              <strong class="mono">${liveScore.correct}/${liveScore.answered}</strong>
              <span class="score-pct ${liveScore.answered > 0 && liveScore.percentage >= store.data.preferences.passingScore ? 'pct-pass' : liveScore.answered > 0 ? 'pct-warn' : ''}">
                ${liveScore.answered > 0 ? `${liveScore.percentage}%` : '--%'}
              </span>
            ` : `
              <span class="score-label">Done</span>
              <strong class="mono">${liveScore.answered}/${liveScore.total}</strong>
            `}
          </div>

          <div class="timer-chip ${snap.paused ? 'timer-paused' : `timer-${snap.urgency}`}" id="session-timer-pill" title="${isCountdown ? 'Time left' : 'Elapsed time'}">
            ${icon('clock')}
            <span class="mono" id="session-clock-value">${timerDisplay}</span>
          </div>

          ${isStudy ? `
            <button
              class="btn btn-ghost btn-xs ${ses.recallFirst ? 'active-btn' : ''}"
              id="btn-toggle-recall-first"
              title="Hide choices until you think of the answer first"
            >
              ${ses.recallFirst ? 'Choices Hidden' : 'Think First'}
            </button>
          ` : ''}

          <button class="btn btn-ghost btn-xs ${paletteDrawerOpen ? 'active-btn' : ''}" id="btn-toggle-palette" title="Question grid (G)">
            Grid
          </button>

          <button class="btn btn-ghost btn-xs" id="btn-pause-timer" title="Pause timer">
            ${snap.paused ? 'Resume' : 'Pause'}
          </button>

          <button class="btn btn-gold btn-xs" id="btn-finish-session">
            Finish
          </button>
        </div>
      </header>

      ${snap.paused ? `
        <div class="paused-overlay-card">
          <div class="paused-inner">
            <div class="paused-icon">${icon('pause')}</div>
            <h2>Paused</h2>
            <p>Timer paused. Question hidden.</p>
            <button class="btn btn-gold" id="btn-resume-overlay">${icon('play')} Resume</button>
          </div>
        </div>
      ` : `
        <div class="zen-layout ${paletteDrawerOpen ? 'drawer-open' : ''}">
          <!-- Centered Focused Question Column -->
          <section class="zen-question-col" aria-label="Question">
            <div class="question-card zen-card">
              <div class="zen-meta-line">
                <div class="zen-meta-left">
                  <span class="zen-topic">${escapeHtml(q.topic || (sub ? sub.name : ''))}</span>
                  <span class="zen-dot">&middot;</span>
                  <span class="zen-qid mono">${escapeHtml(q.id)}</span>
                  <span class="source-badge">${escapeHtml(q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI'))}</span>
                  <span class="memory-pill ${boxInfo.cls}">${boxInfo.label}</span>
                  ${isTrouble ? `<span class="memory-pill box-trouble" title="Missed multiple times">Trouble</span>` : ''}
                  ${q.isRequeued ? `<span class="memory-pill box-requeued">Retry Check</span>` : ''}
                  ${answer?.retried ? `<span class="memory-pill box-retried">Retried</span>` : ''}
                </div>
                ${store.data.preferences.showReferences && q.reference ? `
                  <span class="q-ref">${escapeHtml(q.reference)}</span>
                ` : ''}
              </div>

              <div class="question-stem zen-stem">${escapeHtml(q.question)}</div>

              <!-- Think-First Curtain or Choices -->
              ${choicesHidden ? `
                <div class="think-first-box">
                  <div class="think-first-copy">
                    <strong>Think of the answer first.</strong>
                    <span>Retrieve the formula or rule before checking choices.</span>
                  </div>
                  <button type="button" class="btn btn-navy btn-sm" id="btn-reveal-choices">
                    Show Choices <kbd>Space</kbd>
                  </button>
                </div>
              ` : `
                <div class="choices-list" role="radiogroup" aria-label="Answer choices">
                  ${q.choices.map((choiceText, cIdx) => {
                    const isEliminated = eliminated.includes(cIdx);
                    const isSelected = isAnswered && answer.selectedIndex === cIdx;
                    const isCorrectChoice = cIdx === q.correctIndex;

                    let stateClass = '';
                    let statusIcon = '';

                    if (isEliminated) {
                      stateClass = 'choice-eliminated';
                    } else if (showInstantFeedback) {
                      if (isCorrectChoice) {
                        stateClass = 'choice-correct';
                        statusIcon = `<span class="choice-indicator ind-correct">${icon('check')}</span>`;
                      } else if (isSelected && !isCorrectChoice) {
                        stateClass = 'choice-incorrect';
                        statusIcon = `<span class="choice-indicator ind-incorrect">${icon('x')}</span>`;
                      } else {
                        stateClass = 'choice-muted';
                      }
                    } else if (isSelected) {
                      stateClass = 'choice-selected';
                      statusIcon = `<span class="choice-indicator ind-selected">Selected</span>`;
                    }

                    return `
                      <button
                        type="button"
                        class="choice-btn ${stateClass}"
                        data-choice-index="${cIdx}"
                        ${isEliminated || (isStudy && isAnswered) ? 'disabled' : ''}
                      >
                        <span class="choice-letter">${letters[cIdx]}</span>
                        <span class="choice-text">${escapeHtml(choiceText)}</span>
                        ${isEliminated ? `<span class="choice-indicator ind-eliminated">Removed</span>` : statusIcon}
                      </button>
                    `;
                  }).join('')}
                </div>
              `}

              <!-- Study Mode Feedback + Spaced Review Schedule -->
              ${showInstantFeedback ? `
                <div class="explanation-box ${answer.isCorrect ? 'exp-correct' : 'exp-incorrect'}">
                  <div class="exp-header">
                    <div class="exp-status">
                      ${answer.isCorrect
                        ? `${icon('check')} <strong>${answer.recovered ? 'Recovered' : 'Correct'}</strong>`
                        : `${icon('x')} <strong>Wrong</strong> &mdash; Answer: <strong>${letters[q.correctIndex]}</strong>`}
                    </div>
                    <div class="exp-head-actions">
                      ${!answer.isCorrect && !savedNote ? `
                        <button type="button" class="btn btn-xs btn-ghost" id="btn-add-cue-inline">
                          ${icon('note')} Add Cue
                        </button>
                      ` : ''}
                      ${!answer.isCorrect && store.data.preferences.allowRetryInStudy ? `
                        <button type="button" class="btn btn-xs btn-gold" id="btn-retry-inline">
                          ${icon('retry')} Try Again
                        </button>
                      ` : ''}
                    </div>
                  </div>
                  ${q.explanation
                    ? `<p class="exp-body">${escapeHtml(q.explanation)}</p>`
                    : `<p class="exp-body">${escapeHtml(q.choices[q.correctIndex])}</p>`}

                  ${savedNote ? `
                    <div class="inline-memory-cue">
                      <strong>Your cue:</strong> ${escapeHtml(savedNote)}
                    </div>
                  ` : ''}

                  <div class="recall-rating-bar">
                    <span class="recall-prompt">Next review:</span>
                    <div class="recall-btns">
                      <button type="button" class="recall-btn ${rating === 'again' ? 'active' : ''}" data-rate="again" title="Repeat soon (1)"><kbd>1</kbd> Again <span>Soon</span></button>
                      <button type="button" class="recall-btn ${rating === 'hard' ? 'active' : ''}" data-rate="hard" title="Review in 1 day (2)"><kbd>2</kbd> Hard <span>1d</span></button>
                      <button type="button" class="recall-btn ${rating === 'good' ? 'active' : ''}" data-rate="good" title="Review in 3 days (3)"><kbd>3</kbd> Good <span>3d</span></button>
                      <button type="button" class="recall-btn ${rating === 'easy' ? 'active' : ''}" data-rate="easy" title="Review in 7 days (4)"><kbd>4</kbd> Easy <span>7d</span></button>
                    </div>
                  </div>
                </div>
              ` : ''}

              <!-- Quiet Utility Row -->
              <div class="question-toolbar quiet-toolbar">
                <div class="toolbar-left">
                  <button
                    type="button"
                    class="btn btn-hint btn-sm"
                    id="btn-use-hint"
                    ${canUseHint ? '' : 'disabled'}
                    title="Remove 1 wrong choice (H)"
                  >
                    ${icon('hint')}
                    <span>${hintAlreadyUsed ? 'Hint Used' : 'Hint'}</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-retry btn-sm"
                    id="btn-retry-question"
                    ${canRetryCurrent ? '' : 'disabled'}
                    title="Retry question (R)"
                  >
                    ${icon('retry')}
                    <span>Retry</span>
                  </button>
                </div>

                <div class="toolbar-right">
                  <button
                    type="button"
                    class="btn btn-tool ${isFlagged ? 'active-flag' : ''}"
                    id="btn-flag-question"
                    title="Flag (F)"
                  >
                    ${icon('flag')}
                    <span>${isFlagged ? 'Flagged' : 'Flag'}</span>
                  </button>

                  <button
                    type="button"
                    class="btn btn-tool ${notePanelOpen || savedNote ? 'active-note' : ''}"
                    id="btn-toggle-note"
                    title="Memory cue / note (N)"
                  >
                    ${icon('note')}
                    <span>${savedNote ? 'Cue' : 'Add Cue'}</span>
                  </button>

                  <button type="button" class="btn btn-tool" id="btn-open-calc" title="Calculator (Alt+C)">
                    Calc
                  </button>
                </div>
              </div>

              <!-- Per-Question Memory Cue / Note -->
              ${notePanelOpen ? `
                <div class="note-drawer">
                  <div class="note-drawer-head">
                    <label for="q-note-textarea"><strong>Memory Cue (${escapeHtml(q.id)})</strong></label>
                    <button type="button" class="btn btn-navy btn-xs" id="btn-save-note">Save</button>
                  </div>
                  <textarea
                    id="q-note-textarea"
                    class="note-textarea"
                    rows="2"
                    placeholder="Write a short formula, rule, or why you missed it..."
                  >${escapeHtml(savedNote)}</textarea>
                </div>
              ` : ''}
            </div>

            <!-- Prev / Next Footer -->
            <div class="session-footer-nav">
              <button type="button" class="btn btn-ghost btn-sm" id="btn-prev-q" ${idx === 0 ? 'disabled' : ''}>
                ${icon('arrowLeft')} Prev
              </button>
              <button type="button" class="link-btn" id="btn-abandon-session">Exit</button>
              ${idx < ses.items.length - 1 ? `
                <button type="button" class="btn btn-navy btn-sm" id="btn-next-q">
                  Next ${icon('arrowRight')}
                </button>
              ` : `
                <button type="button" class="btn btn-gold btn-sm" id="btn-finish-bottom">
                  ${icon('check')} Finish
                </button>
              `}
            </div>
          </section>

          <!-- Collapsible Question Palette Drawer -->
          ${paletteDrawerOpen ? `
            <aside class="session-sidebar zen-drawer" aria-label="Question Grid">
              <div class="palette-card">
                <div class="palette-header">
                  <h3>Questions</h3>
                  <span class="palette-count">${liveScore.answered}/${ses.items.length}</span>
                </div>

                ${nextUnansweredIdx >= 0 && liveScore.answered < ses.items.length ? `
                  <button type="button" class="btn btn-ghost btn-xs" id="btn-jump-unanswered" style="width:100%;">
                    Next Unanswered (#${nextUnansweredIdx + 1})
                  </button>
                ` : ''}

                <div class="palette-grid">
                  ${ses.items.map((item, i) => {
                    const ans = ses.answers[i];
                    const hasAns = Boolean(ans && ans.selectedIndex !== null);
                    const flagged = store.isFlagged(item.id);

                    let cls = 'pal-unanswered';
                    if (hasAns) {
                      if (isStudy && store.data.preferences.instantFeedbackInStudy) {
                        cls = ans.isCorrect ? 'pal-correct' : 'pal-incorrect';
                      } else {
                        cls = 'pal-answered';
                      }
                    }
                    if (i === idx) cls += ' pal-current';
                    if (flagged) cls += ' pal-flagged';

                    return `
                      <button
                        type="button"
                        class="palette-item ${cls}"
                        data-jump-index="${i}"
                        title="Item ${i + 1}${item.isRequeued ? ' (Retry Check)' : ''}"
                      >
                        ${i + 1}
                        ${flagged ? '<span class="pal-flag-dot"></span>' : ''}
                      </button>
                    `;
                  }).join('')}
                </div>

                <div class="session-mini-stats inline-mini">
                  <div class="mini-stat-row"><span>Hints</span><strong>${ses.hintsUsed}</strong></div>
                  <div class="mini-stat-row"><span>Retries</span><strong>${ses.retriesUsed}</strong></div>
                  <div class="mini-stat-row"><span>Flagged</span><strong>${ses.items.filter((it) => store.isFlagged(it.id)).length}</strong></div>
                </div>
              </div>
            </aside>
          ` : ''}
        </div>
      `}
    </div>
  `;

  // Think-First toggle & reveal
  container.querySelector('#btn-toggle-recall-first')?.addEventListener('click', () => {
    const enabled = store.toggleSessionRecallFirst();
    showToast(enabled ? 'Think First on — choices hidden until revealed.' : 'Think First off.', 'info', 1800);
  });

  container.querySelector('#btn-reveal-choices')?.addEventListener('click', () => {
    store.revealCurrentChoices();
  });

  // Wire choices
  container.querySelectorAll('[data-choice-index]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handleSessionAnswerSelect(Number(btn.dataset.choiceIndex));
    });
  });

  // Spaced repetition confidence rating buttons
  container.querySelectorAll('[data-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      handleSessionConfidenceRate(btn.dataset.rate);
    });
  });

  // Toggle collapsible palette drawer
  container.querySelector('#btn-toggle-palette')?.addEventListener('click', () => {
    toggleSessionGridDrawer(container);
  });

  container.querySelector('#btn-jump-unanswered')?.addEventListener('click', () => {
    const target = store.findNextUnansweredIndex(idx);
    if (target >= 0) store.goToQuestion(target);
  });

  // Hint
  container.querySelector('#btn-use-hint')?.addEventListener('click', () => {
    const res = store.useHintOnCurrent();
    if (res.ok) {
      playTone('hint');
      showToast(`Removed ${res.letter}.`, 'gold', 1800);
    } else if (res.reason) {
      showToast(res.reason, 'warning', 1800);
    }
  });

  // Retry
  const handleRetry = () => {
    const res = store.retryCurrentQuestion();
    if (res.ok) showToast('Cleared. Try again.', 'info', 1600);
  };
  container.querySelector('#btn-retry-question')?.addEventListener('click', handleRetry);
  container.querySelector('#btn-retry-inline')?.addEventListener('click', handleRetry);

  // Flag
  container.querySelector('#btn-flag-question')?.addEventListener('click', () => {
    const nowFlagged = store.toggleFlag(q.id);
    showToast(nowFlagged ? 'Flagged.' : 'Unflagged.', 'info', 1600);
  });

  // Notes / Memory Cue
  container.querySelector('#btn-toggle-note')?.addEventListener('click', () => {
    toggleSessionNotePanel(container);
  });

  container.querySelector('#btn-add-cue-inline')?.addEventListener('click', () => {
    if (!notePanelOpen) {
      toggleSessionNotePanel(container);
    } else {
      container.querySelector('#q-note-textarea')?.focus();
    }
  });

  container.querySelector('#btn-save-note')?.addEventListener('click', () => {
    const textarea = container.querySelector('#q-note-textarea');
    if (textarea) {
      store.saveNote(q.id, textarea.value);
      notePanelOpen = false;
      showToast('Cue saved.', 'success', 1600);
    }
  });

  container.querySelector('#btn-open-calc')?.addEventListener('click', () => openCalculatorModal());

  const togglePause = () => store.toggleTimerPause();
  container.querySelector('#btn-pause-timer')?.addEventListener('click', togglePause);
  container.querySelector('#btn-resume-overlay')?.addEventListener('click', togglePause);

  container.querySelector('#btn-prev-q')?.addEventListener('click', () => store.goToQuestion(idx - 1));
  container.querySelector('#btn-next-q')?.addEventListener('click', () => store.goToQuestion(idx + 1));

  container.querySelectorAll('[data-jump-index]').forEach((btn) => {
    btn.addEventListener('click', () => store.goToQuestion(Number(btn.dataset.jumpIndex)));
  });

  const handleFinish = () => {
    const unanswered = ses.items.length - liveScore.answered;
    if (unanswered > 0) {
      const proceed = window.confirm(
        `${unanswered} item${unanswered === 1 ? '' : 's'} unanswered. Finish now?`
      );
      if (!proceed) return;
    }
    store.finishSession('submitted');
  };
  container.querySelector('#btn-finish-session')?.addEventListener('click', handleFinish);
  container.querySelector('#btn-finish-bottom')?.addEventListener('click', handleFinish);

  container.querySelector('#btn-abandon-session')?.addEventListener('click', () => {
    if (window.confirm('Exit without saving a score report?')) {
      store.abandonSession();
    }
  });
}
