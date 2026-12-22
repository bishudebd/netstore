/**
 * NETDigital — Phase 4 Shared CBT Examination Engine Types, Validators,
 * Bulk Import Parser, Rule-Based Mock Test Generator, & Server-Side Scoring.
 * Pure TypeScript — safe for Node.js, Cloudflare Workers, and React bundles.
 */

export type ExamVerificationStatus =
  | 'draft'
  | 'pending_review'
  | 'verified'
  | 'published'
  | 'rejected';

export type QuestionType =
  | 'single_mcq'
  | 'multiple_mcq'
  | 'numerical'
  | 'passage'
  | 'image_mcq';

export type ExamDifficulty = 'easy' | 'medium' | 'hard';

export type TestType =
  | 'full_mock'
  | 'sectional'
  | 'daily_quiz'
  | 'current_affairs'
  | 'practice'
  | 'previous_year';

export type QuestionPaletteStatus =
  | 'not_visited'
  | 'unanswered'
  | 'answered'
  | 'marked_review'
  | 'answered_review';

export type ResultReleaseMode = 'instant' | 'scheduled' | 'manual';

export type TestSeriesAccessType =
  | 'free'
  | 'premium'
  | 'bundle'
  | 'all_exam_pass'
  | 'subscription'
  | 'free_trial';

export interface ExamCategoryRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  displayOrder: number;
  isActive: boolean;
  verificationStatus: ExamVerificationStatus;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamSubjectRecord {
  id: string;
  examCategoryId: string;
  slug: string;
  name: string;
  syllabusSummary: string;
  displayOrder: number;
  deletedAt?: string | null;
}

export interface ExamTopicRecord {
  id: string;
  subjectId: string;
  parentTopicId?: string | null;
  slug: string;
  name: string;
  syllabusNotes: string;
  displayOrder: number;
  deletedAt?: string | null;
}

export interface ExamPatternSection {
  id: string;
  name: string;
  subjectId?: string;
  subjectName: string;
  questionCount: number;
  marksPerQuestion: number;
  negativeMarks: number;
  durationMinutes?: number;
  cutoffMarks?: number;
}

export interface ExamPatternRecord {
  id: string;
  examCategoryId?: string;
  code: string;
  name: string;
  examBody: string;
  totalQuestions: number;
  maxMarks: number;
  durationMinutes: number;
  negativeMarkingRatio: number;
  qualifyingMarks?: number | null;
  sectionTimingEnabled: boolean;
  lockSectionNavigation: boolean;
  allowBackNavigation: boolean;
  sections: ExamPatternSection[];
  instructions: string;
  officialSourceReference: string;
  officialEffectiveDate?: string;
  isTemplate: boolean;
  verificationStatus: ExamVerificationStatus;
  reviewerNotes: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionOptionItem {
  id: string;
  index: number;
  text: string;
  imageUrl?: string;
  isCorrect: boolean;
}

export interface QuestionBankRecord {
  id: string;
  questionCode: string;
  examCategoryId: string;
  subjectId: string;
  subjectName: string;
  topicId?: string;
  topicName?: string;
  subtopicName?: string;
  questionType: QuestionType;
  passageText?: string;
  questionText: string;
  questionImageUrl?: string;
  options: QuestionOptionItem[];
  numericalAnswer?: number | null;
  numericalTolerance?: number;
  explanation: string;
  difficulty: ExamDifficulty;
  positiveMarks: number;
  negativeMarks: number;
  language: string;
  sourceReference: string;
  sourcePublicationDate?: string;
  examYear?: number | null;
  tags: string[];
  contentHash: string;
  verificationStatus: ExamVerificationStatus;
  reviewerNotes: string;
  answerVerified: boolean;
  explanationVerified: boolean;
  sourceVerified: boolean;
  factualReviewByHuman: boolean;
  verifiedByEmail?: string;
  verifiedAt?: string;
  timesServed: number;
  timesCorrect: number;
  timesIncorrect: number;
  version: number;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionRevisionRecord {
  id: string;
  questionId: string;
  version: number;
  changeReason: string;
  changedByEmail: string;
  triggeredRescore: boolean;
  snapshot: {
    questionText: string;
    options: QuestionOptionItem[];
    numericalAnswer?: number | null;
    explanation: string;
    verificationStatus: ExamVerificationStatus;
  };
  createdAt: string;
}

export interface TestSeriesRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  examCategoryId: string;
  productId?: string;
  accessType: TestSeriesAccessType;
  pricePaise: number;
  regularPricePaise: number;
  validityDays: number;
  isFeatured: boolean;
  verificationStatus: ExamVerificationStatus;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MockTestSectionConfig {
  id: string;
  name: string;
  subjectId?: string;
  durationMinutes?: number;
  cutoffMarks?: number;
  displayOrder: number;
}

export interface MockTestQuestionRef {
  questionId: string;
  sectionId?: string;
  displayOrder: number;
  positiveMarksOverride?: number;
  negativeMarksOverride?: number;
}

export interface ManagedMockTestRecord {
  id: string;
  slug: string;
  title: string;
  examCategoryId: string;
  examCategoryName: string;
  examPatternId?: string;
  testSeriesId?: string;
  testType: TestType;
  description: string;
  syllabusSummary: string;
  instructions: string;
  durationMinutes: number;
  marksPerQuestion: number;
  negativeMarks: number;
  qualifyingMarks?: number | null;
  difficulty: ExamDifficulty;
  language: string;
  isFree: boolean;
  pricePaise: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  allowBackNavigation: boolean;
  sectionTimingEnabled: boolean;
  resultReleaseMode: ResultReleaseMode;
  resultReleaseAt?: string | null;
  maxAttempts: number;
  sections: MockTestSectionConfig[];
  questionRefs: MockTestQuestionRef[];
  verificationStatus: ExamVerificationStatus;
  reviewerNotes: string;
  scheduledPublishAt?: string | null;
  publishedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Public-safe question delivered inside an ACTIVE exam attempt (zero answer keys!). */
export interface AttemptSafeQuestion {
  questionId: string;
  questionCode: string;
  sectionId: string;
  sectionName: string;
  subjectName: string;
  topicName?: string;
  questionType: QuestionType;
  passageText?: string;
  questionText: string;
  questionImageUrl?: string;
  options: Array<{ index: number; text: string; imageUrl?: string }>;
  positiveMarks: number;
  negativeMarks: number;
  difficulty: ExamDifficulty;
  language: string;
  /** Maps displayed option index -> original option index (server-side only; stripped before client!) */
  optionOrderMap?: number[];
}

export interface AttemptQuestionSnapshot extends AttemptSafeQuestion {
  correctOptionIndices: number[];
  numericalAnswer?: number | null;
  numericalTolerance?: number;
  explanation: string;
  sourceReference: string;
  questionVersion: number;
}

export interface ExamResponseRecord {
  questionId: string;
  selectedOptionIndices: number[];
  numericalResponse?: number | null;
  status: QuestionPaletteStatus;
  timeSpentSeconds: number;
  updatedAt: string;
}

export interface SubjectScoreBreakdown {
  subjectName: string;
  totalQuestions: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  marksObtained: number;
  maxMarks: number;
  accuracyPercent: number;
}

export interface TopicScoreBreakdown {
  topicName: string;
  subjectName: string;
  totalQuestions: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  accuracyPercent: number;
}

export interface ExamResultRecord {
  id: string;
  attemptId: string;
  mockTestId: string;
  mockTestTitle: string;
  userId: string;
  displayName: string;
  totalMarks: number;
  obtainedMarks: number;
  positiveMarksEarned: number;
  negativeMarksDeducted: number;
  correctCount: number;
  incorrectCount: number;
  unattemptedCount: number;
  accuracyPercent: number;
  completionTimeSeconds: number;
  subjectBreakdown: SubjectScoreBreakdown[];
  topicBreakdown: TopicScoreBreakdown[];
  isQualified?: boolean | null;
  rescoredAt?: string | null;
  rescoreReason?: string | null;
  computedAt: string;
}

export interface ExamAttemptRecord {
  id: string;
  mockTestId: string;
  userId: string;
  userEmail: string;
  displayName: string;
  status: 'active' | 'submitted' | 'auto_submitted' | 'abandoned';
  mode: 'exam' | 'practice';
  startedAt: string;
  expiresAt: string;
  submittedAt?: string | null;
  lastActivityAt: string;
  questionSnapshot: AttemptQuestionSnapshot[];
  markingSnapshot: {
    durationMinutes: number;
    marksPerQuestion: number;
    negativeMarks: number;
    qualifyingMarks?: number | null;
    resultReleaseMode: ResultReleaseMode;
    resultReleaseAt?: string | null;
    allowBackNavigation: boolean;
    sectionTimingEnabled: boolean;
  };
  responses: Record<string, ExamResponseRecord>;
  tabSwitchCount: number;
  result?: ExamResultRecord;
}

export interface ExamEntitlementRecord {
  id: string;
  orderId: string;
  userId: string;
  userEmail: string;
  targetType: 'mock_test' | 'test_series' | 'all_exam_pass';
  targetId: string;
  grantedAt: string;
  expiresAt?: string | null;
  revoked: boolean;
  revokeReason?: string;
}

export interface ScheduledPublicationRecord {
  id: string;
  mockTestId?: string;
  scheduleType: 'daily_quiz' | 'current_affairs' | 'weekly_mock' | 'scheduled_premium' | 'scheduled_free' | 'custom';
  title: string;
  scheduledForIst: string;
  scheduledForUtc: string;
  idempotencyKey: string;
  status: 'pending' | 'published' | 'skipped_no_questions' | 'failed';
  message: string;
  executedAt?: string | null;
  createdByEmail: string;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  percentile: number;
  displayName: string;
  anonymizedId: string;
  mockTestId: string;
  mockTestTitle: string;
  obtainedMarks: number;
  totalMarks: number;
  accuracyPercent: number;
  completionTimeSeconds: number;
  submittedAt: string;
}

export interface GeneratorConfig {
  examCategoryId: string;
  examPatternId?: string;
  titlePrefix: string;
  testType: TestType;
  numberOfTests: number;
  questionsPerTest: number;
  subjectDistribution: Record<string, number>;
  topicDistribution: Record<string, number>;
  difficultyDistribution: { easy: number; medium: number; hard: number };
  durationMinutes: number;
  positiveMarks: number;
  negativeMarks: number;
  isFree: boolean;
  pricePaise: number;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  scheduleCadence?: 'none' | 'daily' | 'weekly';
  scheduleStartIst?: string;
  initialStatus: 'draft' | 'pending_review';
}

export interface ImportRowValidation {
  rowIndex: number;
  raw: Record<string, unknown>;
  status: 'valid' | 'warning' | 'duplicate' | 'error';
  errors: string[];
  warnings: string[];
  normalized?: Omit<
    QuestionBankRecord,
    | 'id'
    | 'questionCode'
    | 'timesServed'
    | 'timesCorrect'
    | 'timesIncorrect'
    | 'version'
    | 'createdAt'
    | 'updatedAt'
    | 'deletedAt'
  >;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function slugifyExam(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

/** Deterministic FNV-1a-style hash (pure TS, works in Workers & Browser). */
export function computeQuestionContentHash(
  questionText: string,
  options: string[],
  numericalAnswer?: number | null
): string {
  const norm = [
    questionText.toLowerCase().replace(/\s+/g, ' ').trim(),
    ...options.map((o) => o.toLowerCase().replace(/\s+/g, ' ').trim()),
    numericalAnswer !== undefined && numericalAnswer !== null ? String(numericalAnswer) : '',
  ].join('|');

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < norm.length; i++) {
    const ch = norm.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) >>> 0) + (h2 >>> 2);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function sanitizeExamUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return undefined;
  }
  return undefined;
}

/** Parses Asia/Kolkata wall-clock string ("YYYY-MM-DDTHH:mm") into UTC ISO string. */
export function istInputToUtcIso(istLocal: string): string {
  const m = istLocal.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);
  if (!m) {
    const fallback = new Date(istLocal);
    return Number.isNaN(fallback.getTime()) ? new Date().toISOString() : fallback.toISOString();
  }
  const [, y, mo, d, h, mi] = m;
  const utcMs = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)) - 330 * 60_000;
  return new Date(utcMs).toISOString();
}

export function utcToIstDisplay(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt) + ' IST';
}

/** Strips answer keys, explanations, and internal option maps before returning to an active CBT client. */
export function stripAnswersForActiveAttempt(
  snapshot: AttemptQuestionSnapshot[]
): AttemptSafeQuestion[] {
  return snapshot.map((q) => ({
    questionId: q.questionId,
    questionCode: q.questionCode,
    sectionId: q.sectionId,
    sectionName: q.sectionName,
    subjectName: q.subjectName,
    topicName: q.topicName,
    questionType: q.questionType,
    passageText: q.passageText,
    questionText: q.questionText,
    questionImageUrl: q.questionImageUrl,
    options: q.options.map((o) => ({ index: o.index, text: o.text, imageUrl: o.imageUrl })),
    positiveMarks: q.positiveMarks,
    negativeMarks: q.negativeMarks,
    difficulty: q.difficulty,
    language: q.language,
  }));
}

/** Minimal RFC-4180-safe CSV parser supporting quoted commas, quotes, and multiline Unicode fields. */
export function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else if (ch === '\r') {
      row.push(field.trim());
      field = '';
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

function parseAnswerIndices(raw: unknown, maxOpts: number): number[] {
  const str = String(raw ?? '').trim().toUpperCase();
  if (!str) return [];
  const parts = str.split(/[,;|/\s]+/).filter(Boolean);
  const indices: number[] = [];
  for (const p of parts) {
    if (/^[A-J]$/.test(p)) {
      const idx = p.charCodeAt(0) - 65;
      if (idx >= 0 && idx < maxOpts) indices.push(idx);
    } else if (/^\d+$/.test(p)) {
      const num = Number(p);
      // Accept 0-based or 1-based carefully: if out of 0..maxOpts-1, treat as 1-based
      if (num >= 0 && num < maxOpts) indices.push(num);
      else if (num === maxOpts) indices.push(num - 1);
    }
  }
  return Array.from(new Set(indices)).sort((a, b) => a - b);
}

/**
 * Validates raw CSV/JSON rows before bulk import.
 * Always forces imported records to `draft` or `pending_review` — NEVER auto-published.
 */
export function validateBulkImportRows(
  rows: Array<Record<string, unknown>>,
  existingHashes: Set<string>,
  defaultCategoryId: string,
  defaultSubjectId: string,
  defaultSubjectName: string,
  targetStatus: 'draft' | 'pending_review' = 'pending_review'
): ImportRowValidation[] {
  const seenInBatch = new Set<string>();
  return rows.slice(0, 500).map((raw, idx) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const questionText = String(
      raw.question_text ?? raw.question ?? raw.prompt ?? raw.text ?? ''
    ).trim();
    const rawType = String(raw.question_type ?? raw.type ?? 'single_mcq').trim().toLowerCase();
    const questionType: QuestionType = (
      ['single_mcq', 'multiple_mcq', 'numerical', 'passage', 'image_mcq'].includes(rawType)
        ? rawType
        : 'single_mcq'
    ) as QuestionType;

    const optionTexts: string[] = Array.isArray(raw.options)
      ? raw.options.map((o) => (typeof o === 'string' ? o.trim() : String((o as { text?: string })?.text ?? '').trim())).filter(Boolean)
      : [
          raw.option_a ?? raw.a ?? raw.optiona,
          raw.option_b ?? raw.b ?? raw.optionb,
          raw.option_c ?? raw.c ?? raw.optionc,
          raw.option_d ?? raw.d ?? raw.optiond,
          raw.option_e ?? raw.e ?? raw.optione,
        ]
          .map((v) => String(v ?? '').trim())
          .filter(Boolean);

    const explanation = String(raw.explanation ?? raw.solution ?? '').trim();
    const subjectName = String(raw.subject ?? raw.subject_name ?? defaultSubjectName).trim() || defaultSubjectName;
    const rawDiff = String(raw.difficulty ?? 'medium').trim().toLowerCase();
    const difficulty: ExamDifficulty = (['easy', 'medium', 'hard'].includes(rawDiff) ? rawDiff : 'medium') as ExamDifficulty;
    const positiveMarks = Math.max(0.25, Number(raw.positive_marks ?? raw.marks ?? 1) || 1);
    const negativeMarks = Math.max(0, Number(raw.negative_marks ?? raw.negative ?? 0.25) || 0);
    const language = String(raw.language ?? 'English').trim() || 'English';
    const sourceReference = String(raw.source_reference ?? raw.source ?? '').trim();
    const examYearRaw = Number(raw.exam_year ?? raw.year ?? 0);
    const examYear = examYearRaw >= 1990 && examYearRaw <= 2100 ? examYearRaw : null;
    const tags = String(raw.tags ?? '')
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);
    const passageText = String(raw.passage_text ?? raw.passage ?? '').trim() || undefined;
    const questionImageUrl = sanitizeExamUrl(String(raw.question_image_url ?? raw.image_url ?? ''));

    if (questionText.length < 5) errors.push('Question text must be at least 5 characters.');

    let numericalAnswer: number | null = null;
    let numericalTolerance = 0;
    let options: QuestionOptionItem[] = [];

    if (questionType === 'numerical') {
      const nRaw = raw.numerical_answer ?? raw.correct_answer ?? raw.answer;
      const nVal = Number(nRaw);
      if (nRaw === undefined || nRaw === '' || !Number.isFinite(nVal)) {
        errors.push('Numerical question requires a valid numeric answer.');
      } else {
        numericalAnswer = nVal;
        numericalTolerance = Math.max(0, Number(raw.numerical_tolerance ?? raw.tolerance ?? 0) || 0);
      }
    } else {
      if (optionTexts.length < 2) {
        errors.push('At least 2 answer options are required.');
      }
      const rawAns = raw.correct_answer ?? raw.answer_index ?? raw.answer ?? raw.correct ?? '';
      const correctIndices = parseAnswerIndices(rawAns, optionTexts.length);
      if (correctIndices.length === 0) {
        errors.push('Invalid or missing correct answer (use A/B/C/D or 0/1/2/3).');
      } else if (questionType === 'single_mcq' && correctIndices.length > 1) {
        errors.push('Single-answer MCQ cannot have multiple correct answers.');
      }
      options = optionTexts.map((text, oIdx) => ({
        id: `opt-${idx}-${oIdx}`,
        index: oIdx,
        text,
        isCorrect: correctIndices.includes(oIdx),
      }));
    }

    if (!explanation) warnings.push('Missing explanation — add before human verification.');
    if (!sourceReference) warnings.push('Missing source reference — reviewer will need to verify source.');

    const contentHash = computeQuestionContentHash(questionText, optionTexts, numericalAnswer);
    const isDuplicate = existingHashes.has(contentHash) || seenInBatch.has(contentHash);
    seenInBatch.add(contentHash);

    if (errors.length > 0) {
      return { rowIndex: idx + 1, raw, status: 'error', errors, warnings };
    }
    if (isDuplicate) {
      return {
        rowIndex: idx + 1,
        raw,
        status: 'duplicate',
        errors: ['Duplicate question detected (matches existing question bank or earlier row in file).'],
        warnings,
      };
    }

    return {
      rowIndex: idx + 1,
      raw,
      status: warnings.length > 0 ? 'warning' : 'valid',
      errors,
      warnings,
      normalized: {
        examCategoryId: String(raw.exam_category_id ?? defaultCategoryId) || defaultCategoryId,
        subjectId: String(raw.subject_id ?? defaultSubjectId) || defaultSubjectId,
        subjectName,
        topicName: String(raw.topic ?? raw.topic_name ?? '').trim() || undefined,
        subtopicName: String(raw.subtopic ?? '').trim() || undefined,
        questionType,
        passageText,
        questionText,
        questionImageUrl,
        options,
        numericalAnswer,
        numericalTolerance,
        explanation,
        difficulty,
        positiveMarks,
        negativeMarks,
        language,
        sourceReference,
        sourcePublicationDate: String(raw.source_publication_date ?? '').trim() || undefined,
        examYear,
        tags,
        contentHash,
        verificationStatus: targetStatus,
        reviewerNotes: '',
        answerVerified: false,
        explanationVerified: false,
        sourceVerified: false,
        factualReviewByHuman: false,
      },
    };
  });
}

function deterministicShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = seed >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Rule-based automatic mock test generator using ONLY verified/published internal questions.
 * Reports exact shortage when bank lacks enough verified questions — never invents questions.
 */
export function runRuleBasedGenerator(
  config: GeneratorConfig,
  pool: QuestionBankRecord[],
  seed = Date.now()
): {
  ok: boolean;
  shortages: string[];
  generated: Array<{
    title: string;
    questionIds: string[];
    subjectCounts: Record<string, number>;
    difficultyCounts: Record<ExamDifficulty, number>;
  }>;
  availableVerifiedCount: number;
  repeatedAcrossSeriesCount: number;
} {
  const verifiedPool = pool.filter(
    (q) =>
      !q.deletedAt &&
      (q.verificationStatus === 'verified' || q.verificationStatus === 'published') &&
      (!config.examCategoryId || config.examCategoryId === 'all' || q.examCategoryId === config.examCategoryId)
  );

  const shortages: string[] = [];
  const targetPerTest = Math.max(1, Math.min(250, Math.floor(config.questionsPerTest)));
  const numTests = Math.max(1, Math.min(20, Math.floor(config.numberOfTests)));

  if (verifiedPool.length < targetPerTest) {
    shortages.push(
      `Insufficient verified questions: requested ${targetPerTest} per test, only ${verifiedPool.length} verified/published questions available in this category.`
    );
    return {
      ok: false,
      shortages,
      generated: [],
      availableVerifiedCount: verifiedPool.length,
      repeatedAcrossSeriesCount: 0,
    };
  }

  const usedGlobalCounts = new Map<string, number>();
  const generated: Array<{
    title: string;
    questionIds: string[];
    subjectCounts: Record<string, number>;
    difficultyCounts: Record<ExamDifficulty, number>;
  }> = [];

  for (let t = 0; t < numTests; t++) {
    const selected = new Set<string>();
    const chosen: QuestionBankRecord[] = [];
    const shuffled = deterministicShuffle(verifiedPool, seed + t * 7919);

    const pickFrom = (predicate: (q: QuestionBankRecord) => boolean, count: number, label: string) => {
      if (count <= 0) return;
      const candidates = shuffled
        .filter((q) => !selected.has(q.id) && predicate(q))
        .sort((a, b) => (usedGlobalCounts.get(a.id) || 0) - (usedGlobalCounts.get(b.id) || 0));
      if (candidates.length < count) {
        shortages.push(`Test ${t + 1}: shortage in ${label} (wanted ${count}, found ${candidates.length} unused verified questions).`);
      }
      for (const c of candidates.slice(0, count)) {
        selected.add(c.id);
        chosen.push(c);
      }
    };

    // 1. Honor explicit subject distribution first
    const subjEntries = Object.entries(config.subjectDistribution || {}).filter(([, n]) => n > 0);
    for (const [subj, n] of subjEntries) {
      pickFrom((q) => q.subjectName.toLowerCase() === subj.toLowerCase() || q.subjectId === subj, n, `subject "${subj}"`);
    }

    // 2. Fill remaining slots respecting difficulty ratios
    const remaining = targetPerTest - chosen.length;
    if (remaining > 0) {
      const diffSum = Math.max(
        1,
        (config.difficultyDistribution?.easy || 0) +
          (config.difficultyDistribution?.medium || 0) +
          (config.difficultyDistribution?.hard || 0)
      );
      const wantEasy = Math.round((remaining * (config.difficultyDistribution?.easy || 0)) / diffSum);
      const wantHard = Math.round((remaining * (config.difficultyDistribution?.hard || 0)) / diffSum);
      const wantMed = Math.max(0, remaining - wantEasy - wantHard);
      pickFrom((q) => q.difficulty === 'easy', wantEasy, 'easy difficulty');
      pickFrom((q) => q.difficulty === 'medium', wantMed, 'medium difficulty');
      pickFrom((q) => q.difficulty === 'hard', wantHard, 'hard difficulty');
    }

    // 3. Top up if rounded quotas left gaps
    const stillNeed = targetPerTest - chosen.length;
    if (stillNeed > 0) {
      pickFrom(() => true, stillNeed, 'general verified pool');
    }

    if (chosen.length < targetPerTest) {
      return {
        ok: false,
        shortages,
        generated: [],
        availableVerifiedCount: verifiedPool.length,
        repeatedAcrossSeriesCount: 0,
      };
    }

    const finalOrder = config.randomizeQuestions ? deterministicShuffle(chosen, seed + t * 3571) : chosen;
    const subjectCounts: Record<string, number> = {};
    const difficultyCounts: Record<ExamDifficulty, number> = { easy: 0, medium: 0, hard: 0 };
    for (const q of finalOrder) {
      subjectCounts[q.subjectName] = (subjectCounts[q.subjectName] || 0) + 1;
      difficultyCounts[q.difficulty] += 1;
      usedGlobalCounts.set(q.id, (usedGlobalCounts.get(q.id) || 0) + 1);
    }

    generated.push({
      title: `${config.titlePrefix.trim() || 'Generated Mock Test'} #${t + 1}`,
      questionIds: finalOrder.map((q) => q.id),
      subjectCounts,
      difficultyCounts,
    });
  }

  let repeatedAcrossSeriesCount = 0;
  for (const cnt of usedGlobalCounts.values()) {
    if (cnt > 1) repeatedAcrossSeriesCount += cnt - 1;
  }

  return {
    ok: true,
    shortages,
    generated,
    availableVerifiedCount: verifiedPool.length,
    repeatedAcrossSeriesCount,
  };
}

/**
 * Authoritative server-side scoring engine. Computes marks, negative deductions,
 * accuracy, subject/topic breakdown, and qualifying status strictly from snapshot config.
 */
export function scoreExamAttempt(
  attempt: ExamAttemptRecord,
  overrideNowIso?: string
): ExamResultRecord {
  const endMs = overrideNowIso
    ? Date.parse(overrideNowIso)
    : attempt.submittedAt
    ? Date.parse(attempt.submittedAt)
    : Date.now();
  const startMs = Date.parse(attempt.startedAt);
  const maxAllowedSec = attempt.markingSnapshot.durationMinutes * 60;
  const completionTimeSeconds = Math.max(
    1,
    Math.min(maxAllowedSec, Math.round((endMs - startMs) / 1000))
  );

  let totalMarks = 0;
  let positiveMarksEarned = 0;
  let negativeMarksDeducted = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let unattemptedCount = 0;

  const subjectMap = new Map<string, SubjectScoreBreakdown>();
  const topicMap = new Map<string, TopicScoreBreakdown>();

  for (const q of attempt.questionSnapshot) {
    totalMarks += q.positiveMarks;
    const subj = subjectMap.get(q.subjectName) || {
      subjectName: q.subjectName,
      totalQuestions: 0,
      correct: 0,
      incorrect: 0,
      unattempted: 0,
      marksObtained: 0,
      maxMarks: 0,
      accuracyPercent: 0,
    };
    subj.totalQuestions += 1;
    subj.maxMarks += q.positiveMarks;

    const topicKey = `${q.subjectName}::${q.topicName || 'General'}`;
    const topic = topicMap.get(topicKey) || {
      topicName: q.topicName || 'General',
      subjectName: q.subjectName,
      totalQuestions: 0,
      correct: 0,
      incorrect: 0,
      unattempted: 0,
      accuracyPercent: 0,
    };
    topic.totalQuestions += 1;

    const resp = attempt.responses[q.questionId];
    let isAttempted = false;
    let isCorrect = false;

    if (q.questionType === 'numerical') {
      if (resp && resp.numericalResponse !== undefined && resp.numericalResponse !== null) {
        isAttempted = true;
        const target = Number(q.numericalAnswer ?? NaN);
        const tol = Number(q.numericalTolerance ?? 0);
        isCorrect = Number.isFinite(target) && Math.abs(resp.numericalResponse - target) <= tol;
      }
    } else if (resp && resp.selectedOptionIndices && resp.selectedOptionIndices.length > 0) {
      isAttempted = true;
      const picked = Array.from(new Set(resp.selectedOptionIndices)).sort((a, b) => a - b);
      const expected = Array.from(new Set(q.correctOptionIndices)).sort((a, b) => a - b);
      isCorrect =
        picked.length === expected.length && picked.every((v, idx) => v === expected[idx]);
    }

    if (!isAttempted) {
      unattemptedCount += 1;
      subj.unattempted += 1;
      topic.unattempted += 1;
    } else if (isCorrect) {
      correctCount += 1;
      positiveMarksEarned += q.positiveMarks;
      subj.correct += 1;
      subj.marksObtained += q.positiveMarks;
      topic.correct += 1;
    } else {
      incorrectCount += 1;
      negativeMarksDeducted += q.negativeMarks;
      subj.incorrect += 1;
      subj.marksObtained -= q.negativeMarks;
      topic.incorrect += 1;
    }

    subjectMap.set(q.subjectName, subj);
    topicMap.set(topicKey, topic);
  }

  const obtainedMarks = Number((positiveMarksEarned - negativeMarksDeducted).toFixed(2));
  const attempted = correctCount + incorrectCount;
  const accuracyPercent = attempted > 0 ? Number(((correctCount / attempted) * 100).toFixed(2)) : 0;

  const subjectBreakdown = Array.from(subjectMap.values()).map((s) => {
    const sa = s.correct + s.incorrect;
    return {
      ...s,
      marksObtained: Number(s.marksObtained.toFixed(2)),
      maxMarks: Number(s.maxMarks.toFixed(2)),
      accuracyPercent: sa > 0 ? Number(((s.correct / sa) * 100).toFixed(2)) : 0,
    };
  });

  const topicBreakdown = Array.from(topicMap.values()).map((t) => {
    const ta = t.correct + t.incorrect;
    return {
      ...t,
      accuracyPercent: ta > 0 ? Number(((t.correct / ta) * 100).toFixed(2)) : 0,
    };
  });

  const qMarks = attempt.markingSnapshot.qualifyingMarks;
  const isQualified = qMarks !== undefined && qMarks !== null ? obtainedMarks >= qMarks : null;

  return {
    id: `res-${attempt.id}`,
    attemptId: attempt.id,
    mockTestId: attempt.mockTestId,
    mockTestTitle: '',
    userId: attempt.userId,
    displayName: attempt.displayName || 'Aspirant',
    totalMarks: Number(totalMarks.toFixed(2)),
    obtainedMarks,
    positiveMarksEarned: Number(positiveMarksEarned.toFixed(2)),
    negativeMarksDeducted: Number(negativeMarksDeducted.toFixed(2)),
    correctCount,
    incorrectCount,
    unattemptedCount,
    accuracyPercent,
    completionTimeSeconds,
    subjectBreakdown,
    topicBreakdown,
    isQualified,
    computedAt: new Date(endMs).toISOString(),
  };
}

/**
 * Computes transparent leaderboard & percentiles strictly from REAL completed results.
 * Tie-breaking order: (1) higher obtainedMarks, (2) higher accuracyPercent,
 * (3) shorter completionTimeSeconds, (4) earlier computedAt.
 */
export function buildRealLeaderboard(results: ExamResultRecord[]): LeaderboardEntry[] {
  const sorted = [...results].sort((a, b) => {
    if (b.obtainedMarks !== a.obtainedMarks) return b.obtainedMarks - a.obtainedMarks;
    if (b.accuracyPercent !== a.accuracyPercent) return b.accuracyPercent - a.accuracyPercent;
    if (a.completionTimeSeconds !== b.completionTimeSeconds) {
      return a.completionTimeSeconds - b.completionTimeSeconds;
    }
    return Date.parse(a.computedAt) - Date.parse(b.computedAt);
  });

  const total = sorted.length;
  return sorted.map((r, idx) => {
    const rank = idx + 1;
    const percentile = total <= 1 ? 100 : Number((((total - rank) / (total - 1)) * 100).toFixed(2));
    const safeName = (r.displayName || 'Aspirant').trim().split(/\s+/)[0] || 'Aspirant';
    const anonSuffix = r.userId.slice(-4).toUpperCase().padStart(4, '0');
    return {
      rank,
      percentile,
      displayName: `${safeName} (${anonSuffix})`,
      anonymizedId: `ND-${anonSuffix}`,
      mockTestId: r.mockTestId,
      mockTestTitle: r.mockTestTitle,
      obtainedMarks: r.obtainedMarks,
      totalMarks: r.totalMarks,
      accuracyPercent: r.accuracyPercent,
      completionTimeSeconds: r.completionTimeSeconds,
      submittedAt: r.computedAt,
    };
  });
}
