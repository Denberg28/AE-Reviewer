import { SUBJECTS, getSubjectById } from '../../data/subjects.js';
import { store } from '../state.js';
import { icon } from '../components/icons.js';
import { showToast } from '../components/toast.js';
import { escapeHtml } from '../utils.js';

let searchQuery = '';
let searchSubject = 'all';
let searchTag = 'all'; // 'all' | 'trouble' | 'missed' | 'flagged' | 'noted'
let searchPage = 1;
const PAGE_SIZE = 50;

export function renderSearchView(container) {
  const all = store.getAllQuestions();
  const qLower = searchQuery.trim().toLowerCase();

  const matches = all.filter((q) => {
    if (searchSubject !== 'all' && q.subjectId !== searchSubject) return false;
    if (searchTag === 'flagged' && !store.isFlagged(q.id)) return false;
    if (searchTag === 'missed' && !store.data.questionStats[q.id]?.missed) return false;
    if (searchTag === 'trouble' && !store.isTroubleItem(q.id)) return false;
    if (searchTag === 'noted' && !store.getNote(q.id)) return false;

    if (!qLower) return true;
    const hay = [
      q.id,
      q.topic,
      q.reference,
      q.question,
      ...q.choices,
      q.explanation,
      store.getNote(q.id),
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(qLower);
  });

  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  if (searchPage > totalPages) searchPage = totalPages;
  const start = (searchPage - 1) * PAGE_SIZE;
  const pageMatches = matches.slice(start, start + PAGE_SIZE);
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  container.innerHTML = `
    <div class="view-page search-page">
      <div class="page-header">
        <div>
          <h1 class="page-title">Search</h1>
          <p class="page-subtitle">Find questions, topics, references, or notes.</p>
        </div>
        <button class="btn btn-primary" id="btn-study-search-results" ${matches.length === 0 ? 'disabled' : ''}>
          ${icon('play')} Study Matches (${Math.min(matches.length, 50)}${matches.length > 50 ? ' of ' + matches.length : ''})
        </button>
      </div>

      <section class="panel-card search-bar-panel">
        <div class="search-controls">
          <div class="search-input-wrap">
            ${icon('search')}
            <input
              type="text"
              id="search-keyword-input"
              class="form-input search-input"
              placeholder="Search keyword, topic, or ID..."
              value="${escapeHtml(searchQuery)}"
            />
          </div>
          <select id="search-subject-select" class="form-select">
            <option value="all">All Subjects (${all.length})</option>
            ${SUBJECTS.map((s) => {
              const cnt = store.getQuestionsBySubject(s.id).length;
              return `<option value="${s.id}" ${searchSubject === s.id ? 'selected' : ''}>${escapeHtml(s.name)} (${cnt})</option>`;
            }).join('')}
          </select>
          <select id="search-tag-select" class="form-select">
            <option value="all" ${searchTag === 'all' ? 'selected' : ''}>All Items</option>
            <option value="trouble" ${searchTag === 'trouble' ? 'selected' : ''}>Trouble Items</option>
            <option value="missed" ${searchTag === 'missed' ? 'selected' : ''}>Missed</option>
            <option value="flagged" ${searchTag === 'flagged' ? 'selected' : ''}>Flagged</option>
            <option value="noted" ${searchTag === 'noted' ? 'selected' : ''}>With Cue / Note</option>
          </select>
        </div>
      </section>

      <div class="search-results-bar">
        <div class="search-results-count">
          Showing <strong>${matches.length === 0 ? 0 : start + 1}–${Math.min(start + PAGE_SIZE, matches.length)}</strong> of <strong>${matches.length}</strong> (${all.length} total)
        </div>
        ${totalPages > 1 ? `
          <div class="pager-controls">
            <button type="button" class="btn btn-ghost btn-xs" id="btn-search-prev" ${searchPage <= 1 ? 'disabled' : ''}>Prev</button>
            <span class="mono muted">${searchPage} / ${totalPages}</span>
            <button type="button" class="btn btn-ghost btn-xs" id="btn-search-next" ${searchPage >= totalPages ? 'disabled' : ''}>Next</button>
          </div>
        ` : ''}
      </div>

      <div class="search-results-list">
        ${pageMatches.length === 0 ? `
          <div class="panel-card empty-state">No matching questions.</div>
        ` : pageMatches.map((q) => {
          const sub = getSubjectById(q.subjectId);
          const note = store.getNote(q.id);
          const flagged = store.isFlagged(q.id);
          const trouble = store.isTroubleItem(q.id);
          return `
            <details class="search-item-card">
              <summary class="search-item-summary">
                <div class="search-item-meta">
                  <span class="q-id-badge">${escapeHtml(q.id)}</span>
                  <span class="q-topic-badge">${escapeHtml(sub ? sub.shortName : q.subjectId)}</span>
                  <span class="source-badge">${escapeHtml(q.sourceOrigin || (q.isCustom ? 'Custom' : 'AI'))}</span>
                  <span class="muted">${escapeHtml(q.topic)}</span>
                  ${trouble ? `<span class="memory-pill box-trouble">Trouble</span>` : ''}
                  ${flagged ? `<span class="q-hint-badge">Flagged</span>` : ''}
                </div>
                <div class="search-item-q">${escapeHtml(q.question)}</div>
              </summary>
              <div class="search-item-body">
                <div class="search-correct-ans">
                  <strong>Answer (${letters[q.correctIndex]}):</strong> ${escapeHtml(q.choices[q.correctIndex])}
                </div>
                ${q.explanation ? `<p class="search-exp">${escapeHtml(q.explanation)}</p>` : ''}
                ${q.reference ? `<div class="exp-ref">Ref: ${escapeHtml(q.reference)}</div>` : ''}
                ${note ? `<div class="search-note"><strong>Cue:</strong> ${escapeHtml(note)}</div>` : ''}
              </div>
            </details>
          `;
        }).join('')}
      </div>
    </div>
  `;

  const input = container.querySelector('#search-keyword-input');
  input?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    searchPage = 1;
    const pos = e.target.selectionStart;
    renderSearchView(container);
    const nextInput = container.querySelector('#search-keyword-input');
    if (nextInput) {
      nextInput.focus();
      nextInput.setSelectionRange(pos, pos);
    }
  });

  container.querySelector('#search-subject-select')?.addEventListener('change', (e) => {
    searchSubject = e.target.value;
    searchPage = 1;
    renderSearchView(container);
  });

  container.querySelector('#search-tag-select')?.addEventListener('change', (e) => {
    searchTag = e.target.value;
    searchPage = 1;
    renderSearchView(container);
  });

  container.querySelector('#btn-search-prev')?.addEventListener('click', () => {
    searchPage = Math.max(1, searchPage - 1);
    renderSearchView(container);
  });

  container.querySelector('#btn-search-next')?.addEventListener('click', () => {
    searchPage = Math.min(totalPages, searchPage + 1);
    renderSearchView(container);
  });

  container.querySelector('#btn-study-search-results')?.addEventListener('click', () => {
    const subset = matches.slice(0, 50);
    const res = store.startSession({
      mode: 'study',
      questionIds: subset.map((m) => m.id),
      timeMinutes: 0,
      title: searchQuery ? `Search · ${searchQuery}` : 'Filtered Study',
    });
    if (!res.ok) showToast(res.error, 'warning');
  });
}
