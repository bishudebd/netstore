/**
 * NETDigital — Phase 4 Examination Engine, Question Bank, CBT Session,
 * Bulk Import, Auto Generator, Verification Centre & Analytics APIs.
 */
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  buildRealLeaderboard,
  computeQuestionContentHash,
  istInputToUtcIso,
  parseCsvRows,
  runRuleBasedGenerator,
  sanitizeExamUrl,
  scoreExamAttempt,
  slugifyExam,
  stripAnswersForActiveAttempt,
  validateBulkImportRows,
  type AttemptQuestionSnapshot,
  type ExamAttemptRecord,
  type ExamCategoryRecord,
  type ExamDifficulty,
  type ExamPatternRecord,
  type ExamVerificationStatus,
  type GeneratorConfig,
  type ManagedMockTestRecord,
  type QuestionBankRecord,
  type QuestionPaletteStatus,
  type QuestionType,
  type ScheduledPublicationRecord,
  type TestSeriesRecord,
  type TestType,
} from '../shared/examEngine.ts';
import {
  grantExamEntitlementIdempotent,
  hasExamEntitlement,
  loadExamState,
  nextQuestionCode,
  runDueScheduledPublications,
  saveExamState,
  type ExamState,
} from './examStore.ts';

export interface Phase4RouteDeps {
  requireAdminPdfAccess: (req: Request, res: Response) => Promise<boolean>;
  checkRateLimit: (key: string, maxRequests: number, windowMs: number) => boolean;
  getClientIp: (req: Request) => string;
  maskEmail: (email: string) => string;
  appendSecurityLog?: (entry: {
    actorEmail: string;
    actorRole: string;
    eventType: string;
    success: boolean;
    details: string;
  }) => void;
}

function getActorEmail(req: Request): string {
  const hdr = req.headers['x-actor-email'];
  if (typeof hdr === 'string' && hdr.includes('@') && hdr.length < 160) {
    return hdr.trim().toLowerCase();
  }
  return 'bishudeb@netoday.in';
}

function getStudentIdentity(req: Request): {
  userId: string;
  userEmail: string;
  displayName: string;
} | null {
  const hdrUid = typeof req.headers['x-customer-uid'] === 'string' ? req.headers['x-customer-uid'].trim() : '';
  const hdrEmail = typeof req.headers['x-customer-email'] === 'string' ? req.headers['x-customer-email'].trim().toLowerCase() : '';
  const hdrName = typeof req.headers['x-customer-name'] === 'string' ? req.headers['x-customer-name'].trim() : '';
  const qUid = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
  const qEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  const b = (req.body || {}) as Record<string, unknown>;
  const bUid = typeof b.userId === 'string' ? b.userId.trim() : '';
  const bEmail = typeof b.userEmail === 'string' ? b.userEmail.trim().toLowerCase() : '';
  const bName = typeof b.displayName === 'string' ? b.displayName.trim() : '';

  const userId = (hdrUid || bUid || qUid).slice(0, 120);
  const userEmail = (hdrEmail || bEmail || qEmail).slice(0, 160);
  const displayName = (hdrName || bName || userEmail.split('@')[0] || 'Aspirant').slice(0, 80);

  if (!userId && !userEmail) return null;
  return { userId: userId || `email:${userEmail}`, userEmail, displayName };
}

function autoFinalizeExpiredAttempt(attempt: ExamAttemptRecord, state: ExamState): boolean {
  if (attempt.status !== 'active') return false;
  const expiresMs = Date.parse(attempt.expiresAt);
  if (Number.isNaN(expiresMs) || Date.now() < expiresMs) return false;

  const submittedAt = new Date(expiresMs).toISOString();
  attempt.status = 'auto_submitted';
  attempt.submittedAt = submittedAt;
  attempt.lastActivityAt = submittedAt;

  const test = state.tests.find((t) => t.id === attempt.mockTestId);
  const result = scoreExamAttempt(attempt, submittedAt);
  result.mockTestTitle = test?.title || 'Mock Test';
  attempt.result = result;
  state.results.unshift(result);
  updateQuestionStatsFromResult(attempt, state);
  return true;
}

function updateQuestionStatsFromResult(attempt: ExamAttemptRecord, state: ExamState): void {
  for (const qSnap of attempt.questionSnapshot) {
    const q = state.questions.find((qq) => qq.id === qSnap.questionId);
    if (!q) continue;
    q.timesServed += 1;
    const resp = attempt.responses[qSnap.questionId];
    if (!resp) continue;
    if (qSnap.questionType === 'numerical') {
      if (resp.numericalResponse !== undefined && resp.numericalResponse !== null) {
        const ok =
          Number.isFinite(Number(qSnap.numericalAnswer)) &&
          Math.abs(resp.numericalResponse - Number(qSnap.numericalAnswer)) <=
            Number(qSnap.numericalTolerance ?? 0);
        if (ok) q.timesCorrect += 1;
        else q.timesIncorrect += 1;
      }
    } else if (resp.selectedOptionIndices?.length) {
      const picked = Array.from(new Set(resp.selectedOptionIndices)).sort((a, b) => a - b);
      const expected = Array.from(new Set(qSnap.correctOptionIndices)).sort((a, b) => a - b);
      if (picked.length === expected.length && picked.every((v, i) => v === expected[i])) {
        q.timesCorrect += 1;
      } else {
        q.timesIncorrect += 1;
      }
    }
  }
}

function isResultReleaseAllowed(attempt: ExamAttemptRecord): boolean {
  if (attempt.status === 'active') return false;
  const mode = attempt.markingSnapshot.resultReleaseMode || 'instant';
  if (mode === 'instant') return true;
  if (mode === 'scheduled' && attempt.markingSnapshot.resultReleaseAt) {
    return Date.now() >= Date.parse(attempt.markingSnapshot.resultReleaseAt);
  }
  return false;
}

function sanitizePublicTestMeta(t: ManagedMockTestRecord, state: ExamState) {
  const verifiedQCount = t.questionRefs.filter((r) =>
    state.questions.some((q) => q.id === r.questionId && !q.deletedAt)
  ).length;
  return {
    id: t.id,
    slug: t.slug,
    title: t.title,
    examCategoryId: t.examCategoryId,
    examCategoryName: t.examCategoryName,
    examPatternId: t.examPatternId,
    testSeriesId: t.testSeriesId,
    testType: t.testType,
    description: t.description,
    syllabusSummary: t.syllabusSummary,
    instructions: t.instructions,
    durationMinutes: t.durationMinutes,
    marksPerQuestion: t.marksPerQuestion,
    negativeMarks: t.negativeMarks,
    qualifyingMarks: t.qualifyingMarks,
    difficulty: t.difficulty,
    language: t.language,
    isFree: t.isFree,
    pricePaise: t.pricePaise,
    questionCount: verifiedQCount,
    maxAttempts: t.maxAttempts,
    resultReleaseMode: t.resultReleaseMode,
    resultReleaseAt: t.resultReleaseAt,
    allowBackNavigation: t.allowBackNavigation,
    sectionTimingEnabled: t.sectionTimingEnabled,
    sections: t.sections,
    verificationStatus: t.verificationStatus,
    publishedAt: t.publishedAt,
    updatedAt: t.updatedAt,
  };
}

function shuffleWithSeed<T>(items: T[], seed: string): T[] {
  const out = [...items];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let i = out.length - 1; i > 0; i--) {
    h = (Math.imul(1664525, h) + 1013904223) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function registerPhase4Routes(app: Express, deps: Phase4RouteDeps): void {
  const audit = (eventType: string, target: string, details: string, actorEmail: string) => {
    deps.appendSecurityLog?.({
      actorEmail,
      actorRole: 'super_admin',
      eventType,
      success: true,
      details: `[${target}] ${details}`,
    });
  };

  // ===========================================================================
  // 1. PUBLIC EXAM CATALOG, DETAILS, DAILY QUIZZES & REAL LEADERBOARD
  // ===========================================================================
  app.get('/api/exams/catalog', (_req: Request, res: Response) => {
    const state = loadExamState();
    runDueScheduledPublications(state);
    const categories = state.categories
      .filter((c) => !c.deletedAt && c.isActive && c.verificationStatus === 'published')
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const tests = state.tests
      .filter((t) => !t.deletedAt && t.verificationStatus === 'published')
      .map((t) => sanitizePublicTestMeta(t, state));
    const series = state.series.filter(
      (s) => !s.deletedAt && s.verificationStatus === 'published'
    );
    return res.json({ ok: true, categories, tests, series });
  });

  app.get('/api/exams/daily-quizzes', (_req: Request, res: Response) => {
    const state = loadExamState();
    runDueScheduledPublications(state);
    const quizzes = state.tests
      .filter(
        (t) =>
          !t.deletedAt &&
          t.verificationStatus === 'published' &&
          (t.testType === 'daily_quiz' || t.testType === 'current_affairs' || t.isFree)
      )
      .slice(0, 12)
      .map((t) => sanitizePublicTestMeta(t, state));
    return res.json({ ok: true, quizzes });
  });

  app.get('/api/exams/tests/:slugOrId', (req: Request, res: Response) => {
    const state = loadExamState();
    const key = String(req.params.slugOrId || '').trim().toLowerCase();
    const test = state.tests.find(
      (t) => !t.deletedAt && (t.id.toLowerCase() === key || t.slug.toLowerCase() === key)
    );
    if (!test) return res.status(404).json({ ok: false, error: 'Examination not found.' });
    if (test.verificationStatus !== 'published' && !req.headers['x-requested-with']) {
      return res.status(404).json({ ok: false, error: 'Examination is not published yet.' });
    }
    return res.json({ ok: true, test: sanitizePublicTestMeta(test, state) });
  });

  app.get('/api/exams/leaderboard', (req: Request, res: Response) => {
    const state = loadExamState();
    const testId = typeof req.query.mockTestId === 'string' ? req.query.mockTestId.trim() : '';
    const windowDays = Number(req.query.days || 0);
    const cutoffMs = windowDays > 0 ? Date.now() - windowDays * 86_400_000 : 0;

    const eligible = state.results.filter((r) => {
      if (testId && r.mockTestId !== testId) return false;
      if (cutoffMs && Date.parse(r.computedAt) < cutoffMs) return false;
      return true;
    });

    const leaderboard = buildRealLeaderboard(eligible).slice(0, 50);
    return res.json({
      ok: true,
      leaderboard,
      totalEligibleAttempts: eligible.length,
      tieBreakingRules: [
        '1. Higher obtained marks',
        '2. Higher accuracy percentage',
        '3. Faster completion time',
        '4. Earlier submission timestamp',
      ],
    });
  });

  // ===========================================================================
  // 2. SERVER-AUTHORITATIVE CBT SESSION APIS (zero answer keys while active!)
  // ===========================================================================
  app.post('/api/exams/attempts/start', (req: Request, res: Response) => {
    if (!deps.checkRateLimit(`cbt-start:${deps.getClientIp(req)}`, 30, 60_000)) {
      return res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) {
      return res.status(401).json({ ok: false, error: 'Sign in required to start an examination.' });
    }

    const mockTestId = String(req.body?.mockTestId || '').trim();
    const mode = req.body?.mode === 'practice' ? 'practice' : 'exam';
    const state = loadExamState();
    const test = state.tests.find(
      (t) => !t.deletedAt && (t.id === mockTestId || t.slug === mockTestId)
    );
    if (!test || test.verificationStatus !== 'published') {
      return res.status(404).json({ ok: false, error: 'Published examination not found.' });
    }

    // Premium entitlement gate
    if (!hasExamEntitlement(state, identity.userId, identity.userEmail, test)) {
      return res.status(403).json({
        ok: false,
        error: 'Premium access required. Purchase this test series or mock test to unlock it.',
      });
    }

    // Enforce single active session per user+test by resuming if still inside time window
    const existingActive = state.attempts.find(
      (a) => a.userId === identity.userId && a.mockTestId === test.id && a.status === 'active'
    );
    if (existingActive) {
      const expired = autoFinalizeExpiredAttempt(existingActive, state);
      if (!expired) {
        saveExamState(state);
        const remainingSeconds = Math.max(
          0,
          Math.floor((Date.parse(existingActive.expiresAt) - Date.now()) / 1000)
        );
        return res.json({
          ok: true,
          resumed: true,
          attempt: {
            id: existingActive.id,
            mockTestId: existingActive.mockTestId,
            status: existingActive.status,
            mode: existingActive.mode,
            startedAt: existingActive.startedAt,
            expiresAt: existingActive.expiresAt,
            remainingSeconds,
            markingSnapshot: existingActive.markingSnapshot,
            questions: stripAnswersForActiveAttempt(existingActive.questionSnapshot),
            responses: existingActive.responses,
          },
          testMeta: sanitizePublicTestMeta(test, state),
        });
      }
      saveExamState(state);
    }

    // Enforce max attempts limit
    const pastCount = state.attempts.filter(
      (a) => a.userId === identity.userId && a.mockTestId === test.id && a.status !== 'active'
    ).length;
    if (pastCount >= (test.maxAttempts || 10)) {
      return res.status(403).json({
        ok: false,
        error: `Maximum attempt limit (${test.maxAttempts}) reached for this examination.`,
      });
    }

    // Build immutable snapshot of questions + marking rules
    const orderedRefs = [...test.questionRefs].sort((a, b) => a.displayOrder - b.displayOrder);
    let qList = orderedRefs
      .map((ref) => ({
        ref,
        q: state.questions.find((qq) => qq.id === ref.questionId && !qq.deletedAt),
      }))
      .filter((x): x is { ref: typeof orderedRefs[number]; q: QuestionBankRecord } => Boolean(x.q));

    if (qList.length === 0) {
      return res.status(400).json({ ok: false, error: 'This examination currently has no verified questions.' });
    }

    const attemptId = `att-${crypto.randomBytes(6).toString('hex')}`;
    if (test.randomizeQuestions) {
      qList = shuffleWithSeed(qList, attemptId);
    }

    const snapshot: AttemptQuestionSnapshot[] = qList.map(({ ref, q }) => {
      const sec = test.sections.find((s) => s.id === ref.sectionId);
      const rawOpts = q.options.map((o, idx) => ({ idx, text: o.text, imageUrl: o.imageUrl, isCorrect: o.isCorrect }));
      const arrangedOpts = test.randomizeOptions
        ? shuffleWithSeed(rawOpts, `${attemptId}-${q.id}`)
        : rawOpts;
      const correctOptionIndices = arrangedOpts
        .map((o, newIdx) => (o.isCorrect ? newIdx : -1))
        .filter((i) => i >= 0);

      return {
        questionId: q.id,
        questionCode: q.questionCode,
        sectionId: sec?.id || 'sec-general',
        sectionName: sec?.name || q.subjectName || 'General',
        subjectName: q.subjectName,
        topicName: q.topicName,
        questionType: q.questionType,
        passageText: q.passageText,
        questionText: q.questionText,
        questionImageUrl: q.questionImageUrl,
        options: arrangedOpts.map((o, newIdx) => ({
          index: newIdx,
          text: o.text,
          imageUrl: o.imageUrl,
        })),
        positiveMarks: ref.positiveMarksOverride ?? q.positiveMarks ?? test.marksPerQuestion,
        negativeMarks: ref.negativeMarksOverride ?? q.negativeMarks ?? test.negativeMarks,
        difficulty: q.difficulty,
        language: q.language,
        correctOptionIndices,
        numericalAnswer: q.numericalAnswer,
        numericalTolerance: q.numericalTolerance ?? 0,
        explanation: q.explanation,
        sourceReference: q.sourceReference,
        questionVersion: q.version,
      };
    });

    const nowMs = Date.now();
    const startedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + test.durationMinutes * 60_000).toISOString();

    const attempt: ExamAttemptRecord = {
      id: attemptId,
      mockTestId: test.id,
      userId: identity.userId,
      userEmail: identity.userEmail,
      displayName: identity.displayName,
      status: 'active',
      mode,
      startedAt,
      expiresAt,
      submittedAt: null,
      lastActivityAt: startedAt,
      questionSnapshot: snapshot,
      markingSnapshot: {
        durationMinutes: test.durationMinutes,
        marksPerQuestion: test.marksPerQuestion,
        negativeMarks: test.negativeMarks,
        qualifyingMarks: test.qualifyingMarks ?? null,
        resultReleaseMode: test.resultReleaseMode || 'instant',
        resultReleaseAt: test.resultReleaseAt ?? null,
        allowBackNavigation: test.allowBackNavigation !== false,
        sectionTimingEnabled: Boolean(test.sectionTimingEnabled),
      },
      responses: {},
      tabSwitchCount: 0,
    };

    state.attempts.unshift(attempt);
    saveExamState(state);

    return res.status(201).json({
      ok: true,
      resumed: false,
      attempt: {
        id: attempt.id,
        mockTestId: attempt.mockTestId,
        status: attempt.status,
        mode: attempt.mode,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        remainingSeconds: test.durationMinutes * 60,
        markingSnapshot: attempt.markingSnapshot,
        questions: stripAnswersForActiveAttempt(attempt.questionSnapshot),
        responses: attempt.responses,
      },
      testMeta: sanitizePublicTestMeta(test, state),
    });
  });

  app.get('/api/exams/attempts/:attemptId', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const state = loadExamState();
    const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
    if (!attempt) return res.status(404).json({ ok: false, error: 'Attempt not found.' });
    if (attempt.userId !== identity.userId && (!identity.userEmail || attempt.userEmail !== identity.userEmail)) {
      return res.status(403).json({ ok: false, error: 'You do not have access to this examination attempt.' });
    }

    if (autoFinalizeExpiredAttempt(attempt, state)) {
      saveExamState(state);
    }
    const test = state.tests.find((t) => t.id === attempt.mockTestId);
    const remainingSeconds =
      attempt.status === 'active'
        ? Math.max(0, Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000))
        : 0;

    return res.json({
      ok: true,
      attempt: {
        id: attempt.id,
        mockTestId: attempt.mockTestId,
        status: attempt.status,
        mode: attempt.mode,
        startedAt: attempt.startedAt,
        expiresAt: attempt.expiresAt,
        submittedAt: attempt.submittedAt,
        remainingSeconds,
        markingSnapshot: attempt.markingSnapshot,
        // Answers are NEVER exposed while active!
        questions: stripAnswersForActiveAttempt(attempt.questionSnapshot),
        responses: attempt.responses,
        resultAvailable: isResultReleaseAllowed(attempt),
      },
      testMeta: test ? sanitizePublicTestMeta(test, state) : null,
    });
  });

  const saveRespSchema = z.object({
    questionId: z.string().min(1).max(120),
    selectedOptionIndices: z.array(z.number().int().min(0).max(9)).max(10).optional(),
    numericalResponse: z.number().finite().nullable().optional(),
    status: z.enum(['not_visited', 'unanswered', 'answered', 'marked_review', 'answered_review']),
    timeSpentSeconds: z.number().int().min(0).max(86400).optional(),
    tabSwitchIncrement: z.boolean().optional(),
  });

  app.put('/api/exams/attempts/:attemptId/response', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const parsed = saveRespSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Invalid response payload.' });

    const state = loadExamState();
    const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
    if (!attempt) return res.status(404).json({ ok: false, error: 'Attempt not found.' });
    if (attempt.userId !== identity.userId && (!identity.userEmail || attempt.userEmail !== identity.userEmail)) {
      return res.status(403).json({ ok: false, error: 'Access denied.' });
    }

    if (autoFinalizeExpiredAttempt(attempt, state)) {
      saveExamState(state);
      return res.status(409).json({
        ok: false,
        autoSubmitted: true,
        error: 'Time expired. Your examination has been automatically submitted.',
      });
    }
    if (attempt.status !== 'active') {
      return res.status(409).json({
        ok: false,
        error: 'Examination already submitted. Answers cannot be modified.',
      });
    }

    if (!attempt.questionSnapshot.some((q) => q.questionId === parsed.data.questionId)) {
      return res.status(400).json({ ok: false, error: 'Question does not belong to this attempt.' });
    }

    const now = new Date().toISOString();
    attempt.responses[parsed.data.questionId] = {
      questionId: parsed.data.questionId,
      selectedOptionIndices: parsed.data.selectedOptionIndices || [],
      numericalResponse: parsed.data.numericalResponse ?? null,
      status: parsed.data.status,
      timeSpentSeconds: parsed.data.timeSpentSeconds ?? 0,
      updatedAt: now,
    };
    if (parsed.data.tabSwitchIncrement) {
      attempt.tabSwitchCount = (attempt.tabSwitchCount || 0) + 1;
    }
    attempt.lastActivityAt = now;
    saveExamState(state);

    const remainingSeconds = Math.max(
      0,
      Math.floor((Date.parse(attempt.expiresAt) - Date.now()) / 1000)
    );
    return res.json({ ok: true, savedAt: now, remainingSeconds });
  });

  app.post('/api/exams/attempts/:attemptId/submit', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const state = loadExamState();
    const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
    if (!attempt) return res.status(404).json({ ok: false, error: 'Attempt not found.' });
    if (attempt.userId !== identity.userId && (!identity.userEmail || attempt.userEmail !== identity.userEmail)) {
      return res.status(403).json({ ok: false, error: 'Access denied.' });
    }

    // Idempotent submission: if already submitted, return exact stored result!
    if (attempt.status !== 'active' && attempt.result) {
      return res.json({
        ok: true,
        alreadySubmitted: true,
        result: attempt.result,
        releaseAllowed: isResultReleaseAllowed(attempt),
      });
    }

    const nowMs = Date.now();
    const expMs = Date.parse(attempt.expiresAt);
    const isAuto = nowMs >= expMs;
    const submittedAt = new Date(isAuto ? expMs : nowMs).toISOString();

    attempt.status = isAuto ? 'auto_submitted' : 'submitted';
    attempt.submittedAt = submittedAt;
    attempt.lastActivityAt = submittedAt;

    const test = state.tests.find((t) => t.id === attempt.mockTestId);
    const result = scoreExamAttempt(attempt, submittedAt);
    result.mockTestTitle = test?.title || 'Mock Test';
    attempt.result = result;
    state.results.unshift(result);
    updateQuestionStatsFromResult(attempt, state);
    saveExamState(state);

    const releaseAllowed = isResultReleaseAllowed(attempt);
    const board = buildRealLeaderboard(state.results.filter((r) => r.mockTestId === attempt.mockTestId));
    const myRank = board.find((b) => b.anonymizedId === `ND-${attempt.userId.slice(-4).toUpperCase().padStart(4, '0')}` && b.obtainedMarks === result.obtainedMarks);

    return res.json({
      ok: true,
      alreadySubmitted: false,
      autoSubmitted: isAuto,
      result,
      rankInfo: myRank ? { rank: myRank.rank, percentile: myRank.percentile, totalAttempts: board.length } : null,
      releaseAllowed,
      review: releaseAllowed
        ? attempt.questionSnapshot.map((q) => ({
            questionId: q.questionId,
            questionCode: q.questionCode,
            subjectName: q.subjectName,
            topicName: q.topicName,
            questionType: q.questionType,
            questionText: q.questionText,
            questionImageUrl: q.questionImageUrl,
            options: q.options,
            correctOptionIndices: q.correctOptionIndices,
            numericalAnswer: q.numericalAnswer,
            numericalTolerance: q.numericalTolerance,
            explanation: q.explanation,
            sourceReference: q.sourceReference,
            positiveMarks: q.positiveMarks,
            negativeMarks: q.negativeMarks,
            response: attempt.responses[q.questionId] || null,
          }))
        : [],
    });
  });

  app.get('/api/exams/attempts/:attemptId/result', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const state = loadExamState();
    const attempt = state.attempts.find((a) => a.id === req.params.attemptId);
    if (!attempt) return res.status(404).json({ ok: false, error: 'Attempt not found.' });
    if (attempt.userId !== identity.userId && (!identity.userEmail || attempt.userEmail !== identity.userEmail)) {
      return res.status(403).json({ ok: false, error: 'Access denied.' });
    }
    if (attempt.status === 'active') {
      return res.status(409).json({ ok: false, error: 'Submit your examination to view results.' });
    }

    const releaseAllowed = isResultReleaseAllowed(attempt);
    const board = buildRealLeaderboard(state.results.filter((r) => r.mockTestId === attempt.mockTestId));
    const myRank = attempt.result
      ? board.find((b) => b.submittedAt === attempt.result!.computedAt && b.obtainedMarks === attempt.result!.obtainedMarks)
      : undefined;

    return res.json({
      ok: true,
      result: attempt.result,
      status: attempt.status,
      releaseAllowed,
      rankInfo: myRank ? { rank: myRank.rank, percentile: myRank.percentile, totalAttempts: board.length } : null,
      review: releaseAllowed
        ? attempt.questionSnapshot.map((q) => ({
            questionId: q.questionId,
            questionCode: q.questionCode,
            subjectName: q.subjectName,
            topicName: q.topicName,
            questionType: q.questionType,
            questionText: q.questionText,
            questionImageUrl: q.questionImageUrl,
            options: q.options,
            correctOptionIndices: q.correctOptionIndices,
            numericalAnswer: q.numericalAnswer,
            numericalTolerance: q.numericalTolerance,
            explanation: q.explanation,
            sourceReference: q.sourceReference,
            positiveMarks: q.positiveMarks,
            negativeMarks: q.negativeMarks,
            response: attempt.responses[q.questionId] || null,
          }))
        : [],
    });
  });

  // ===========================================================================
  // 3. STUDENT EXAMINATION DASHBOARD (real activity data only)
  // ===========================================================================
  app.get('/api/exams/student/dashboard', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });

    const state = loadExamState();
    let finalizedAny = false;
    for (const a of state.attempts) {
      if (a.userId === identity.userId || (identity.userEmail && a.userEmail === identity.userEmail)) {
        if (autoFinalizeExpiredAttempt(a, state)) finalizedAny = true;
      }
    }
    if (finalizedAny) saveExamState(state);

    const myAttempts = state.attempts.filter(
      (a) => a.userId === identity.userId || (identity.userEmail && a.userEmail === identity.userEmail)
    );
    const activeAttempts = myAttempts
      .filter((a) => a.status === 'active')
      .map((a) => {
        const test = state.tests.find((t) => t.id === a.mockTestId);
        return {
          attemptId: a.id,
          mockTestId: a.mockTestId,
          title: test?.title || 'Mock Test',
          slug: test?.slug || a.mockTestId,
          startedAt: a.startedAt,
          expiresAt: a.expiresAt,
          remainingSeconds: Math.max(0, Math.floor((Date.parse(a.expiresAt) - Date.now()) / 1000)),
          answeredCount: Object.values(a.responses).filter(
            (r) => r.status === 'answered' || r.status === 'answered_review'
          ).length,
          totalQuestions: a.questionSnapshot.length,
        };
      });

    const completedResults = state.results
      .filter((r) => r.userId === identity.userId)
      .slice(0, 50);

    // Real weak subject analysis & incorrect revision queue
    const subjAgg = new Map<string, { subject: string; correct: number; incorrect: number; unattempted: number }>();
    const incorrectRevision: Array<{
      questionId: string;
      questionText: string;
      subjectName: string;
      explanation: string;
      mockTestTitle: string;
      attemptedAt: string;
    }> = [];
    const seenIncorrect = new Set<string>();

    for (const a of myAttempts) {
      if (a.status === 'active' || !isResultReleaseAllowed(a)) continue;
      const test = state.tests.find((t) => t.id === a.mockTestId);
      for (const q of a.questionSnapshot) {
        const resp = a.responses[q.questionId];
        const bucket = subjAgg.get(q.subjectName) || {
          subject: q.subjectName,
          correct: 0,
          incorrect: 0,
          unattempted: 0,
        };
        if (!resp || (q.questionType !== 'numerical' && !resp.selectedOptionIndices?.length) || (q.questionType === 'numerical' && (resp.numericalResponse === undefined || resp.numericalResponse === null))) {
          bucket.unattempted += 1;
        } else {
          let ok = false;
          if (q.questionType === 'numerical') {
            ok = Math.abs(Number(resp.numericalResponse) - Number(q.numericalAnswer)) <= Number(q.numericalTolerance ?? 0);
          } else {
            const p = Array.from(new Set(resp.selectedOptionIndices)).sort((x, y) => x - y);
            const e = Array.from(new Set(q.correctOptionIndices)).sort((x, y) => x - y);
            ok = p.length === e.length && p.every((v, i) => v === e[i]);
          }
          if (ok) {
            bucket.correct += 1;
          } else {
            bucket.incorrect += 1;
            if (!seenIncorrect.has(q.questionId) && incorrectRevision.length < 25) {
              seenIncorrect.add(q.questionId);
              incorrectRevision.push({
                questionId: q.questionId,
                questionText: q.questionText,
                subjectName: q.subjectName,
                explanation: q.explanation,
                mockTestTitle: test?.title || 'Mock Test',
                attemptedAt: a.submittedAt || a.startedAt,
              });
            }
          }
        }
        subjAgg.set(q.subjectName, bucket);
      }
    }

    const subjectAnalysis = Array.from(subjAgg.values())
      .map((s) => {
        const att = s.correct + s.incorrect;
        return {
          ...s,
          accuracyPercent: att > 0 ? Number(((s.correct / att) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => a.accuracyPercent - b.accuracyPercent);

    const savedIds = state.savedQuestionsByUser[identity.userId] || [];
    const savedQuestions = savedIds
      .map((id) => state.questions.find((q) => q.id === id && !q.deletedAt))
      .filter((q): q is QuestionBankRecord => Boolean(q))
      .map((q) => ({
        questionId: q.id,
        questionCode: q.questionCode,
        subjectName: q.subjectName,
        questionText: q.questionText,
        difficulty: q.difficulty,
      }));

    const availableTests = state.tests
      .filter((t) => !t.deletedAt && t.verificationStatus === 'published')
      .map((t) => ({
        ...sanitizePublicTestMeta(t, state),
        unlocked: hasExamEntitlement(state, identity.userId, identity.userEmail, t),
      }));

    const myEntitlements = state.entitlements.filter(
      (e) =>
        !e.revoked &&
        (e.userId === identity.userId || (identity.userEmail && e.userEmail.toLowerCase() === identity.userEmail))
    );

    const upcoming = state.schedules
      .filter((s) => s.status === 'pending')
      .sort((a, b) => Date.parse(a.scheduledForUtc) - Date.parse(b.scheduledForUtc))
      .slice(0, 8);

    return res.json({
      ok: true,
      activeAttempts,
      completedResults,
      subjectAnalysis,
      recommendedTopics: subjectAnalysis.filter((s) => s.accuracyPercent < 70).slice(0, 4).map((s) => s.subject),
      incorrectRevision,
      savedQuestions,
      availableTests,
      entitlements: myEntitlements,
      upcomingSchedules: upcoming,
    });
  });

  app.post('/api/exams/student/saved-questions/toggle', (req: Request, res: Response) => {
    const identity = getStudentIdentity(req);
    if (!identity) return res.status(401).json({ ok: false, error: 'Sign in required.' });
    const qId = String(req.body?.questionId || '').trim();
    if (!qId) return res.status(400).json({ ok: false, error: 'questionId required.' });

    const state = loadExamState();
    const list = state.savedQuestionsByUser[identity.userId] || [];
    const idx = list.indexOf(qId);
    let saved = false;
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      list.unshift(qId);
      saved = true;
    }
    state.savedQuestionsByUser[identity.userId] = list.slice(0, 200);
    saveExamState(state);
    return res.json({ ok: true, saved, count: state.savedQuestionsByUser[identity.userId].length });
  });

  // ===========================================================================
  // 4. SUPER ADMIN — CATEGORIES, SUBJECTS, TOPICS, PATTERNS
  // ===========================================================================
  app.get('/api/admin/exams/categories', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, categories: state.categories });
  });

  app.post('/api/admin/exams/categories', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const name = String(req.body?.name || '').trim();
    if (name.length < 2) return res.status(400).json({ ok: false, error: 'Category name is required.' });
    const state = loadExamState();
    const slug = slugifyExam(String(req.body?.slug || name));
    if (state.categories.some((c) => !c.deletedAt && c.slug === slug)) {
      return res.status(409).json({ ok: false, error: `Category slug "${slug}" already exists.` });
    }
    const now = new Date().toISOString();
    const rec: ExamCategoryRecord = {
      id: `ecat-${crypto.randomBytes(4).toString('hex')}`,
      slug,
      name,
      description: String(req.body?.description || '').trim(),
      icon: String(req.body?.icon || 'BookOpen').trim(),
      displayOrder: Number(req.body?.displayOrder ?? state.categories.length + 1),
      isActive: req.body?.isActive !== false,
      verificationStatus: (req.body?.verificationStatus as ExamVerificationStatus) || 'published',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.categories.push(rec);
    saveExamState(state);
    audit('EXAM_CAT_CREATED', rec.id, `Created exam category "${rec.name}"`, getActorEmail(req));
    return res.status(201).json({ ok: true, category: rec });
  });

  app.put('/api/admin/exams/categories/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const cat = state.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ ok: false, error: 'Category not found.' });
    if (typeof req.body?.name === 'string' && req.body.name.trim().length >= 2) cat.name = req.body.name.trim();
    if (typeof req.body?.description === 'string') cat.description = req.body.description.trim();
    if (typeof req.body?.isActive === 'boolean') cat.isActive = req.body.isActive;
    if (typeof req.body?.verificationStatus === 'string') {
      cat.verificationStatus = req.body.verificationStatus as ExamVerificationStatus;
    }
    cat.updatedAt = new Date().toISOString();
    saveExamState(state);
    return res.json({ ok: true, category: cat });
  });

  app.post('/api/admin/exams/categories/:id/action', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const cat = state.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ ok: false, error: 'Category not found.' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();
    if (action === 'delete') cat.deletedAt = now;
    else if (action === 'restore') cat.deletedAt = null;
    else if (action === 'publish') cat.verificationStatus = 'published';
    else if (action === 'unpublish') cat.verificationStatus = 'draft';
    else return res.status(400).json({ ok: false, error: 'Unsupported action.' });
    cat.updatedAt = now;
    saveExamState(state);
    audit(`EXAM_CAT_${action.toUpperCase()}`, cat.id, cat.name, getActorEmail(req));
    return res.json({ ok: true, category: cat });
  });

  app.get('/api/admin/exams/subjects', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, subjects: state.subjects.filter((s) => !s.deletedAt), topics: state.topics.filter((t) => !t.deletedAt) });
  });

  app.post('/api/admin/exams/subjects', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const name = String(req.body?.name || '').trim();
    const examCategoryId = String(req.body?.examCategoryId || '').trim();
    if (name.length < 2 || !examCategoryId) return res.status(400).json({ ok: false, error: 'Subject name and examCategoryId required.' });
    const state = loadExamState();
    const slug = slugifyExam(`${examCategoryId}-${name}`);
    const subj = {
      id: `subj-${crypto.randomBytes(4).toString('hex')}`,
      examCategoryId,
      slug,
      name,
      syllabusSummary: String(req.body?.syllabusSummary || '').trim(),
      displayOrder: state.subjects.length + 1,
      deletedAt: null,
    };
    state.subjects.push(subj);
    saveExamState(state);
    return res.status(201).json({ ok: true, subject: subj });
  });

  app.post('/api/admin/exams/subjects/:subjectId/topics', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const name = String(req.body?.name || '').trim();
    if (name.length < 2) return res.status(400).json({ ok: false, error: 'Topic name is required.' });
    const state = loadExamState();
    const subj = state.subjects.find((s) => s.id === req.params.subjectId && !s.deletedAt);
    if (!subj) return res.status(404).json({ ok: false, error: 'Subject not found.' });
    const topic = {
      id: `top-${crypto.randomBytes(4).toString('hex')}`,
      subjectId: subj.id,
      parentTopicId: typeof req.body?.parentTopicId === 'string' ? req.body.parentTopicId : null,
      slug: slugifyExam(name),
      name,
      syllabusNotes: String(req.body?.syllabusNotes || '').trim(),
      displayOrder: state.topics.length + 1,
      deletedAt: null,
    };
    state.topics.push(topic);
    saveExamState(state);
    return res.status(201).json({ ok: true, topic });
  });

  app.get('/api/admin/exams/patterns', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, patterns: state.patterns });
  });

  app.post('/api/admin/exams/patterns', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const totalQuestions = Number(b.totalQuestions || 0);
    const maxMarks = Number(b.maxMarks || 0);
    const durationMinutes = Number(b.durationMinutes || 0);
    if (name.length < 2 || totalQuestions < 1 || maxMarks <= 0 || durationMinutes < 1) {
      return res.status(400).json({ ok: false, error: 'Pattern name, totalQuestions, maxMarks, and durationMinutes are required.' });
    }
    const state = loadExamState();
    const now = new Date().toISOString();
    const pattern: ExamPatternRecord = {
      id: `pat-${crypto.randomBytes(4).toString('hex')}`,
      examCategoryId: b.examCategoryId || undefined,
      code: slugifyExam(String(b.code || name)).toUpperCase(),
      name,
      examBody: String(b.examBody || '').trim(),
      totalQuestions,
      maxMarks,
      durationMinutes,
      negativeMarkingRatio: Math.max(0, Number(b.negativeMarkingRatio || 0)),
      qualifyingMarks: b.qualifyingMarks !== undefined && b.qualifyingMarks !== null && b.qualifyingMarks !== '' ? Number(b.qualifyingMarks) : null,
      sectionTimingEnabled: Boolean(b.sectionTimingEnabled),
      lockSectionNavigation: Boolean(b.lockSectionNavigation),
      allowBackNavigation: b.allowBackNavigation !== false,
      sections: Array.isArray(b.sections) ? b.sections : [],
      instructions: String(b.instructions || '').trim(),
      officialSourceReference: String(b.officialSourceReference || '').trim(),
      officialEffectiveDate: b.officialEffectiveDate ? String(b.officialEffectiveDate) : undefined,
      isTemplate: Boolean(b.isTemplate),
      verificationStatus: 'draft',
      reviewerNotes: String(b.reviewerNotes || '').trim(),
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.patterns.unshift(pattern);
    saveExamState(state);
    audit('EXAM_PATTERN_CREATED', pattern.id, pattern.name, getActorEmail(req));
    return res.status(201).json({ ok: true, pattern });
  });

  app.put('/api/admin/exams/patterns/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const pat = state.patterns.find((p) => p.id === req.params.id);
    if (!pat) return res.status(404).json({ ok: false, error: 'Pattern not found.' });
    const b = req.body || {};
    if (typeof b.name === 'string' && b.name.trim().length >= 2) pat.name = b.name.trim();
    if (typeof b.examBody === 'string') pat.examBody = b.examBody.trim();
    if (Number.isFinite(Number(b.totalQuestions)) && Number(b.totalQuestions) >= 1) pat.totalQuestions = Number(b.totalQuestions);
    if (Number.isFinite(Number(b.maxMarks)) && Number(b.maxMarks) > 0) pat.maxMarks = Number(b.maxMarks);
    if (Number.isFinite(Number(b.durationMinutes)) && Number(b.durationMinutes) >= 1) pat.durationMinutes = Number(b.durationMinutes);
    if (Number.isFinite(Number(b.negativeMarkingRatio)) && Number(b.negativeMarkingRatio) >= 0) pat.negativeMarkingRatio = Number(b.negativeMarkingRatio);
    if (typeof b.officialSourceReference === 'string') pat.officialSourceReference = b.officialSourceReference.trim();
    if (typeof b.officialEffectiveDate === 'string') pat.officialEffectiveDate = b.officialEffectiveDate || undefined;
    if (typeof b.instructions === 'string') pat.instructions = b.instructions.trim();
    if (typeof b.reviewerNotes === 'string') pat.reviewerNotes = b.reviewerNotes.trim();
    if (Array.isArray(b.sections)) pat.sections = b.sections;
    if (typeof b.verificationStatus === 'string') {
      if (b.verificationStatus === 'verified' && !pat.officialSourceReference) {
        return res.status(400).json({ ok: false, error: 'Official source reference is required before verifying an exam pattern.' });
      }
      pat.verificationStatus = b.verificationStatus as ExamVerificationStatus;
    }
    pat.updatedAt = new Date().toISOString();
    saveExamState(state);
    return res.json({ ok: true, pattern: pat });
  });

  // ===========================================================================
  // 5. CENTRALIZED QUESTION BANK CRUD, BULK IMPORT, EXPORT & VERIFICATION
  // ===========================================================================
  app.get('/api/admin/exams/questions', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));
    const q = String(req.query.search || '').trim().toLowerCase();
    const cat = String(req.query.examCategoryId || '').trim();
    const subj = String(req.query.subjectId || '').trim();
    const diff = String(req.query.difficulty || '').trim();
    const status = String(req.query.status || '').trim();
    const includeDeleted = req.query.includeDeleted === 'true';

    let rows = state.questions.filter((row) => (includeDeleted ? true : !row.deletedAt));
    if (cat && cat !== 'all') rows = rows.filter((r) => r.examCategoryId === cat);
    if (subj && subj !== 'all') rows = rows.filter((r) => r.subjectId === subj || r.subjectName.toLowerCase() === subj.toLowerCase());
    if (diff && diff !== 'all') rows = rows.filter((r) => r.difficulty === diff);
    if (status && status !== 'all') rows = rows.filter((r) => r.verificationStatus === status);
    if (q) {
      rows = rows.filter(
        (r) =>
          r.questionText.toLowerCase().includes(q) ||
          r.questionCode.toLowerCase().includes(q) ||
          r.subjectName.toLowerCase().includes(q) ||
          r.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    const total = rows.length;
    const offset = (page - 1) * pageSize;
    return res.json({
      ok: true,
      items: rows.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  });

  app.post('/api/admin/exams/questions', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const questionText = String(b.questionText || '').trim();
    if (questionText.length < 5) {
      return res.status(400).json({ ok: false, error: 'Question text must be at least 5 characters.' });
    }
    const qType = (['single_mcq', 'multiple_mcq', 'numerical', 'passage', 'image_mcq'].includes(String(b.questionType))
      ? b.questionType
      : 'single_mcq') as QuestionType;
    const state = loadExamState();
    const options = Array.isArray(b.options)
      ? b.options.map((o: { text?: string; imageUrl?: string; isCorrect?: boolean }, i: number) => ({
          id: `opt-${crypto.randomBytes(3).toString('hex')}-${i}`,
          index: i,
          text: String(o.text || '').trim(),
          imageUrl: sanitizeExamUrl(o.imageUrl),
          isCorrect: Boolean(o.isCorrect),
        }))
      : [];

    if (qType !== 'numerical') {
      if (options.length < 2) return res.status(400).json({ ok: false, error: 'At least 2 options are required.' });
      if (!options.some((o: { isCorrect: boolean }) => o.isCorrect)) {
        return res.status(400).json({ ok: false, error: 'Mark at least one correct option.' });
      }
      if (qType === 'single_mcq' && options.filter((o: { isCorrect: boolean }) => o.isCorrect).length > 1) {
        return res.status(400).json({ ok: false, error: 'Single-answer MCQ allows only one correct option.' });
      }
    } else if (!Number.isFinite(Number(b.numericalAnswer))) {
      return res.status(400).json({ ok: false, error: 'Valid numericalAnswer is required.' });
    }

    const contentHash = computeQuestionContentHash(
      questionText,
      options.map((o: { text: string }) => o.text),
      qType === 'numerical' ? Number(b.numericalAnswer) : null
    );
    if (state.questions.some((q) => !q.deletedAt && q.contentHash === contentHash)) {
      return res.status(409).json({ ok: false, error: 'Duplicate question already exists in the question bank.' });
    }

    const now = new Date().toISOString();
    const subj = state.subjects.find((s) => s.id === b.subjectId);
    const id = `q-${crypto.randomBytes(5).toString('hex')}`;
    const qRec: QuestionBankRecord = {
      id,
      questionCode: nextQuestionCode(state),
      examCategoryId: String(b.examCategoryId || state.categories[0]?.id || 'ecat-tripura-gk'),
      subjectId: String(b.subjectId || subj?.id || 'subj-general'),
      subjectName: String(b.subjectName || subj?.name || 'General Knowledge').trim(),
      topicId: b.topicId ? String(b.topicId) : undefined,
      topicName: b.topicName ? String(b.topicName).trim() : undefined,
      subtopicName: b.subtopicName ? String(b.subtopicName).trim() : undefined,
      questionType: qType,
      passageText: b.passageText ? String(b.passageText).trim() : undefined,
      questionText,
      questionImageUrl: sanitizeExamUrl(b.questionImageUrl),
      options,
      numericalAnswer: qType === 'numerical' ? Number(b.numericalAnswer) : null,
      numericalTolerance: Math.max(0, Number(b.numericalTolerance || 0)),
      explanation: String(b.explanation || '').trim(),
      difficulty: (['easy', 'medium', 'hard'].includes(String(b.difficulty)) ? b.difficulty : 'medium') as ExamDifficulty,
      positiveMarks: Math.max(0.25, Number(b.positiveMarks || 1)),
      negativeMarks: Math.max(0, Number(b.negativeMarks ?? 0.25)),
      language: String(b.language || 'English').trim(),
      sourceReference: String(b.sourceReference || '').trim(),
      sourcePublicationDate: b.sourcePublicationDate ? String(b.sourcePublicationDate) : undefined,
      examYear: b.examYear ? Number(b.examYear) : null,
      tags: Array.isArray(b.tags) ? b.tags.map(String).filter(Boolean).slice(0, 12) : [],
      contentHash,
      // Manual entries always enter Draft or Pending Review — human approval required for verification!
      verificationStatus: b.verificationStatus === 'pending_review' ? 'pending_review' : 'draft',
      reviewerNotes: '',
      answerVerified: false,
      explanationVerified: false,
      sourceVerified: false,
      factualReviewByHuman: false,
      timesServed: 0,
      timesCorrect: 0,
      timesIncorrect: 0,
      version: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.questions.unshift(qRec);
    state.revisions.unshift({
      id: `qrev-${id}-v1`,
      questionId: id,
      version: 1,
      changeReason: 'Created manually',
      changedByEmail: getActorEmail(req),
      triggeredRescore: false,
      snapshot: {
        questionText: qRec.questionText,
        options: qRec.options,
        numericalAnswer: qRec.numericalAnswer,
        explanation: qRec.explanation,
        verificationStatus: qRec.verificationStatus,
      },
      createdAt: now,
    });
    saveExamState(state);
    audit('QUESTION_CREATED', qRec.id, qRec.questionCode, getActorEmail(req));
    return res.status(201).json({ ok: true, question: qRec });
  });

  app.put('/api/admin/exams/questions/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const q = state.questions.find((x) => x.id === req.params.id);
    if (!q) return res.status(404).json({ ok: false, error: 'Question not found.' });
    const b = req.body || {};

    if (typeof b.questionText === 'string' && b.questionText.trim().length >= 5) q.questionText = b.questionText.trim();
    if (Array.isArray(b.options)) {
      q.options = b.options.map((o: { text?: string; imageUrl?: string; isCorrect?: boolean }, i: number) => ({
        id: `${q.id}-opt-${i}`,
        index: i,
        text: String(o.text || '').trim(),
        imageUrl: sanitizeExamUrl(o.imageUrl),
        isCorrect: Boolean(o.isCorrect),
      }));
    }
    if (b.numericalAnswer !== undefined) q.numericalAnswer = b.numericalAnswer === null ? null : Number(b.numericalAnswer);
    if (typeof b.explanation === 'string') q.explanation = b.explanation.trim();
    if (typeof b.subjectName === 'string') q.subjectName = b.subjectName.trim();
    if (typeof b.topicName === 'string') q.topicName = b.topicName.trim();
    if (typeof b.sourceReference === 'string') q.sourceReference = b.sourceReference.trim();
    if (typeof b.difficulty === 'string' && ['easy', 'medium', 'hard'].includes(b.difficulty)) q.difficulty = b.difficulty as ExamDifficulty;
    if (Number.isFinite(Number(b.positiveMarks)) && Number(b.positiveMarks) > 0) q.positiveMarks = Number(b.positiveMarks);
    if (Number.isFinite(Number(b.negativeMarks)) && Number(b.negativeMarks) >= 0) q.negativeMarks = Number(b.negativeMarks);
    if (Array.isArray(b.tags)) q.tags = b.tags.map(String).slice(0, 12);

    q.contentHash = computeQuestionContentHash(q.questionText, q.options.map((o) => o.text), q.numericalAnswer);
    q.version += 1;
    q.updatedAt = new Date().toISOString();
    // Editing a verified/published question requires fresh human review unless explicitly kept via verification route
    state.revisions.unshift({
      id: `qrev-${q.id}-v${q.version}`,
      questionId: q.id,
      version: q.version,
      changeReason: String(b.changeReason || 'Edited question details'),
      changedByEmail: getActorEmail(req),
      triggeredRescore: false,
      snapshot: {
        questionText: q.questionText,
        options: q.options,
        numericalAnswer: q.numericalAnswer,
        explanation: q.explanation,
        verificationStatus: q.verificationStatus,
      },
      createdAt: q.updatedAt,
    });
    saveExamState(state);
    return res.json({ ok: true, question: q });
  });

  app.post('/api/admin/exams/questions/:id/action', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const q = state.questions.find((x) => x.id === req.params.id);
    if (!q) return res.status(404).json({ ok: false, error: 'Question not found.' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();
    if (action === 'delete') q.deletedAt = now;
    else if (action === 'restore') q.deletedAt = null;
    else if (action === 'submit-review') q.verificationStatus = 'pending_review';
    else return res.status(400).json({ ok: false, error: 'Unsupported action.' });
    q.updatedAt = now;
    saveExamState(state);
    return res.json({ ok: true, question: q });
  });

  // Bulk Import Preview (CSV or JSON)
  app.post('/api/admin/exams/questions/import-preview', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const format = req.body?.format === 'json' ? 'json' : 'csv';
    const rawData = req.body?.data;
    const defaultCategoryId = String(req.body?.examCategoryId || state.categories[0]?.id || 'ecat-tripura-gk');
    const defaultSubjectId = String(req.body?.subjectId || state.subjects[0]?.id || 'subj-general');
    const defaultSubjectName = String(req.body?.subjectName || state.subjects[0]?.name || 'General Knowledge');
    const targetStatus = req.body?.targetStatus === 'draft' ? 'draft' : 'pending_review';

    let rows: Array<Record<string, unknown>> = [];
    if (format === 'json') {
      if (Array.isArray(rawData)) {
        rows = rawData as Array<Record<string, unknown>>;
      } else if (typeof rawData === 'string') {
        try {
          const parsed = JSON.parse(rawData);
          if (!Array.isArray(parsed)) {
            return res.status(400).json({ ok: false, error: 'JSON import must be an array of question objects.' });
          }
          rows = parsed;
        } catch {
          return res.status(400).json({ ok: false, error: 'Invalid JSON format.' });
        }
      }
    } else if (typeof rawData === 'string') {
      rows = parseCsvRows(rawData);
    }

    if (rows.length === 0) {
      return res.status(400).json({ ok: false, error: 'No rows found to preview. Check headers and content.' });
    }

    const existingHashes = new Set(state.questions.filter((q) => !q.deletedAt).map((q) => q.contentHash));
    const preview = validateBulkImportRows(
      rows,
      existingHashes,
      defaultCategoryId,
      defaultSubjectId,
      defaultSubjectName,
      targetStatus
    );

    const summary = {
      totalRows: preview.length,
      validCount: preview.filter((r) => r.status === 'valid').length,
      warningCount: preview.filter((r) => r.status === 'warning').length,
      duplicateCount: preview.filter((r) => r.status === 'duplicate').length,
      errorCount: preview.filter((r) => r.status === 'error').length,
    };

    return res.json({ ok: true, summary, preview });
  });

  // Bulk Import Commit (never auto-publishes — always enters Draft or Pending Review!)
  app.post('/api/admin/exams/questions/import-commit', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const format = req.body?.format === 'json' ? 'json' : 'csv';
    const rawData = req.body?.data;
    const defaultCategoryId = String(req.body?.examCategoryId || state.categories[0]?.id || 'ecat-tripura-gk');
    const defaultSubjectId = String(req.body?.subjectId || state.subjects[0]?.id || 'subj-general');
    const defaultSubjectName = String(req.body?.subjectName || state.subjects[0]?.name || 'General Knowledge');
    const targetStatus: 'draft' | 'pending_review' = req.body?.targetStatus === 'draft' ? 'draft' : 'pending_review';
    const includeWarnings = req.body?.includeWarnings !== false;

    let rows: Array<Record<string, unknown>> = [];
    if (format === 'json') {
      rows = Array.isArray(rawData) ? rawData : JSON.parse(String(rawData || '[]'));
    } else {
      rows = parseCsvRows(String(rawData || ''));
    }

    const existingHashes = new Set(state.questions.filter((q) => !q.deletedAt).map((q) => q.contentHash));
    const validated = validateBulkImportRows(
      rows,
      existingHashes,
      defaultCategoryId,
      defaultSubjectId,
      defaultSubjectName,
      targetStatus
    );

    const now = new Date().toISOString();
    const actor = getActorEmail(req);
    let importedCount = 0;

    for (const item of validated) {
      if (!item.normalized) continue;
      if (item.status === 'error' || item.status === 'duplicate') continue;
      if (item.status === 'warning' && !includeWarnings) continue;

      const id = `q-${crypto.randomBytes(5).toString('hex')}`;
      const rec: QuestionBankRecord = {
        ...item.normalized,
        id,
        questionCode: nextQuestionCode(state),
        // Enforce non-published status regardless of input
        verificationStatus: targetStatus,
        factualReviewByHuman: false,
        answerVerified: false,
        explanationVerified: false,
        sourceVerified: false,
        timesServed: 0,
        timesCorrect: 0,
        timesIncorrect: 0,
        version: 1,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.questions.unshift(rec);
      existingHashes.add(rec.contentHash);
      importedCount += 1;
    }

    saveExamState(state);
    audit('QUESTION_BULK_IMPORT', `${importedCount} imported`, `Format=${format}, targetStatus=${targetStatus}`, actor);
    return res.status(201).json({
      ok: true,
      importedCount,
      skippedDuplicates: validated.filter((v) => v.status === 'duplicate').length,
      skippedErrors: validated.filter((v) => v.status === 'error').length,
      forcedStatus: targetStatus,
    });
  });

  app.get('/api/admin/exams/questions/export', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const rows = state.questions.filter((q) => !q.deletedAt);
    if (req.query.format === 'csv') {
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = 'question_code,question_type,subject,topic,difficulty,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,source_reference,verification_status';
      const lines = rows.map((q) => {
        const correct = q.questionType === 'numerical'
          ? String(q.numericalAnswer ?? '')
          : q.options.filter((o) => o.isCorrect).map((o) => String.fromCharCode(65 + o.index)).join('|');
        return [
          esc(q.questionCode), esc(q.questionType), esc(q.subjectName), esc(q.topicName || ''),
          esc(q.difficulty), esc(q.questionText),
          esc(q.options[0]?.text || ''), esc(q.options[1]?.text || ''),
          esc(q.options[2]?.text || ''), esc(q.options[3]?.text || ''),
          esc(correct), esc(q.explanation), esc(q.sourceReference), esc(q.verificationStatus),
        ].join(',');
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="netdigital-question-bank.csv"');
      return res.send([header, ...lines].join('\n'));
    }
    return res.json({ ok: true, count: rows.length, questions: rows });
  });

  // Question Verification Centre
  app.get('/api/admin/exams/question-verifications', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const status = String(req.query.status || 'all');
    const items = state.questions
      .filter((q) => !q.deletedAt && (status === 'all' || q.verificationStatus === status))
      .slice(0, 150)
      .map((q) => ({
        ...q,
        revisions: state.revisions.filter((r) => r.questionId === q.id).slice(0, 5),
      }));
    return res.json({ ok: true, items });
  });

  app.post('/api/admin/exams/questions/:id/verify', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const q = state.questions.find((x) => x.id === req.params.id && !x.deletedAt);
    if (!q) return res.status(404).json({ ok: false, error: 'Question not found.' });

    const b = req.body || {};
    const status = b.status as ExamVerificationStatus;
    if (!['draft', 'pending_review', 'verified', 'published', 'rejected'].includes(status)) {
      return res.status(400).json({ ok: false, error: 'Invalid verification status.' });
    }

    // Require explicit human factual approval before Verified or Published
    if ((status === 'verified' || status === 'published') && !b.factualReviewByHuman) {
      return res.status(400).json({
        ok: false,
        error: 'Explicit human factual approval is required before verifying or publishing a question.',
      });
    }

    q.verificationStatus = status;
    q.answerVerified = Boolean(b.answerVerified ?? q.answerVerified);
    q.explanationVerified = Boolean(b.explanationVerified ?? q.explanationVerified);
    q.sourceVerified = Boolean(b.sourceVerified ?? q.sourceVerified);
    q.factualReviewByHuman = Boolean(b.factualReviewByHuman ?? q.factualReviewByHuman);
    q.reviewerNotes = String(b.reviewerNotes ?? q.reviewerNotes).trim();
    q.verifiedByEmail = getActorEmail(req);
    q.verifiedAt = new Date().toISOString();
    q.updatedAt = q.verifiedAt;
    saveExamState(state);
    audit(`QUESTION_${status.toUpperCase()}`, q.id, `${q.questionCode}: ${q.reviewerNotes}`, getActorEmail(req));
    return res.json({ ok: true, question: q });
  });

  app.post('/api/admin/exams/questions/batch-verify', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
    const status = req.body?.status as ExamVerificationStatus;
    const factualReviewByHuman = Boolean(req.body?.factualReviewByHuman);
    if (ids.length === 0) return res.status(400).json({ ok: false, error: 'Select at least one question.' });
    if ((status === 'verified' || status === 'published') && !factualReviewByHuman) {
      return res.status(400).json({ ok: false, error: 'Confirm human factual verification before batch approving.' });
    }
    const state = loadExamState();
    const now = new Date().toISOString();
    const actor = getActorEmail(req);
    let updated = 0;
    for (const id of ids) {
      const q = state.questions.find((x) => x.id === id && !x.deletedAt);
      if (!q) continue;
      q.verificationStatus = status;
      q.factualReviewByHuman = factualReviewByHuman || q.factualReviewByHuman;
      q.answerVerified = factualReviewByHuman || q.answerVerified;
      q.verifiedByEmail = actor;
      q.verifiedAt = now;
      q.updatedAt = now;
      updated += 1;
    }
    saveExamState(state);
    audit('QUESTION_BATCH_VERIFY', `${updated} items`, `status=${status}`, actor);
    return res.json({ ok: true, updated });
  });

  // Audited rescore workflow when a published question's answer key is corrected
  app.post('/api/admin/exams/questions/:id/rescore', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 5) return res.status(400).json({ ok: false, error: 'Provide a clear audit reason for rescoring.' });
    const state = loadExamState();
    const q = state.questions.find((x) => x.id === req.params.id);
    if (!q) return res.status(404).json({ ok: false, error: 'Question not found.' });

    const now = new Date().toISOString();
    let rescoredAttempts = 0;
    for (const attempt of state.attempts) {
      if (attempt.status === 'active') continue;
      const snap = attempt.questionSnapshot.find((s) => s.questionId === q.id);
      if (!snap) continue;
      snap.correctOptionIndices = q.options.filter((o) => o.isCorrect).map((o) => o.index);
      snap.numericalAnswer = q.numericalAnswer;
      snap.explanation = q.explanation;
      snap.questionVersion = q.version;
      const updatedRes = scoreExamAttempt(attempt, attempt.submittedAt || now);
      updatedRes.mockTestTitle = attempt.result?.mockTestTitle || 'Mock Test';
      updatedRes.rescoredAt = now;
      updatedRes.rescoreReason = reason;
      attempt.result = updatedRes;
      const rIdx = state.results.findIndex((r) => r.attemptId === attempt.id);
      if (rIdx >= 0) state.results[rIdx] = updatedRes;
      rescoredAttempts += 1;
    }

    state.revisions.unshift({
      id: `qrev-${q.id}-rescore-${Date.now()}`,
      questionId: q.id,
      version: q.version,
      changeReason: `AUDITED RESCORE (${rescoredAttempts} attempts): ${reason}`,
      changedByEmail: getActorEmail(req),
      triggeredRescore: true,
      snapshot: {
        questionText: q.questionText,
        options: q.options,
        numericalAnswer: q.numericalAnswer,
        explanation: q.explanation,
        verificationStatus: q.verificationStatus,
      },
      createdAt: now,
    });
    saveExamState(state);
    audit('QUESTION_AUDITED_RESCORE', q.id, `${rescoredAttempts} attempts rescored: ${reason}`, getActorEmail(req));
    return res.json({ ok: true, rescoredAttempts });
  });

  // ===========================================================================
  // 6. RULE-BASED AUTOMATIC MOCK TEST GENERATOR (zero AI/external APIs!)
  // ===========================================================================
  app.post('/api/admin/exams/generator/preview', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const cfg = req.body as GeneratorConfig;
    const out = runRuleBasedGenerator(cfg, state.questions, Number(req.body?.seed || 42));
    return res.json(out);
  });

  app.post('/api/admin/exams/generator/run', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const cfg = req.body as GeneratorConfig;
    const out = runRuleBasedGenerator(cfg, state.questions, Date.now());
    if (!out.ok) {
      return res.status(400).json({
        ok: false,
        error: 'Insufficient verified questions to generate requested mock tests.',
        shortages: out.shortages,
        availableVerifiedCount: out.availableVerifiedCount,
      });
    }

    const cat = state.categories.find((c) => c.id === cfg.examCategoryId);
    const now = new Date().toISOString();
    const createdTests: ManagedMockTestRecord[] = [];
    const createdSchedules: ScheduledPublicationRecord[] = [];
    const initialStatus = cfg.initialStatus === 'draft' ? 'draft' : 'pending_review';

    out.generated.forEach((gen, idx) => {
      const testId = `mt-gen-${crypto.randomBytes(4).toString('hex')}`;
      const sectionNames = Object.keys(gen.subjectCounts);
      const sections = sectionNames.map((name, si) => ({
        id: `sec-${testId}-${si}`,
        name,
        displayOrder: si + 1,
      }));
      const questionRefs = gen.questionIds.map((qId, qi) => {
        const q = state.questions.find((qq) => qq.id === qId);
        const sec = sections.find((s) => s.name === q?.subjectName) || sections[0];
        return {
          questionId: qId,
          sectionId: sec?.id,
          displayOrder: qi + 1,
          positiveMarksOverride: Math.max(0.25, Number(cfg.positiveMarks || 1)),
          negativeMarksOverride: Math.max(0, Number(cfg.negativeMarks ?? 0.25)),
        };
      });

      const rec: ManagedMockTestRecord = {
        id: testId,
        slug: slugifyExam(`${gen.title}-${Date.now().toString(36)}-${idx}`),
        title: gen.title,
        examCategoryId: cfg.examCategoryId,
        examCategoryName: cat?.name || 'General Exams',
        examPatternId: cfg.examPatternId,
        testType: cfg.testType || 'full_mock',
        description: `Auto-generated from ${gen.questionIds.length} verified internal bank questions. Pending human review before publishing.`,
        syllabusSummary: `Subjects: ${sectionNames.join(', ')}.`,
        instructions: 'Read every question carefully. Server timer auto-submits when time ends.',
        durationMinutes: Math.max(5, Number(cfg.durationMinutes || 30)),
        marksPerQuestion: Math.max(0.25, Number(cfg.positiveMarks || 1)),
        negativeMarks: Math.max(0, Number(cfg.negativeMarks ?? 0.25)),
        difficulty: 'medium',
        language: 'English',
        isFree: cfg.isFree !== false,
        pricePaise: cfg.isFree !== false ? 0 : Math.max(0, Number(cfg.pricePaise || 4900)),
        randomizeQuestions: Boolean(cfg.randomizeQuestions),
        randomizeOptions: Boolean(cfg.randomizeOptions),
        allowBackNavigation: true,
        sectionTimingEnabled: false,
        resultReleaseMode: 'instant',
        maxAttempts: 10,
        sections,
        questionRefs,
        verificationStatus: initialStatus,
        reviewerNotes: 'Rule-based generator output — review before publishing.',
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      state.tests.unshift(rec);
      createdTests.push(rec);

      // Optional daily/weekly publishing schedule in Asia/Kolkata timezone
      if (cfg.scheduleCadence && cfg.scheduleCadence !== 'none' && cfg.scheduleStartIst) {
        const baseUtcMs = Date.parse(istInputToUtcIso(cfg.scheduleStartIst));
        const offsetDays = cfg.scheduleCadence === 'weekly' ? idx * 7 : idx;
        const targetUtc = new Date(baseUtcMs + offsetDays * 86_400_000).toISOString();
        const sch: ScheduledPublicationRecord = {
          id: `sch-${crypto.randomBytes(4).toString('hex')}`,
          mockTestId: rec.id,
          scheduleType: cfg.scheduleCadence === 'weekly' ? 'weekly_mock' : 'daily_quiz',
          title: rec.title,
          scheduledForIst: `${cfg.scheduleStartIst} (+${offsetDays}d IST)`,
          scheduledForUtc: targetUtc,
          idempotencyKey: `gen-${rec.id}-${targetUtc.slice(0, 10)}`,
          status: 'pending',
          message: 'Scheduled via generator (requires test verification before auto-publish).',
          createdByEmail: getActorEmail(req),
          createdAt: now,
        };
        state.schedules.unshift(sch);
        createdSchedules.push(sch);
      }
    });

    saveExamState(state);
    audit('MOCK_GENERATOR_RUN', `${createdTests.length} tests`, `repeatedAcrossSeries=${out.repeatedAcrossSeriesCount}`, getActorEmail(req));
    return res.status(201).json({
      ok: true,
      createdTests,
      createdSchedules,
      shortages: out.shortages,
      repeatedAcrossSeriesCount: out.repeatedAcrossSeriesCount,
      availableVerifiedCount: out.availableVerifiedCount,
    });
  });

  // ===========================================================================
  // 7. MOCK TESTS, TEST SERIES & ENTITLEMENTS CRUD
  // ===========================================================================
  app.get('/api/admin/exams/series', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, series: state.series });
  });

  app.post('/api/admin/exams/series', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (title.length < 3) return res.status(400).json({ ok: false, error: 'Series title required.' });
    const state = loadExamState();
    const now = new Date().toISOString();
    const rec: TestSeriesRecord = {
      id: `ser-${crypto.randomBytes(4).toString('hex')}`,
      slug: slugifyExam(`${title}-${Date.now().toString(36)}`),
      title,
      description: String(b.description || '').trim(),
      examCategoryId: String(b.examCategoryId || state.categories[0]?.id || 'ecat-tripura-gk'),
      productId: b.productId ? String(b.productId) : undefined,
      accessType: b.accessType || 'premium',
      pricePaise: Math.max(0, Number(b.pricePaise || 0)),
      regularPricePaise: Math.max(0, Number(b.regularPricePaise || b.pricePaise || 0)),
      validityDays: Math.max(1, Number(b.validityDays || 365)),
      isFeatured: Boolean(b.isFeatured),
      verificationStatus: 'draft',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.series.unshift(rec);
    saveExamState(state);
    return res.status(201).json({ ok: true, series: rec });
  });

  app.get('/api/admin/exams/tests', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const tests = state.tests.map((t) => ({
      ...t,
      questionCount: t.questionRefs.length,
      attemptCount: state.attempts.filter((a) => a.mockTestId === t.id).length,
    }));
    return res.json({ ok: true, tests });
  });

  app.post('/api/admin/exams/tests', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (title.length < 3) return res.status(400).json({ ok: false, error: 'Test title required.' });
    const state = loadExamState();
    const cat = state.categories.find((c) => c.id === b.examCategoryId);
    const now = new Date().toISOString();
    const testId = `mt-${crypto.randomBytes(4).toString('hex')}`;
    const qIds: string[] = Array.isArray(b.questionIds) ? b.questionIds : [];
    const rec: ManagedMockTestRecord = {
      id: testId,
      slug: slugifyExam(`${title}-${Date.now().toString(36)}`),
      title,
      examCategoryId: String(b.examCategoryId || state.categories[0]?.id || 'ecat-tripura-gk'),
      examCategoryName: cat?.name || String(b.examCategoryName || 'General Exams'),
      examPatternId: b.examPatternId || undefined,
      testSeriesId: b.testSeriesId || undefined,
      testType: (b.testType as TestType) || 'full_mock',
      description: String(b.description || '').trim(),
      syllabusSummary: String(b.syllabusSummary || '').trim(),
      instructions: String(b.instructions || 'Server-timed CBT examination. Auto-submits at expiry.').trim(),
      durationMinutes: Math.max(1, Number(b.durationMinutes || 30)),
      marksPerQuestion: Math.max(0.25, Number(b.marksPerQuestion || 1)),
      negativeMarks: Math.max(0, Number(b.negativeMarks ?? 0.25)),
      qualifyingMarks: b.qualifyingMarks !== undefined && b.qualifyingMarks !== null && b.qualifyingMarks !== '' ? Number(b.qualifyingMarks) : null,
      difficulty: (['easy', 'medium', 'hard'].includes(String(b.difficulty)) ? b.difficulty : 'medium') as ExamDifficulty,
      language: String(b.language || 'English'),
      isFree: b.isFree !== false,
      pricePaise: b.isFree !== false ? 0 : Math.max(0, Number(b.pricePaise || 4900)),
      randomizeQuestions: Boolean(b.randomizeQuestions),
      randomizeOptions: Boolean(b.randomizeOptions),
      allowBackNavigation: b.allowBackNavigation !== false,
      sectionTimingEnabled: Boolean(b.sectionTimingEnabled),
      resultReleaseMode: b.resultReleaseMode || 'instant',
      resultReleaseAt: b.resultReleaseAt || null,
      maxAttempts: Math.max(1, Number(b.maxAttempts || 10)),
      sections: Array.isArray(b.sections) && b.sections.length > 0 ? b.sections : [{ id: `sec-${testId}-0`, name: 'General', displayOrder: 1 }],
      questionRefs: qIds.map((id, i) => ({ questionId: id, displayOrder: i + 1 })),
      verificationStatus: 'draft',
      reviewerNotes: '',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.tests.unshift(rec);
    saveExamState(state);
    audit('MOCK_TEST_CREATED', rec.id, rec.title, getActorEmail(req));
    return res.status(201).json({ ok: true, test: rec });
  });

  app.put('/api/admin/exams/tests/:id', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const t = state.tests.find((x) => x.id === req.params.id);
    if (!t) return res.status(404).json({ ok: false, error: 'Test not found.' });
    const b = req.body || {};
    if (typeof b.title === 'string' && b.title.trim().length >= 3) t.title = b.title.trim();
    if (typeof b.description === 'string') t.description = b.description.trim();
    if (typeof b.instructions === 'string') t.instructions = b.instructions.trim();
    if (typeof b.isFree === 'boolean') {
      t.isFree = b.isFree;
      if (b.isFree) t.pricePaise = 0;
    }
    if (Number.isFinite(Number(b.pricePaise)) && Number(b.pricePaise) >= 0) t.pricePaise = Number(b.pricePaise);
    if (Number.isFinite(Number(b.durationMinutes)) && Number(b.durationMinutes) >= 1) t.durationMinutes = Number(b.durationMinutes);
    if (Number.isFinite(Number(b.marksPerQuestion)) && Number(b.marksPerQuestion) > 0) t.marksPerQuestion = Number(b.marksPerQuestion);
    if (Number.isFinite(Number(b.negativeMarks)) && Number(b.negativeMarks) >= 0) t.negativeMarks = Number(b.negativeMarks);
    if (typeof b.randomizeQuestions === 'boolean') t.randomizeQuestions = b.randomizeQuestions;
    if (typeof b.randomizeOptions === 'boolean') t.randomizeOptions = b.randomizeOptions;
    if (typeof b.testSeriesId === 'string') t.testSeriesId = b.testSeriesId || undefined;
    if (Array.isArray(b.questionIds)) {
      t.questionRefs = b.questionIds.map((id: string, i: number) => ({ questionId: id, displayOrder: i + 1 }));
    }
    t.updatedAt = new Date().toISOString();
    saveExamState(state);
    return res.json({ ok: true, test: t });
  });

  app.post('/api/admin/exams/tests/:id/duplicate', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const src = state.tests.find((x) => x.id === req.params.id);
    if (!src) return res.status(404).json({ ok: false, error: 'Test not found.' });
    const now = new Date().toISOString();
    const copy: ManagedMockTestRecord = {
      ...JSON.parse(JSON.stringify(src)),
      id: `mt-${crypto.randomBytes(4).toString('hex')}`,
      slug: `${src.slug}-copy-${Date.now().toString(36)}`,
      title: `${src.title} (Copy)`,
      verificationStatus: 'draft',
      publishedAt: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.tests.unshift(copy);
    saveExamState(state);
    return res.status(201).json({ ok: true, test: copy });
  });

  app.post('/api/admin/exams/tests/:id/action', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const t = state.tests.find((x) => x.id === req.params.id);
    if (!t) return res.status(404).json({ ok: false, error: 'Test not found.' });
    const action = String(req.body?.action || '');
    const now = new Date().toISOString();

    if (action === 'submit-review') {
      t.verificationStatus = 'pending_review';
    } else if (action === 'verify' || action === 'approve') {
      t.verificationStatus = 'verified';
      t.reviewerNotes = String(req.body?.notes || 'Verified by human reviewer.');
    } else if (action === 'reject') {
      t.verificationStatus = 'rejected';
      t.reviewerNotes = String(req.body?.notes || 'Correction required.');
    } else if (action === 'publish') {
      if (state.requireVerificationBeforePublish && t.verificationStatus !== 'verified' && t.verificationStatus !== 'published') {
        return res.status(400).json({ ok: false, error: 'Test must be verified before publishing.' });
      }
      if (t.questionRefs.length === 0) {
        return res.status(400).json({ ok: false, error: 'Cannot publish a test with zero questions.' });
      }
      t.verificationStatus = 'published';
      t.publishedAt = now;
    } else if (action === 'unpublish') {
      t.verificationStatus = 'draft';
    } else if (action === 'delete') {
      t.deletedAt = now;
    } else if (action === 'restore') {
      t.deletedAt = null;
    } else {
      return res.status(400).json({ ok: false, error: 'Unsupported action.' });
    }
    t.updatedAt = now;
    saveExamState(state);
    audit(`MOCK_TEST_${action.toUpperCase()}`, t.id, t.title, getActorEmail(req));
    return res.json({ ok: true, test: t });
  });

  // Exam Entitlements (idempotent grant/revoke — zero live payment simulation)
  app.get('/api/admin/exams/entitlements', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, entitlements: state.entitlements });
  });

  app.post('/api/admin/exams/entitlements/grant', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    if (!b.orderId || !b.userId || !b.userEmail || !b.targetType || !b.targetId) {
      return res.status(400).json({ ok: false, error: 'orderId, userId, userEmail, targetType, and targetId are required.' });
    }
    const state = loadExamState();
    const out = grantExamEntitlementIdempotent(state, {
      orderId: String(b.orderId),
      userId: String(b.userId),
      userEmail: String(b.userEmail),
      targetType: b.targetType,
      targetId: String(b.targetId),
      validityDays: Number(b.validityDays || 365),
    });
    saveExamState(state);
    return res.status(out.created ? 201 : 200).json({ ok: true, ...out });
  });

  app.post('/api/admin/exams/entitlements/:id/revoke', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const e = state.entitlements.find((x) => x.id === req.params.id);
    if (!e) return res.status(404).json({ ok: false, error: 'Entitlement not found.' });
    e.revoked = true;
    e.revokeReason = String(req.body?.reason || 'Revoked by administrator');
    saveExamState(state);
    return res.json({ ok: true, entitlement: e });
  });

  // ===========================================================================
  // 8. SCHEDULED PUBLISHING (Asia/Kolkata, idempotent) & REAL ANALYTICS
  // ===========================================================================
  app.get('/api/admin/exams/schedules', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    return res.json({ ok: true, timezone: 'Asia/Kolkata', schedules: state.schedules });
  });

  app.post('/api/admin/exams/schedules', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const b = req.body || {};
    const scheduledForIst = String(b.scheduledForIst || '').trim();
    const title = String(b.title || '').trim();
    if (!scheduledForIst || !title) {
      return res.status(400).json({ ok: false, error: 'title and scheduledForIst (Asia/Kolkata) are required.' });
    }
    const state = loadExamState();
    const scheduledForUtc = istInputToUtcIso(scheduledForIst);
    const idempotencyKey = String(b.idempotencyKey || `${b.mockTestId || 'none'}:${scheduledForUtc.slice(0, 16)}`);
    const existing = state.schedules.find((s) => s.idempotencyKey === idempotencyKey);
    if (existing) {
      return res.status(200).json({ ok: true, deduplicated: true, schedule: existing });
    }
    const rec: ScheduledPublicationRecord = {
      id: `sch-${crypto.randomBytes(4).toString('hex')}`,
      mockTestId: b.mockTestId ? String(b.mockTestId) : undefined,
      scheduleType: b.scheduleType || 'daily_quiz',
      title,
      scheduledForIst,
      scheduledForUtc,
      idempotencyKey,
      status: 'pending',
      message: 'Awaiting scheduled execution.',
      createdByEmail: getActorEmail(req),
      createdAt: new Date().toISOString(),
    };
    state.schedules.unshift(rec);
    saveExamState(state);
    return res.status(201).json({ ok: true, deduplicated: false, schedule: rec });
  });

  app.post('/api/admin/exams/schedules/run-due', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const out = runDueScheduledPublications(state);
    saveExamState(state);
    audit('EXAM_SCHEDULER_RUN', `${out.executed} jobs`, `published=${out.published}, skipped=${out.skipped}`, getActorEmail(req));
    return res.json({ ok: true, ...out });
  });

  app.get('/api/admin/exams/analytics', async (req: Request, res: Response) => {
    if (!(await deps.requireAdminPdfAccess(req, res))) return;
    const state = loadExamState();
    const activeQs = state.questions.filter((q) => !q.deletedAt);
    const activeTests = state.tests.filter((t) => !t.deletedAt);
    const totalAttempts = state.attempts.length;
    const completedAttempts = state.attempts.filter((a) => a.status !== 'active').length;
    const avgScore =
      state.results.length > 0
        ? Number((state.results.reduce((s, r) => s + r.obtainedMarks, 0) / state.results.length).toFixed(2))
        : 0;
    const completionRate = totalAttempts > 0 ? Number(((completedAttempts / totalAttempts) * 100).toFixed(1)) : 0;

    const diffStats = (['easy', 'medium', 'hard'] as const).map((d) => {
      const qs = activeQs.filter((q) => q.difficulty === d);
      const served = qs.reduce((s, q) => s + q.timesServed, 0);
      const correct = qs.reduce((s, q) => s + q.timesCorrect, 0);
      return {
        difficulty: d,
        questionCount: qs.length,
        served,
        accuracyPercent: served > 0 ? Number(((correct / served) * 100).toFixed(1)) : 0,
      };
    });

    const subjStatsMap = new Map<string, { subject: string; questions: number; served: number; correct: number }>();
    for (const q of activeQs) {
      const b = subjStatsMap.get(q.subjectName) || { subject: q.subjectName, questions: 0, served: 0, correct: 0 };
      b.questions += 1;
      b.served += q.timesServed;
      b.correct += q.timesCorrect;
      subjStatsMap.set(q.subjectName, b);
    }

    return res.json({
      ok: true,
      analytics: {
        totalCategories: state.categories.filter((c) => !c.deletedAt).length,
        totalPatterns: state.patterns.filter((p) => !p.deletedAt).length,
        totalQuestions: activeQs.length,
        verifiedQuestions: activeQs.filter((q) => q.verificationStatus === 'verified' || q.verificationStatus === 'published').length,
        pendingQuestions: activeQs.filter((q) => q.verificationStatus === 'pending_review' || q.verificationStatus === 'draft').length,
        totalTests: activeTests.length,
        publishedTests: activeTests.filter((t) => t.verificationStatus === 'published').length,
        totalAttempts,
        completedAttempts,
        completionRate,
        averageScore: avgScore,
        difficultyStats: diffStats,
        subjectStats: Array.from(subjStatsMap.values()).map((s) => ({
          ...s,
          accuracyPercent: s.served > 0 ? Number(((s.correct / s.served) * 100).toFixed(1)) : 0,
        })),
      },
    });
  });
}
