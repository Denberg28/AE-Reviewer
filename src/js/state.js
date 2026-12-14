import { DEFAULT_QUESTIONS } from '../data/questions/index.js';
import { SUBJECTS, getSubjectById } from '../data/subjects.js';
import { loadPersistedData, savePersistedData } from './storage.js';
import { SessionTimer } from './timer.js';
import {
  shuffleArray,
  shuffleQuestionChoices,
  sha256Hex,
  generateSalt,
  timingSafeEqualHex,
} from './utils.js';

const DEFAULT_ADMIN_SALT = 'ae-reviewer-aap-2026';
const DEFAULT_ADMIN_HASH = '09f0989d210e3429ceef694f8c76d534edfbb0f0cc6bf142b13bfa653470912b';

export const DEFAULT_SYNC_HUB_URL =
  'https://raw.githubusercontent.com/Denberg28/AE-Reviewer/main/database/bank-sync.json';

export const DEFAULT_PREFERENCES = {
  prefsVersion: 2,
  passingScore: 75,
  instantFeedbackInStudy: true,
  showReferences: true,
  shuffleQuestions: true,
  shuffleChoices: true,
  recallFirstMode: false,
  autoAdvanceOnRate: true,
  dailyGoal: 20,
  allowHintInExam: true,
  allowRetryInStudy: true,
  requeueMissedInStudy: true,
  defaultTimerPreset: 'proportional', // 'official' | 'proportional'
  soundEffects: true,
  syncHubUrl: DEFAULT_SYNC_HUB_URL,
};

// Leitner Spaced Repetition intervals in hours per mastery box (1..4)
const BOX_INTERVAL_HOURS = {
  1: 0,       // Immediate / same-day reinforcement
  2: 24,      // 1 day
  3: 72,      // 3 days
  4: 168,     // 7 days (Mastered)
};

function todayDateKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createEmptyStore() {
  return {
    syncedBank: null, // { bankVersion, updatedAt, syncedAt, sha256, sourceUrl, questions }
    editedQuestionsById: {}, // Admin overrides for bundled/synced items keyed by question ID
    adminAuth: {
      salt: DEFAULT_ADMIN_SALT,
      hash: DEFAULT_ADMIN_HASH,
    },
    customQuestions: [],
    deletedDefaultIds: [],
    flaggedIds: [],
    notesById: {},
    // questionStats[qId] = { attempts, correct, lastCorrect, missed, box (0..4), streak, lapses, nextReviewAt (ms), lastSeenAt (ms) }
    questionStats: {},
    history: [],
    studyActivity: {}, // { 'YYYY-MM-DD': countReviewed }
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

function shiftIndexedMap(mapObj, insertAt) {
  if (!mapObj) return;
  const keys = Object.keys(mapObj)
    .map(Number)
    .filter((k) => Number.isInteger(k) && k >= insertAt)
    .sort((a, b) => b - a);

  for (const k of keys) {
    mapObj[k + 1] = mapObj[k];
    delete mapObj[k];
  }
}

export class AppStore {
  constructor() {
    this.data = createEmptyStore();
    this.currentView = 'home';
    this.selectedBankSubject = 'aero';
    this.isAdminUnlocked = false;
    this.activeSession = null;
    this.lastResult = null;
    this.timer = null;
    this.listeners = new Set();
    this.timerListeners = new Set();
  }

  async init() {
    const loaded = await loadPersistedData();
    if (loaded) {
      const loadedPrefs = loaded.preferences || {};
      const needsChoiceShuffleMigration = (loadedPrefs.prefsVersion || 1) < 2;
      const mergedPrefs = {
        ...DEFAULT_PREFERENCES,
        ...loadedPrefs,
        prefsVersion: DEFAULT_PREFERENCES.prefsVersion,
      };
      if (needsChoiceShuffleMigration) {
        // Upgrade legacy default (shuffleChoices: false) so answers are randomized out of the box
        mergedPrefs.shuffleChoices = true;
      }

      this.data = {
        ...createEmptyStore(),
        ...loaded,
        editedQuestionsById: loaded.editedQuestionsById || {},
        adminAuth: {
          salt: loaded.adminAuth?.salt || DEFAULT_ADMIN_SALT,
          hash: loaded.adminAuth?.hash || DEFAULT_ADMIN_HASH,
        },
        studyActivity: loaded.studyActivity || {},
        preferences: mergedPrefs,
      };

      if (needsChoiceShuffleMigration) {
        this.persist();
      }
    }
    this.notify();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  subscribeTimer(fn) {
    this.timerListeners.add(fn);
    return () => this.timerListeners.delete(fn);
  }

  notify() {
    this.listeners.forEach((fn) => fn(this));
  }

  notifyTimer(snapshot) {
    this.timerListeners.forEach((fn) => fn(snapshot));
  }

  persist() {
    savePersistedData(this.data);
  }

  setView(view) {
    this.currentView = view;
    this.notify();
  }

  openBankForSubject(subjectId) {
    if (subjectId && getSubjectById(subjectId)) {
      this.selectedBankSubject = subjectId;
    }
    this.currentView = 'bank';
    this.notify();
  }

  // --- ADMIN ACCOUNT AUTHENTICATION (SESSION-ONLY) ---

  async unlockAdmin(passcode) {
    const entered = String(passcode || '');
    if (!entered) {
      return { ok: false, error: 'Enter the admin passcode.' };
    }
    const auth = this.data.adminAuth || { salt: DEFAULT_ADMIN_SALT, hash: DEFAULT_ADMIN_HASH };
    const candidateHash = await sha256Hex(`${auth.salt}:${entered}`);
    if (!timingSafeEqualHex(candidateHash, auth.hash)) {
      return { ok: false, error: 'Invalid admin passcode.' };
    }
    this.isAdminUnlocked = true;
    this.notify();
    return { ok: true };
  }

  lockAdmin() {
    if (!this.isAdminUnlocked) return;
    this.isAdminUnlocked = false;
    this.notify();
  }

  async changeAdminPasscode(currentPasscode, newPasscode) {
    if (!this.isAdminUnlocked) {
      return { ok: false, error: 'Unlock Admin Mode first.' };
    }
    const verify = await this.unlockAdmin(currentPasscode);
    if (!verify.ok) {
      return { ok: false, error: 'Current admin passcode is incorrect.' };
    }
    const cleaned = String(newPasscode || '').trim();
    if (cleaned.length < 6) {
      return { ok: false, error: 'New passcode must be at least 6 characters.' };
    }
    const salt = generateSalt(16);
    const hash = await sha256Hex(`${salt}:${cleaned}`);
    this.data.adminAuth = { salt, hash };
    this.persist();
    this.notify();
    return { ok: true };
  }

  getBaseQuestions() {
    if (this.data.syncedBank && Array.isArray(this.data.syncedBank.questions) && this.data.syncedBank.questions.length > 0) {
      return this.data.syncedBank.questions;
    }
    return DEFAULT_QUESTIONS;
  }

  getAllQuestions() {
    const deleted = new Set(this.data.deletedDefaultIds || []);
    const edited = this.data.editedQuestionsById || {};
    const base = this.getBaseQuestions()
      .filter((q) => !deleted.has(q.id))
      .map((q) => (edited[q.id] ? { ...q, ...edited[q.id], id: q.id, isEdited: true } : q));
    return [...base, ...(this.data.customQuestions || [])];
  }

  getQuestionsBySubject(subjectId) {
    return this.getAllQuestions().filter((q) => q.subjectId === subjectId);
  }

  getTopicsBySubject(subjectId) {
    const set = new Set();
    for (const q of this.getQuestionsBySubject(subjectId)) {
      if (q.topic) set.add(q.topic);
    }
    return Array.from(set).sort();
  }

  getQuestionById(id) {
    return this.getAllQuestions().find((q) => q.id === id) || null;
  }

  getQuestionBox(questionId) {
    const st = this.data.questionStats[questionId];
    if (!st || !st.attempts) return 0;
    if (typeof st.box === 'number') return st.box;
    return st.lastCorrect ? 2 : 1;
  }

  isTroubleItem(questionId) {
    const st = this.data.questionStats[questionId];
    if (!st) return false;
    return (st.lapses || 0) >= 2 && this.getQuestionBox(questionId) < 4;
  }

  isDueForReview(questionId, now = Date.now()) {
    const st = this.data.questionStats[questionId];
    if (!st || !st.attempts) return false;
    const box = this.getQuestionBox(questionId);
    if (box <= 1 || st.missed) return true;
    return Boolean(st.nextReviewAt && st.nextReviewAt <= now);
  }

  isFlagged(questionId) {
    return this.data.flaggedIds.includes(questionId);
  }

  toggleFlag(questionId) {
    const idx = this.data.flaggedIds.indexOf(questionId);
    if (idx >= 0) this.data.flaggedIds.splice(idx, 1);
    else this.data.flaggedIds.push(questionId);
    this.persist();
    this.notify();
    return idx < 0;
  }

  getNote(questionId) {
    return this.data.notesById[questionId] || '';
  }

  saveNote(questionId, text) {
    const cleaned = (text || '').trim();
    if (cleaned) this.data.notesById[questionId] = cleaned;
    else delete this.data.notesById[questionId];
    this.persist();
    this.notify();
  }

  updatePreferences(partial) {
    this.data.preferences = { ...this.data.preferences, ...partial };
    this.persist();
    this.notify();
  }

  addCustomQuestion(question) {
    const id = question.id || `USR-${Date.now().toString(36).toUpperCase()}`;
    const entry = {
      id,
      subjectId: question.subjectId,
      topic: (question.topic || 'General').trim(),
      sourceOrigin: (question.sourceOrigin || 'Custom').trim(),
      reference: (question.reference || '').trim(),
      question: question.question.trim(),
      choices: question.choices.map((c) => c.trim()).filter(Boolean),
      correctIndex: Number(question.correctIndex),
      explanation: (question.explanation || '').trim(),
      isCustom: true,
    };
    this.data.customQuestions.push(entry);
    this.persist();
    this.notify();
    return entry;
  }

  /**
   * Admin-only edit for any question (bundled, synced, or custom).
   * Preserves ID, student stats, notes, and flags while persisting entry text and correct answer.
   */
  updateQuestion(questionId, updates) {
    if (!this.isAdminUnlocked) {
      return { ok: false, error: 'Admin login required to edit questions.' };
    }
    const existing = this.getQuestionById(questionId);
    if (!existing) {
      return { ok: false, error: 'Question not found.' };
    }

    const questionText = String(updates.question ?? existing.question).trim();
    if (!questionText) {
      return { ok: false, error: 'Question text cannot be empty.' };
    }

    const rawChoices = Array.isArray(updates.choices) ? updates.choices : existing.choices;
    const choices = rawChoices.map((c) => String(c ?? '').trim()).filter(Boolean);
    if (choices.length < 2) {
      return { ok: false, error: 'Provide at least 2 answer choices.' };
    }

    const correctIndex = Number(updates.correctIndex);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= choices.length) {
      return { ok: false, error: 'Select a valid correct answer.' };
    }

    const subjectId = updates.subjectId && getSubjectById(updates.subjectId)
      ? updates.subjectId
      : existing.subjectId;

    const normalized = {
      subjectId,
      topic: String(updates.topic ?? existing.topic ?? 'General').trim() || 'General',
      sourceOrigin: String(updates.sourceOrigin ?? existing.sourceOrigin ?? 'IN').trim() || 'IN',
      reference: String(updates.reference ?? existing.reference ?? '').trim(),
      question: questionText,
      choices,
      correctIndex,
      explanation: String(updates.explanation ?? existing.explanation ?? '').trim(),
    };

    const customIdx = this.data.customQuestions.findIndex((q) => q.id === questionId);
    if (customIdx >= 0) {
      this.data.customQuestions[customIdx] = {
        ...this.data.customQuestions[customIdx],
        ...normalized,
        id: questionId,
        isCustom: true,
      };
    } else {
      if (!this.data.editedQuestionsById) this.data.editedQuestionsById = {};
      this.data.editedQuestionsById[questionId] = normalized;
    }

    this.persist();
    this.notify();
    return { ok: true, question: this.getQuestionById(questionId) };
  }

  revertEditedQuestion(questionId) {
    if (!this.isAdminUnlocked) {
      return { ok: false, error: 'Admin login required.' };
    }
    if (this.data.editedQuestionsById && this.data.editedQuestionsById[questionId]) {
      delete this.data.editedQuestionsById[questionId];
      this.persist();
      this.notify();
      return { ok: true };
    }
    return { ok: false, error: 'No saved edit found for this item.' };
  }

  deleteQuestion(questionId) {
    const customIdx = this.data.customQuestions.findIndex((q) => q.id === questionId);
    if (customIdx >= 0) {
      this.data.customQuestions.splice(customIdx, 1);
    } else if (!this.data.deletedDefaultIds.includes(questionId)) {
      this.data.deletedDefaultIds.push(questionId);
    }
    if (this.data.editedQuestionsById && this.data.editedQuestionsById[questionId]) {
      delete this.data.editedQuestionsById[questionId];
    }
    this.persist();
    this.notify();
  }

  clearSubjectQuestions(subjectId) {
    this.data.customQuestions = this.data.customQuestions.filter((q) => q.subjectId !== subjectId);
    const deletedSet = new Set(this.data.deletedDefaultIds || []);
    for (const q of DEFAULT_QUESTIONS) {
      if (q.subjectId === subjectId) deletedSet.add(q.id);
    }
    this.data.deletedDefaultIds = Array.from(deletedSet);
    this.persist();
    this.notify();
  }

  importQuestions(importedList, { replaceSubjects = false } = {}) {
    const validSubjects = new Set(SUBJECTS.map((s) => s.id));
    const cleanedItems = importedList.filter(
      (item) =>
        item &&
        validSubjects.has(item.subjectId) &&
        item.question &&
        Array.isArray(item.choices) &&
        item.choices.length >= 2 &&
        typeof item.correctIndex === 'number'
    );

    if (cleanedItems.length === 0) return { added: 0, affectedSubjects: [] };

    const affectedSet = new Set(cleanedItems.map((i) => i.subjectId));

    if (replaceSubjects) {
      this.data.customQuestions = this.data.customQuestions.filter(
        (q) => !affectedSet.has(q.subjectId)
      );
      const deletedSet = new Set(this.data.deletedDefaultIds || []);
      for (const q of DEFAULT_QUESTIONS) {
        if (affectedSet.has(q.subjectId)) deletedSet.add(q.id);
      }
      this.data.deletedDefaultIds = Array.from(deletedSet);
    }

    const existingIds = new Set(this.getAllQuestions().map((q) => q.id));
    let added = 0;

    for (const item of cleanedItems) {
      const id =
        item.id && !existingIds.has(String(item.id))
          ? String(item.id)
          : `IMP-${Date.now().toString(36).toUpperCase()}-${added + 1}`;
      existingIds.add(id);

      this.data.customQuestions.push({
        id,
        subjectId: item.subjectId,
        topic: String(item.topic || 'General').trim(),
        sourceOrigin: String(item.sourceOrigin || 'IN').trim(),
        reference: String(item.reference || '').trim(),
        question: String(item.question).trim(),
        choices: item.choices.map((c) => String(c).trim()).filter(Boolean),
        correctIndex: Math.min(Math.max(0, Math.floor(item.correctIndex)), item.choices.length - 1),
        explanation: String(item.explanation || '').trim(),
        isCustom: true,
      });
      added += 1;
    }

    if (added > 0) {
      this.persist();
      this.notify();
    }
    return { added, affectedSubjects: Array.from(affectedSet) };
  }

  resetAllProgress() {
    this.data.questionStats = {};
    this.data.history = [];
    this.data.flaggedIds = [];
    this.data.studyActivity = {};
    this.lastResult = null;
    this.persist();
    this.notify();
  }

  restoreDefaultQuestions() {
    this.data.deletedDefaultIds = [];
    this.persist();
    this.notify();
  }

  // --- TEST BANK HUB SYNC & OFFLINE PROGRESS BACKUP ---

  getSyncStatus() {
    const sb = this.data.syncedBank;
    if (sb && Array.isArray(sb.questions) && sb.questions.length > 0) {
      return {
        isSynced: true,
        bankVersion: sb.bankVersion || 'Custom Sync',
        updatedAt: sb.updatedAt || null,
        syncedAt: sb.syncedAt || null,
        sha256: sb.sha256 || '',
        count: sb.questions.length,
        sourceUrl: sb.sourceUrl || this.data.preferences.syncHubUrl || DEFAULT_SYNC_HUB_URL,
      };
    }
    return {
      isSynced: false,
      bankVersion: 'Bundled',
      updatedAt: null,
      syncedAt: null,
      sha256: '',
      count: DEFAULT_QUESTIONS.length,
      sourceUrl: this.data.preferences.syncHubUrl || DEFAULT_SYNC_HUB_URL,
    };
  }

  syncFromHubPayload(payload, { sourceUrl = '' } = {}) {
    if (!payload || !Array.isArray(payload.questions)) {
      return { ok: false, error: 'Invalid sync payload: missing questions list.' };
    }
    const validSubjects = new Set(SUBJECTS.map((s) => s.id));
    const seenIds = new Set();
    const cleaned = [];

    for (const item of payload.questions) {
      if (!item || !validSubjects.has(item.subjectId) || !item.question) continue;
      const choices = Array.isArray(item.choices)
        ? item.choices.map((c) => String(c ?? '').trim()).filter(Boolean)
        : [];
      if (choices.length < 2) continue;
      const cIdx = Number(item.correctIndex);
      if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx >= choices.length) continue;

      const id = String(item.id || `HUB-${cleaned.length + 1}`).trim();
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      cleaned.push({
        id,
        subjectId: item.subjectId,
        topic: String(item.topic || 'General').trim() || 'General',
        sourceOrigin: String(item.sourceOrigin || 'IN').trim() || 'IN',
        reference: String(item.reference || '').trim(),
        question: String(item.question).trim(),
        choices,
        correctIndex: cIdx,
        explanation: String(item.explanation || '').trim(),
      });
    }

    if (cleaned.length === 0) {
      return { ok: false, error: 'No valid questions found in sync package.' };
    }

    const incomingSha = String(payload.sha256 || '');
    const incomingVer = String(payload.bankVersion || new Date().toISOString().slice(0, 10));
    const prev = this.data.syncedBank;
    const unchanged = Boolean(
      prev &&
      incomingSha &&
      prev.sha256 === incomingSha &&
      prev.bankVersion === incomingVer &&
      prev.questions?.length === cleaned.length
    );

    this.data.syncedBank = {
      bankVersion: incomingVer,
      updatedAt: payload.updatedAt || new Date().toISOString(),
      syncedAt: new Date().toISOString(),
      sha256: incomingSha,
      sourceUrl: sourceUrl || this.data.preferences.syncHubUrl || DEFAULT_SYNC_HUB_URL,
      questions: cleaned,
    };
    this.data.deletedDefaultIds = [];
    this.persist();
    this.notify();

    return { ok: true, bankVersion: incomingVer, count: cleaned.length, unchanged };
  }

  resetToBundledBank() {
    this.data.syncedBank = null;
    this.data.deletedDefaultIds = [];
    this.persist();
    this.notify();
  }

  exportProgressBackup() {
    return {
      schemaVersion: 1,
      type: 'ae-reviewer-progress-backup',
      exportedAt: new Date().toISOString(),
      data: {
        questionStats: this.data.questionStats || {},
        notesById: this.data.notesById || {},
        flaggedIds: this.data.flaggedIds || [],
        studyActivity: this.data.studyActivity || {},
        history: this.data.history || [],
        customQuestions: this.data.customQuestions || [],
        preferences: this.data.preferences || { ...DEFAULT_PREFERENCES },
      },
    };
  }

  importProgressBackup(rawBackup, { mode = 'merge' } = {}) {
    if (!rawBackup || typeof rawBackup !== 'object') {
      return { ok: false, error: 'Invalid backup file.' };
    }
    const incoming = rawBackup.data && typeof rawBackup.data === 'object' ? rawBackup.data : rawBackup;
    if (
      !incoming.questionStats &&
      !incoming.history &&
      !incoming.notesById &&
      !incoming.flaggedIds &&
      !incoming.studyActivity
    ) {
      return { ok: false, error: 'Backup file does not contain AE Reviewer progress data.' };
    }

    if (mode === 'replace') {
      this.data.questionStats = incoming.questionStats || {};
      this.data.notesById = incoming.notesById || {};
      this.data.flaggedIds = Array.isArray(incoming.flaggedIds) ? incoming.flaggedIds : [];
      this.data.studyActivity = incoming.studyActivity || {};
      this.data.history = Array.isArray(incoming.history) ? incoming.history.slice(0, 100) : [];
      if (Array.isArray(incoming.customQuestions)) {
        this.data.customQuestions = incoming.customQuestions;
      }
      this.persist();
      this.notify();
      return { ok: true, statsCount: Object.keys(this.data.questionStats).length, sessions: this.data.history.length };
    }

    // Smart merge: preserve latest timestamps, notes, flags, activity, custom questions, and deduplicated history
    const mergedStats = { ...(this.data.questionStats || {}) };
    for (const [qid, inc] of Object.entries(incoming.questionStats || {})) {
      if (!inc || typeof inc !== 'object') continue;
      const cur = mergedStats[qid];
      if (!cur) {
        mergedStats[qid] = { ...inc };
      } else {
        const curSeen = Number(cur.lastSeenAt || 0);
        const incSeen = Number(inc.lastSeenAt || 0);
        const newer = incSeen >= curSeen ? inc : cur;
        const older = incSeen >= curSeen ? cur : inc;
        mergedStats[qid] = {
          ...older,
          ...newer,
          attempts: Math.max(Number(cur.attempts || 0), Number(inc.attempts || 0)),
          correct: Math.max(Number(cur.correct || 0), Number(inc.correct || 0)),
          lapses: Math.max(Number(cur.lapses || 0), Number(inc.lapses || 0)),
          lastSeenAt: Math.max(curSeen, incSeen),
          nextReviewAt: Math.max(Number(cur.nextReviewAt || 0), Number(inc.nextReviewAt || 0)),
        };
      }
    }
    this.data.questionStats = mergedStats;

    const mergedNotes = { ...(this.data.notesById || {}) };
    for (const [qid, text] of Object.entries(incoming.notesById || {})) {
      const cleaned = String(text || '').trim();
      if (cleaned && !mergedNotes[qid]) {
        mergedNotes[qid] = cleaned;
      }
    }
    this.data.notesById = mergedNotes;

    const flagSet = new Set([...(this.data.flaggedIds || []), ...(Array.isArray(incoming.flaggedIds) ? incoming.flaggedIds : [])]);
    this.data.flaggedIds = Array.from(flagSet);

    const mergedActivity = { ...(this.data.studyActivity || {}) };
    for (const [day, count] of Object.entries(incoming.studyActivity || {})) {
      mergedActivity[day] = Math.max(Number(mergedActivity[day] || 0), Number(count || 0));
    }
    this.data.studyActivity = mergedActivity;

    const histMap = new Map();
    for (const h of [...(incoming.history || []), ...(this.data.history || [])]) {
      if (h && h.id) histMap.set(String(h.id), h);
    }
    this.data.history = Array.from(histMap.values())
      .sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))
      .slice(0, 100);

    const customMap = new Map();
    for (const cq of [...(incoming.customQuestions || []), ...(this.data.customQuestions || [])]) {
      if (cq && cq.id) customMap.set(String(cq.id), cq);
    }
    this.data.customQuestions = Array.from(customMap.values());

    this.persist();
    this.notify();
    return {
      ok: true,
      statsCount: Object.keys(this.data.questionStats).length,
      sessions: this.data.history.length,
    };
  }

  // --- MEMORY RETENTION & ANALYTICS ---

  getStudyStreak() {
    const activity = this.data.studyActivity || {};
    const today = todayDateKey();
    const todayCount = activity[today] || 0;

    let streak = 0;
    const cursor = new Date();
    if (todayCount === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (true) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
      if (activity[key] && activity[key] > 0) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return { streak, todayCount };
  }

  getMemoryBreakdown(questionList) {
    const now = Date.now();
    let unseen = 0;
    let weak = 0;
    let learning = 0;
    let mastered = 0;
    let due = 0;
    let trouble = 0;

    for (const q of questionList) {
      const box = this.getQuestionBox(q.id);
      if (box === 0) unseen += 1;
      else if (box === 1) weak += 1;
      else if (box === 2 || box === 3) learning += 1;
      else mastered += 1;

      if (this.isDueForReview(q.id, now)) due += 1;
      if (this.isTroubleItem(q.id)) trouble += 1;
    }

    return { total: questionList.length, unseen, weak, learning, mastered, due, trouble };
  }

  getTopicRetentionStats(subjectId) {
    const qs = this.getQuestionsBySubject(subjectId);
    const map = new Map();
    for (const q of qs) {
      const tp = q.topic || 'General';
      if (!map.has(tp)) map.set(tp, []);
      map.get(tp).push(q);
    }
    return Array.from(map.entries())
      .map(([topic, list]) => {
        const mem = this.getMemoryBreakdown(list);
        const attempted = list.length - mem.unseen;
        const retentionPct = mem.total > 0
          ? Math.round(((mem.mastered + mem.learning * 0.5) / mem.total) * 100)
          : 0;
        return { topic, subjectId, attempted, ...mem, retentionPct };
      })
      .sort((a, b) => b.trouble - a.trouble || b.weak - a.weak || b.due - a.due || a.retentionPct - b.retentionPct);
  }

  getNextBestRecommendation() {
    const overall = this.getOverallStats();
    const dailyGoal = this.data.preferences.dailyGoal || 20;
    let weakestTopic = null;

    for (const sub of SUBJECTS) {
      const topics = this.getTopicRetentionStats(sub.id);
      for (const tp of topics) {
        if (tp.weak > 0 || tp.trouble > 0 || tp.due > 0) {
          if (
            !weakestTopic ||
            tp.trouble > weakestTopic.trouble ||
            (tp.trouble === weakestTopic.trouble && tp.weak > weakestTopic.weak) ||
            (tp.trouble === weakestTopic.trouble && tp.weak === weakestTopic.weak && tp.due > weakestTopic.due) ||
            (tp.trouble === weakestTopic.trouble && tp.weak === weakestTopic.weak && tp.due === weakestTopic.due && tp.retentionPct < weakestTopic.retentionPct)
          ) {
            weakestTopic = {
              ...tp,
              subjectName: sub.name,
              shortName: sub.shortName,
            };
          }
        }
      }
    }

    return {
      dueCount: overall.memory.due,
      weakCount: overall.memory.weak,
      troubleCount: overall.memory.trouble,
      todayCount: overall.todayCount,
      dailyGoal,
      goalMet: overall.todayCount >= dailyGoal,
      weakestTopic,
    };
  }

  getSubjectPerformance(subjectId) {
    const subjectQs = this.getQuestionsBySubject(subjectId);
    const memory = this.getMemoryBreakdown(subjectQs);

    let attempted = 0;
    let correctLast = 0;
    let missedCount = 0;
    let flaggedCount = 0;

    for (const q of subjectQs) {
      if (this.isFlagged(q.id)) flaggedCount += 1;
      const st = this.data.questionStats[q.id];
      if (st && st.attempts > 0) {
        attempted += 1;
        if (st.lastCorrect) correctLast += 1;
        if (st.missed) missedCount += 1;
      }
    }

    const relevantHistory = this.data.history.filter(
      (h) => h.subjectIds && h.subjectIds.includes(subjectId)
    );
    const latestRun = relevantHistory[0] || null;
    let bestScore = null;
    for (const run of relevantHistory) {
      const subBreakdown = run.subjectBreakdown?.find((b) => b.subjectId === subjectId);
      const sc = subBreakdown ? subBreakdown.percentage : run.percentage;
      if (bestScore === null || sc > bestScore) bestScore = sc;
    }

    const latestScore = latestRun
      ? (latestRun.subjectBreakdown?.find((b) => b.subjectId === subjectId)?.percentage ?? latestRun.percentage)
      : null;

    const accuracy = attempted > 0 ? Math.round((correctLast / attempted) * 100) : null;

    return {
      totalAvailable: subjectQs.length,
      attempted,
      correctLast,
      missedCount,
      flaggedCount,
      accuracy,
      latestScore,
      bestScore,
      sessionsCount: relevantHistory.length,
      memory,
    };
  }

  getWeightedPracticeAverage() {
    let weightedSum = 0;
    let weightSum = 0;
    let attemptedSubjects = 0;
    const belowFloorSubjects = [];

    for (const sub of SUBJECTS) {
      const perf = this.getSubjectPerformance(sub.id);
      if (perf.accuracy !== null) {
        attemptedSubjects += 1;
        weightedSum += perf.accuracy * sub.weight;
        weightSum += sub.weight;
        if (perf.accuracy < 50) {
          belowFloorSubjects.push(sub.id);
        }
      }
    }

    const weightedAvg = weightSum > 0 ? Math.round((weightedSum / weightSum) * 10) / 10 : null;
    return {
      weightedAvg,
      attemptedSubjects,
      coveredWeight: weightSum,
      belowFloorSubjects,
    };
  }

  getOverallStats() {
    const allQs = this.getAllQuestions();
    const memory = this.getMemoryBreakdown(allQs);
    const { streak, todayCount } = this.getStudyStreak();

    let totalAttempted = 0;
    let totalCorrectLast = 0;
    let totalMissed = 0;

    for (const q of allQs) {
      const st = this.data.questionStats[q.id];
      if (st && st.attempts > 0) {
        totalAttempted += 1;
        if (st.lastCorrect) totalCorrectLast += 1;
        if (st.missed) totalMissed += 1;
      }
    }

    const overallAccuracy = totalAttempted > 0
      ? Math.round((totalCorrectLast / totalAttempted) * 100)
      : null;

    const passedExams = this.data.history.filter((h) => h.passed).length;
    const populatedSubjects = SUBJECTS.filter((s) => this.getQuestionsBySubject(s.id).length > 0).length;
    const weightedBenchmark = this.getWeightedPracticeAverage();

    return {
      totalBank: allQs.length,
      populatedSubjects,
      totalAttempted,
      totalMissed,
      totalFlagged: this.data.flaggedIds.length,
      overallAccuracy,
      totalSessions: this.data.history.length,
      passedExams,
      memory,
      streak,
      todayCount,
      weightedBenchmark,
    };
  }

  // --- PRIORITIZED REVIEW SESSION BUILDERS ---

  startSmartReviewSession({ subjectId = null, targetCount = 20, title = null } = {}) {
    const pool = subjectId ? this.getQuestionsBySubject(subjectId) : this.getAllQuestions();
    if (pool.length === 0) {
      return { ok: false, error: 'No questions loaded. Import a dataset in Question Bank first.' };
    }

    const now = Date.now();
    const trouble = shuffleArray(pool.filter((q) => this.isTroubleItem(q.id)));
    const troubleIds = new Set(trouble.map((q) => q.id));
    const dueWeak = shuffleArray(
      pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) === 1)
    );
    const dueScheduled = shuffleArray(
      pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) >= 2 && this.isDueForReview(q.id, now))
    );
    const unseen = shuffleArray(pool.filter((q) => this.getQuestionBox(q.id) === 0));
    const other = shuffleArray(
      pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) >= 2 && !this.isDueForReview(q.id, now))
    );

    const prioritized = [...trouble, ...dueWeak, ...dueScheduled, ...unseen, ...other].slice(0, targetCount);
    const sub = subjectId ? getSubjectById(subjectId) : null;

    return this.startSession({
      mode: 'study',
      subjectIds: subjectId ? [subjectId] : [...new Set(prioritized.map((q) => q.subjectId))],
      questionIds: prioritized.map((q) => q.id),
      timeMinutes: 0,
      title: title || (sub ? sub.name : 'Mixed Review'),
      isSmartReview: true,
    });
  }

  startWeakTopicSession(subjectId, topic, targetCount = 20) {
    const pool = this.getQuestionsBySubject(subjectId).filter((q) => (q.topic || 'General') === topic);
    if (pool.length === 0) {
      return { ok: false, error: 'No questions found for this topic.' };
    }

    const now = Date.now();
    const trouble = shuffleArray(pool.filter((q) => this.isTroubleItem(q.id)));
    const troubleIds = new Set(trouble.map((q) => q.id));
    const weak = shuffleArray(pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) === 1));
    const due = shuffleArray(
      pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) >= 2 && this.isDueForReview(q.id, now))
    );
    const unseen = shuffleArray(pool.filter((q) => this.getQuestionBox(q.id) === 0));
    const other = shuffleArray(
      pool.filter((q) => !troubleIds.has(q.id) && this.getQuestionBox(q.id) >= 2 && !this.isDueForReview(q.id, now))
    );

    const ordered = [...trouble, ...weak, ...due, ...unseen, ...other].slice(0, targetCount);
    return this.startSession({
      mode: 'study',
      subjectIds: [subjectId],
      questionIds: ordered.map((q) => q.id),
      timeMinutes: 0,
      title: topic,
      isSmartReview: true,
    });
  }

  // --- SESSION LIFECYCLE ---

  startSession({
    mode = 'study',
    subjectIds = [],
    filter = 'all', // 'all' | 'due' | 'missed' | 'trouble' | 'flagged' | 'unseen'
    topicFilter = 'all',
    questionLimit = null,
    timeMinutes = null,
    questionIds = null,
    title = null,
    isSmartReview = false,
  }) {
    this.stopActiveTimer();

    let pool = [];
    if (Array.isArray(questionIds) && questionIds.length > 0) {
      const byId = new Map(this.getAllQuestions().map((q) => [q.id, q]));
      pool = questionIds.map((id) => byId.get(id)).filter(Boolean);
    } else {
      const subSet = new Set(subjectIds);
      pool = this.getAllQuestions().filter((q) => subSet.has(q.subjectId));
      if (topicFilter && topicFilter !== 'all') {
        pool = pool.filter((q) => q.topic === topicFilter);
      }
      if (filter === 'due') {
        pool = pool.filter((q) => this.isDueForReview(q.id));
      } else if (filter === 'missed') {
        pool = pool.filter((q) => this.data.questionStats[q.id]?.missed);
      } else if (filter === 'trouble') {
        pool = pool.filter((q) => this.isTroubleItem(q.id));
      } else if (filter === 'flagged') {
        pool = pool.filter((q) => this.isFlagged(q.id));
      } else if (filter === 'unseen') {
        pool = pool.filter((q) => !this.data.questionStats[q.id]?.attempts);
      }
    }

    if (pool.length === 0) {
      return { ok: false, error: 'No questions matched this selection.' };
    }

    if (!isSmartReview && (this.data.preferences.shuffleQuestions || (mode === 'exam' && questionLimit && pool.length > questionLimit))) {
      pool = shuffleArray(pool);
    }

    if (questionLimit && Number(questionLimit) > 0 && pool.length > Number(questionLimit)) {
      pool = pool.slice(0, Number(questionLimit));
    }

    const shouldShuffleChoices = Boolean(this.data.preferences.shuffleChoices);
    const items = pool.map((q) => {
      const prepared = shouldShuffleChoices
        ? shuffleQuestionChoices(q)
        : { ...q, choices: [...q.choices] };
      return {
        ...prepared,
        isRequeued: false,
      };
    });

    const resolvedSubjectIds = [...new Set(items.map((q) => q.subjectId))];

    let computedMinutes = timeMinutes;
    if (computedMinutes === null || computedMinutes === undefined) {
      computedMinutes = resolvedSubjectIds.reduce((sum, sid) => {
        const sub = getSubjectById(sid);
        return sum + (sub ? sub.officialTimeMinutes : 60);
      }, 0);
    }

    const totalSeconds = Math.max(0, Math.round(computedMinutes * 60));

    let sessionTitle = title;
    if (!sessionTitle) {
      if (resolvedSubjectIds.length === 1) {
        const baseName = getSubjectById(resolvedSubjectIds[0])?.name || 'Study';
        sessionTitle = topicFilter && topicFilter !== 'all' ? `${baseName} · ${topicFilter}` : baseName;
      } else if (resolvedSubjectIds.length === SUBJECTS.length) {
        sessionTitle = 'All Subjects';
      } else {
        sessionTitle = `${resolvedSubjectIds.length} Subjects`;
      }
    }

    this.activeSession = {
      id: `SES-${Date.now()}`,
      mode,
      isSmartReview,
      recallFirst: mode === 'study' && Boolean(this.data.preferences.recallFirstMode),
      title: sessionTitle,
      subjectIds: resolvedSubjectIds,
      filter,
      startedAt: new Date().toISOString(),
      timeLimitSeconds: totalSeconds,
      items,
      currentIndex: 0,
      answers: {},
      eliminatedChoices: {},
      confidenceRatings: {}, // { [idx]: 'again' | 'hard' | 'good' | 'easy' }
      revealedChoices: {},   // { [idx]: true } when recallFirst is active
      requeuedIds: new Set(),
      hintsUsed: 0,
      retriesUsed: 0,
      finished: false,
      timerSnapshot: {
        totalSeconds,
        remainingSeconds: totalSeconds,
        elapsedSeconds: 0,
        paused: false,
        urgency: 'normal',
      },
    };

    this.timer = new SessionTimer({
      totalSeconds,
      onTick: (snap) => {
        if (this.activeSession) {
          this.activeSession.timerSnapshot = snap;
          this.notifyTimer(snap);
        }
      },
      onExpire: () => {
        if (this.activeSession && !this.activeSession.finished) {
          this.finishSession('timeout');
        }
      },
    });
    this.timer.start();

    this.currentView = 'session';
    this.notify();
    return { ok: true };
  }

  _insertSessionItem(ses, insertAt, item) {
    const safePos = Math.max(0, Math.min(ses.items.length, insertAt));
    shiftIndexedMap(ses.answers, safePos);
    shiftIndexedMap(ses.eliminatedChoices, safePos);
    shiftIndexedMap(ses.confidenceRatings, safePos);
    shiftIndexedMap(ses.revealedChoices, safePos);
    ses.items.splice(safePos, 0, item);
  }

  stopActiveTimer() {
    if (this.timer) {
      this.timer.stop();
      this.timer = null;
    }
  }

  toggleTimerPause() {
    if (!this.timer || !this.activeSession) return false;
    const paused = this.timer.togglePause();
    this.activeSession.timerSnapshot = this.timer.getSnapshot();
    this.notify();
    return paused;
  }

  toggleSessionRecallFirst() {
    const ses = this.activeSession;
    if (!ses || ses.mode !== 'study') return false;
    ses.recallFirst = !ses.recallFirst;
    this.data.preferences.recallFirstMode = ses.recallFirst;
    this.persist();
    this.notify();
    return ses.recallFirst;
  }

  revealCurrentChoices() {
    const ses = this.activeSession;
    if (!ses || ses.finished) return false;
    ses.revealedChoices[ses.currentIndex] = true;
    this.notify();
    return true;
  }

  goToQuestion(index) {
    if (!this.activeSession) return;
    const max = this.activeSession.items.length - 1;
    this.activeSession.currentIndex = Math.max(0, Math.min(max, index));
    this.notify();
  }

  findNextUnansweredIndex(fromIndex = 0) {
    const ses = this.activeSession;
    if (!ses) return -1;
    const len = ses.items.length;
    for (let offset = 1; offset <= len; offset += 1) {
      const i = (fromIndex + offset) % len;
      const ans = ses.answers[i];
      if (!ans || ans.selectedIndex === null) return i;
    }
    return -1;
  }

  selectAnswer(choiceIndex) {
    const ses = this.activeSession;
    if (!ses || ses.finished) return null;
    const idx = ses.currentIndex;
    const q = ses.items[idx];
    if (choiceIndex < 0 || choiceIndex >= q.choices.length) return null;

    // Ensure choices are marked revealed if recallFirst was enabled
    ses.revealedChoices[idx] = true;

    const eliminated = ses.eliminatedChoices[idx] || [];
    if (eliminated.includes(choiceIndex)) return null;

    const prevAnswer = ses.answers[idx];
    if (ses.mode === 'study' && prevAnswer && prevAnswer.selectedIndex !== null) {
      return null;
    }

    const isCorrect = choiceIndex === q.correctIndex;
    const usedHint = eliminated.length > 0;
    const priorAttempts = prevAnswer ? prevAnswer.attempts : 0;
    const isImmediateRetry = Boolean(prevAnswer?.retried);
    const recovered = Boolean(q.isRequeued && isCorrect);

    ses.answers[idx] = {
      selectedIndex: choiceIndex,
      isCorrect,
      attempts: priorAttempts + 1,
      retried: isImmediateRetry,
      recovered,
    };

    let requeued = false;
    if (ses.mode === 'study') {
      this._recordQuestionStat(q.id, isCorrect, {
        usedHint,
        isImmediateRetry,
        isRequeued: Boolean(q.isRequeued),
      });
      this._incrementDailyActivity();

      // Active recall loop: if missed in Study Mode, re-queue 3 items later with freshly shuffled choices
      if (
        !isCorrect &&
        this.data.preferences.requeueMissedInStudy &&
        !q.isRequeued &&
        !ses.requeuedIds.has(q.id)
      ) {
        ses.requeuedIds.add(q.id);
        const insertAt = Math.min(ses.items.length, idx + 4);
        const requeuedItem = this.data.preferences.shuffleChoices
          ? shuffleQuestionChoices(q, { avoidCorrectIndex: q.correctIndex })
          : { ...q, choices: [...q.choices] };
        requeuedItem.isRequeued = true;
        this._insertSessionItem(ses, insertAt, requeuedItem);
        requeued = true;
      }

      this.persist();
    }

    this.notify();
    return { isCorrect, q, requeued, recovered };
  }

  /**
   * Self-rating in Study Mode to fine-tune Spaced Repetition review interval.
   */
  rateMemoryConfidence(rating) {
    const ses = this.activeSession;
    if (!ses || ses.mode !== 'study') return null;
    const idx = ses.currentIndex;
    const q = ses.items[idx];
    if (!q) return null;

    const now = Date.now();
    const st = this.data.questionStats[q.id] || {
      attempts: 1,
      correct: 0,
      lastCorrect: false,
      missed: false,
      box: 1,
      streak: 0,
      lapses: 0,
    };

    if (rating === 'again') {
      st.box = 1;
      st.missed = true;
      st.streak = 0;
      st.nextReviewAt = now;
      if (!ses.requeuedIds.has(`${q.id}-again-${idx}`)) {
        ses.requeuedIds.add(`${q.id}-again-${idx}`);
        const insertAt = Math.min(ses.items.length, idx + 3);
        const requeuedItem = this.data.preferences.shuffleChoices
          ? shuffleQuestionChoices(q, { avoidCorrectIndex: q.correctIndex })
          : { ...q, choices: [...q.choices] };
        requeuedItem.isRequeued = true;
        this._insertSessionItem(ses, insertAt, requeuedItem);
      }
    } else if (rating === 'hard') {
      st.box = 2;
      st.missed = false;
      st.nextReviewAt = now + 24 * 3600 * 1000;
    } else if (rating === 'good') {
      st.box = 3;
      st.missed = false;
      st.nextReviewAt = now + 72 * 3600 * 1000;
    } else if (rating === 'easy') {
      st.box = 4;
      st.missed = false;
      st.nextReviewAt = now + 168 * 3600 * 1000;
    }

    st.lastSeenAt = now;
    this.data.questionStats[q.id] = st;
    ses.confidenceRatings[idx] = rating;
    this.persist();
    this.notify();
    return { rating, box: st.box };
  }

  useHintOnCurrent() {
    const ses = this.activeSession;
    if (!ses || ses.finished) return { ok: false, reason: 'No active session.' };

    if (ses.mode === 'exam' && !this.data.preferences.allowHintInExam) {
      return { ok: false, reason: 'Hints are off in Exam mode.' };
    }

    const idx = ses.currentIndex;
    const q = ses.items[idx];
    const currentAns = ses.answers[idx];

    if (ses.mode === 'study' && currentAns && currentAns.selectedIndex !== null) {
      return { ok: false, reason: 'Already answered. Click Retry first.' };
    }

    // Reveal choices if Think-First mode was hiding them
    ses.revealedChoices[idx] = true;

    const eliminated = ses.eliminatedChoices[idx] || [];
    if (eliminated.length >= 1) {
      return { ok: false, reason: 'Hint already used on this item.' };
    }

    const wrongIndices = q.choices
      .map((_, i) => i)
      .filter((i) => i !== q.correctIndex && !eliminated.includes(i));

    if (wrongIndices.length === 0) {
      return { ok: false, reason: 'No wrong choices left to remove.' };
    }

    let candidates = wrongIndices;
    if (currentAns && currentAns.selectedIndex !== null && wrongIndices.length > 1) {
      candidates = wrongIndices.filter((i) => i !== currentAns.selectedIndex);
    }

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    ses.eliminatedChoices[idx] = [...eliminated, picked];
    ses.hintsUsed += 1;

    if (currentAns && currentAns.selectedIndex === picked) {
      ses.answers[idx].selectedIndex = null;
    }

    this.notify();
    return {
      ok: true,
      eliminatedIndex: picked,
      letter: String.fromCharCode(65 + picked),
    };
  }

  retryCurrentQuestion() {
    const ses = this.activeSession;
    if (!ses || ses.finished) return { ok: false };

    const idx = ses.currentIndex;
    const prev = ses.answers[idx];
    if (!prev || prev.selectedIndex === null) {
      return { ok: false, reason: 'Answer first before retrying.' };
    }

    // Re-shuffle choices on retry so the learner identifies the answer concept, not the letter
    const currentItem = ses.items[idx];
    if (this.data.preferences.shuffleChoices && currentItem) {
      const reshuffled = shuffleQuestionChoices(currentItem, {
        avoidCorrectIndex: currentItem.correctIndex,
      });
      ses.items[idx] = {
        ...currentItem,
        choices: reshuffled.choices,
        correctIndex: reshuffled.correctIndex,
      };
      delete ses.eliminatedChoices[idx];
    }

    ses.answers[idx] = {
      selectedIndex: null,
      isCorrect: false,
      attempts: prev.attempts,
      retried: true,
    };
    delete ses.confidenceRatings[idx];
    ses.retriesUsed += 1;
    this.notify();
    return { ok: true };
  }

  getLiveScore() {
    const ses = this.activeSession;
    if (!ses) return { answered: 0, correct: 0, incorrect: 0, total: 0, percentage: 0 };

    const total = ses.items.length;
    let answered = 0;
    let correct = 0;
    let incorrect = 0;

    for (let i = 0; i < total; i += 1) {
      const a = ses.answers[i];
      if (a && a.selectedIndex !== null) {
        answered += 1;
        if (a.isCorrect) correct += 1;
        else incorrect += 1;
      }
    }

    const percentage = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    return { answered, correct, incorrect, total, percentage };
  }

  finishSession(reason = 'submitted') {
    const ses = this.activeSession;
    if (!ses || ses.finished) return null;

    this.stopActiveTimer();
    ses.finished = true;

    const total = ses.items.length;
    let correct = 0;
    let answered = 0;
    let requeuedCount = 0;
    let recoveredCount = 0;

    const subjectMap = new Map();
    const topicMap = new Map();

    const details = ses.items.map((q, idx) => {
      const ans = ses.answers[idx];
      const selectedIndex = ans ? ans.selectedIndex : null;
      const isCorrect = selectedIndex !== null && selectedIndex === q.correctIndex;
      const hintUsed = Boolean((ses.eliminatedChoices[idx] || []).length);

      if (selectedIndex !== null) answered += 1;
      if (isCorrect) correct += 1;
      if (q.isRequeued) {
        requeuedCount += 1;
        if (isCorrect) recoveredCount += 1;
      }

      if (ses.mode === 'exam') {
        this._recordQuestionStat(q.id, isCorrect, { usedHint: hintUsed });
        if (selectedIndex !== null) this._incrementDailyActivity();
      }

      if (!subjectMap.has(q.subjectId)) {
        const sub = getSubjectById(q.subjectId);
        subjectMap.set(q.subjectId, {
          subjectId: q.subjectId,
          subjectName: sub ? sub.name : q.subjectId,
          shortName: sub ? sub.shortName : q.subjectId,
          correct: 0,
          total: 0,
        });
      }
      const entry = subjectMap.get(q.subjectId);
      entry.total += 1;
      if (isCorrect) entry.correct += 1;

      const topicName = q.topic || 'General';
      const topicKey = `${q.subjectId}::${topicName}`;
      if (!topicMap.has(topicKey)) {
        const sub = getSubjectById(q.subjectId);
        topicMap.set(topicKey, {
          subjectId: q.subjectId,
          subjectShortName: sub ? sub.shortName : q.subjectId,
          topic: topicName,
          correct: 0,
          total: 0,
        });
      }
      const tEntry = topicMap.get(topicKey);
      tEntry.total += 1;
      if (isCorrect) tEntry.correct += 1;

      return {
        questionId: q.id,
        subjectId: q.subjectId,
        topic: topicName,
        reference: q.reference,
        question: q.question,
        choices: q.choices,
        correctIndex: q.correctIndex,
        selectedIndex,
        isCorrect,
        explanation: q.explanation,
        hintUsed,
        retried: Boolean(ans?.retried),
        isRequeued: Boolean(q.isRequeued),
      };
    });

    const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    const passingScore = this.data.preferences.passingScore || 75;
    const passed = percentage >= passingScore;

    const subjectBreakdown = Array.from(subjectMap.values()).map((s) => ({
      ...s,
      percentage: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
    }));

    const topicBreakdown = Array.from(topicMap.values())
      .map((t) => ({
        ...t,
        percentage: t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0,
      }))
      .sort((a, b) => a.percentage - b.percentage || b.total - a.total);

    const result = {
      id: ses.id,
      completedAt: new Date().toISOString(),
      mode: ses.mode,
      title: ses.title,
      subjectIds: ses.subjectIds,
      filter: ses.filter,
      reason,
      total,
      answered,
      correct,
      incorrect: total - correct,
      requeuedCount,
      recoveredCount,
      percentage,
      passingScore,
      passed,
      timeLimitSeconds: ses.timeLimitSeconds,
      timeUsedSeconds: ses.timerSnapshot.elapsedSeconds,
      hintsUsed: ses.hintsUsed,
      retriesUsed: ses.retriesUsed,
      subjectBreakdown,
      topicBreakdown,
      details,
    };

    this.data.history.unshift(result);
    if (this.data.history.length > 100) {
      this.data.history = this.data.history.slice(0, 100);
    }

    this.lastResult = result;
    this.activeSession = null;
    this.persist();
    this.currentView = 'results';
    this.notify();
    return result;
  }

  abandonSession() {
    this.stopActiveTimer();
    this.activeSession = null;
    this.currentView = 'home';
    this.notify();
  }

  viewHistoryResult(resultId) {
    const found = this.data.history.find((h) => h.id === resultId);
    if (found) {
      this.lastResult = found;
      this.currentView = 'results';
      this.notify();
    }
  }

  _incrementDailyActivity() {
    const key = todayDateKey();
    if (!this.data.studyActivity) this.data.studyActivity = {};
    this.data.studyActivity[key] = (this.data.studyActivity[key] || 0) + 1;
  }

  _recordQuestionStat(questionId, isCorrect, { usedHint = false, isImmediateRetry = false, isRequeued = false } = {}) {
    const now = Date.now();
    const existing = this.data.questionStats[questionId] || {
      attempts: 0,
      correct: 0,
      lastCorrect: false,
      missed: false,
      box: 0,
      streak: 0,
      lapses: 0,
      nextReviewAt: now,
      lastSeenAt: now,
    };

    existing.attempts += 1;
    if (isCorrect) existing.correct += 1;
    existing.lastSeenAt = now;

    const prevBox = typeof existing.box === 'number' ? existing.box : 0;

    if (!isCorrect) {
      existing.lastCorrect = false;
      existing.missed = true;
      existing.streak = 0;
      existing.lapses = (existing.lapses || 0) + 1;
      existing.box = 1; // Weak — needs reinforcement
    } else if (isImmediateRetry) {
      // Same-card retry right after seeing the answer does not falsely promote mastery
      existing.lastCorrect = true;
      existing.box = Math.max(1, Math.min(prevBox || 1, 1));
      existing.missed = true;
    } else if (usedHint) {
      existing.lastCorrect = true;
      existing.missed = false;
      existing.streak = (existing.streak || 0) + 1;
      existing.box = Math.max(2, Math.min(prevBox || 2, 2)); // Cap at Learning if Hint assisted
    } else if (isRequeued) {
      // Successful delayed recall in the same session proves short-term recovery
      existing.lastCorrect = true;
      existing.missed = false;
      existing.streak = 1;
      existing.box = Math.max(2, prevBox);
    } else {
      existing.lastCorrect = true;
      existing.missed = false;
      existing.streak = (existing.streak || 0) + 1;
      existing.box = Math.min(4, Math.max(2, prevBox + 1));
    }

    const hours = BOX_INTERVAL_HOURS[existing.box] ?? 24;
    existing.nextReviewAt = now + hours * 3600 * 1000;
    this.data.questionStats[questionId] = existing;
  }
}

export const store = new AppStore();
