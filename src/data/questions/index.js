import mathQuestions from './math.json';
import aeroQuestions from './aero.json';
import structuresQuestions from './structures.json';
import constructionQuestions from './construction.json';
import powerplantQuestions from './powerplant.json';
import ethicsQuestions from './ethics.json';

/* Data — Bundled AE Reviewer starter question bank
   Active public AI-labeled foundation items across all 6 PRC AELE subjects.
   Instructor-uploaded (IN) or custom decks can be imported via Excel/CSV/JSON. */
export const DEFAULT_QUESTIONS = [
  ...mathQuestions,
  ...aeroQuestions,
  ...structuresQuestions,
  ...constructionQuestions,
  ...powerplantQuestions,
  ...ethicsQuestions,
];
