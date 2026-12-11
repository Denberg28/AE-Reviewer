export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shuffleArray(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Shuffles a question's answer choices while preserving the correct choice mapping.
 * When `avoidCorrectIndex` is provided (e.g., on re-queued recall checks or retries),
 * attempts to move the correct answer to a different letter slot so the learner
 * recalls the concept rather than the letter position.
 */
export function shuffleQuestionChoices(question, { avoidCorrectIndex = null, rng = Math.random } = {}) {
  const choices = Array.isArray(question.choices) ? question.choices : [];
  if (choices.length < 2) {
    return {
      ...question,
      choices: [...choices],
      correctIndex: question.correctIndex ?? 0,
    };
  }

  const baseEntries = choices.map((text, idx) => ({
    text,
    isCorrect: idx === question.correctIndex,
  }));

  let shuffled = shuffleArray(baseEntries, rng);
  let newCorrectIndex = shuffled.findIndex((c) => c.isCorrect);

  if (
    avoidCorrectIndex !== null &&
    avoidCorrectIndex >= 0 &&
    avoidCorrectIndex < choices.length &&
    newCorrectIndex === avoidCorrectIndex
  ) {
    // Swap the correct entry with a random other position
    const otherIndices = shuffled
      .map((_, i) => i)
      .filter((i) => i !== avoidCorrectIndex);
    const swapIdx = otherIndices[Math.floor(rng() * otherIndices.length)];
    [shuffled[newCorrectIndex], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[newCorrectIndex]];
    newCorrectIndex = swapIdx;
  }

  return {
    ...question,
    choices: shuffled.map((c) => c.text),
    correctIndex: newCorrectIndex,
  };
}
