import { store } from './state.js';
import { icon } from './components/icons.js';
import { isElectronDesktop } from './storage.js';
import { openCalculatorModal } from './components/calculator.js';
import { showToast } from './components/toast.js';
import { renderHomeView } from './views/home.js';
import {
  renderSessionView,
  updateSessionTimerDOM,
  handleSessionAnswerSelect,
  handleSessionConfidenceRate,
  toggleSessionNotePanel,
  toggleSessionGridDrawer,
} from './views/session.js';
import { renderResultsView } from './views/results.js';
import { renderHistoryView } from './views/history.js';
import { renderSearchView } from './views/search.js';
import { renderBankManagerView } from './views/bankManager.js';
import { renderPreferencesView } from './views/preferences.js';
import { renderAboutView } from './views/about.js';

function hydrateStaticIcons() {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}

function setupWindowControls() {
  const isDesktop = isElectronDesktop();
  document.body.classList.toggle('is-electron', isDesktop);

  document.getElementById('btn-calc-shortcut')?.addEventListener('click', () => {
    openCalculatorModal();
  });

  if (!isDesktop) return;

  document.getElementById('win-min')?.addEventListener('click', () => {
    window.electronAPI.minimize();
  });

  document.getElementById('win-max')?.addEventListener('click', async () => {
    await window.electronAPI.toggleMaximize();
  });

  document.getElementById('win-close')?.addEventListener('click', () => {
    window.electronAPI.close();
  });
}

function updateSidebarShell() {
  const overall = store.getOverallStats();
  const accEl = document.getElementById('sidebar-accuracy');
  const fillEl = document.getElementById('sidebar-accuracy-fill');
  const attEl = document.getElementById('sidebar-attempts');
  const bankEl = document.getElementById('sidebar-bank-count');

  const retentionPct = overall.overallAccuracy;
  if (accEl) accEl.textContent = retentionPct !== null ? `${retentionPct}%` : '--%';
  if (fillEl) fillEl.style.width = `${retentionPct ?? 0}%`;
  if (attEl) attEl.textContent = `${overall.memory.due} due`;
  if (bankEl) bankEl.textContent = `${overall.totalBank} items`;

  const sessionNavBtn = document.getElementById('nav-session');
  if (sessionNavBtn) {
    sessionNavBtn.style.display = store.activeSession ? 'flex' : 'none';
  }

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    const view = btn.dataset.view;
    const isActive =
      store.currentView === view ||
      (store.currentView === 'results' && view === 'history');
    btn.classList.toggle('active', isActive);
  });

  const ctxEl = document.getElementById('titlebar-context');
  if (ctxEl) {
    if (store.currentView === 'session' && store.activeSession) {
      ctxEl.textContent =
        store.activeSession.mode === 'exam'
          ? `Exam · ${store.activeSession.title}`
          : store.activeSession.title;
    } else if (store.currentView === 'results' && store.lastResult) {
      ctxEl.textContent = `Results · ${store.lastResult.title} (${store.lastResult.percentage}%)`;
    } else if (store.currentView === 'bank') {
      ctxEl.textContent = 'Question Bank';
    } else if (store.currentView === 'history') {
      ctxEl.textContent = 'Progress';
    } else if (store.currentView === 'search') {
      ctxEl.textContent = 'Search';
    } else if (store.currentView === 'preferences') {
      ctxEl.textContent = 'Settings';
    } else if (store.currentView === 'about') {
      ctxEl.textContent = 'About';
    } else {
      ctxEl.textContent = 'Subjects';
    }
  }
}

function renderCurrentView() {
  const main = document.getElementById('main-content');
  if (!main) return;

  updateSidebarShell();

  switch (store.currentView) {
    case 'session':
      renderSessionView(main);
      break;
    case 'results':
      renderResultsView(main);
      break;
    case 'history':
      renderHistoryView(main);
      break;
    case 'search':
      renderSearchView(main);
      break;
    case 'bank':
      renderBankManagerView(main);
      break;
    case 'preferences':
      renderPreferencesView(main);
      break;
    case 'about':
      renderAboutView(main);
      break;
    case 'home':
    default:
      renderHomeView(main);
      break;
  }
}

function setupKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    const modalOpen = document.getElementById('modal-root')?.classList.contains('open');

    if (e.altKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      if (!modalOpen) openCalculatorModal();
      return;
    }

    if (isTyping || modalOpen) return;

    if (store.currentView === 'session' && store.activeSession && !store.activeSession.timerSnapshot.paused) {
      const ses = store.activeSession;
      const idx = ses.currentIndex;
      const ans = ses.answers[idx];
      const isAnswered = Boolean(ans && typeof ans.selectedIndex === 'number');
      const choicesHidden = ses.mode === 'study' && ses.recallFirst && !ses.revealedChoices[idx] && !isAnswered;
      const key = e.key.toLowerCase();

      if (e.code === 'Space' && choicesHidden) {
        e.preventDefault();
        store.revealCurrentChoices();
        return;
      }

      if (['a', 'b', 'c', 'd'].includes(key) && !choicesHidden) {
        const choiceIdx = key.charCodeAt(0) - 97;
        handleSessionAnswerSelect(choiceIdx);
      } else if (ses.mode === 'study' && isAnswered && ['1', '2', '3', '4'].includes(key)) {
        const map = { '1': 'again', '2': 'hard', '3': 'good', '4': 'easy' };
        e.preventDefault();
        handleSessionConfidenceRate(map[key]);
      } else if (key === 'h') {
        const res = store.useHintOnCurrent();
        if (res.ok) showToast(`Removed ${res.letter}.`, 'gold', 1800);
        else if (res.reason) showToast(res.reason, 'warning', 1800);
      } else if (key === 'r') {
        const res = store.retryCurrentQuestion();
        if (res.ok) showToast('Cleared. Try again.', 'info', 1800);
      } else if (key === 'f') {
        const q = ses.items[idx];
        if (q) {
          const flagged = store.toggleFlag(q.id);
          showToast(flagged ? 'Flagged.' : 'Unflagged.', 'info', 1600);
        }
      } else if (key === 'n') {
        const main = document.getElementById('main-content');
        if (main) toggleSessionNotePanel(main);
      } else if (key === 'g') {
        const main = document.getElementById('main-content');
        if (main) toggleSessionGridDrawer(main);
      } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && isAnswered)) {
        if (idx < ses.items.length - 1) {
          e.preventDefault();
          store.goToQuestion(idx + 1);
        } else if (e.key === 'Enter' && isAnswered) {
          e.preventDefault();
          store.finishSession('submitted');
        }
      } else if (e.key === 'ArrowLeft') {
        store.goToQuestion(idx - 1);
      }
    }
  });
}

async function bootstrap() {
  hydrateStaticIcons();
  setupWindowControls();
  setupKeyboardShortcuts();

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setView(btn.dataset.view);
    });
  });

  store.subscribe(() => {
    renderCurrentView();
  });

  store.subscribeTimer((snapshot) => {
    if (store.currentView === 'session') {
      updateSessionTimerDOM(snapshot);
    }
  });

  await store.init();
}

bootstrap();
