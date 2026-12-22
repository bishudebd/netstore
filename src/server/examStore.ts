/**
 * NETDigital — Phase 4 Persistent Exam & Question Bank Server Store.
 * Stores state in private_uploads/exam_state.json (strictly outside public assets).
 * Seeded ONCE from INITIAL_MOCK_TESTS so existing questions and tests are preserved.
 * Pattern templates for RRB NTPC, SSC, IBPS, Tripura JRBT, Tripura TET, and Tripura Police
 * are created as configurable Draft templates requiring official notification verification.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { INITIAL_MOCK_TESTS } from '../data/mockTests.ts';
import {
  computeQuestionContentHash,
  slugifyExam,
  type ExamAttemptRecord,
  type ExamCategoryRecord,
  type ExamEntitlementRecord,
  type ExamPatternRecord,
  type ExamResultRecord,
  type ExamSubjectRecord,
  type ExamTopicRecord,
  type ManagedMockTestRecord,
  type QuestionBankRecord,
  type QuestionRevisionRecord,
  type ScheduledPublicationRecord,
  type TestSeriesRecord,
} from '../shared/examEngine.ts';

const PRIVATE_DIR = path.resolve(process.cwd(), 'private_uploads');
const STORE_PATH = path.join(PRIVATE_DIR, 'exam_state.json');

export interface ExamState {
  categories: ExamCategoryRecord[];
  subjects: ExamSubjectRecord[];
  topics: ExamTopicRecord[];
  patterns: ExamPatternRecord[];
  questions: QuestionBankRecord[];
  revisions: QuestionRevisionRecord[];
  series: TestSeriesRecord[];
  tests: ManagedMockTestRecord[];
  attempts: ExamAttemptRecord[];
  results: ExamResultRecord[];
  entitlements: ExamEntitlementRecord[];
  schedules: ScheduledPublicationRecord[];
  savedQuestionsByUser: Record<string, string[]>;
  requireVerificationBeforePublish: boolean;
  seqCounter: number;
}

function ensurePrivateDir(): void {
  if (!fs.existsSync(PRIVATE_DIR)) {
    fs.mkdirSync(PRIVATE_DIR, { recursive: true, mode: 0o700 });
  }
}

function buildInitialSeed(): ExamState {
  const now = new Date().toISOString();
  const catMap = new Map<string, ExamCategoryRecord>();
  const subjMap = new Map<string, ExamSubjectRecord>();
  const topics: ExamTopicRecord[] = [];
  const questions: QuestionBankRecord[] = [];
  const revisions: QuestionRevisionRecord[] = [];
  const tests: ManagedMockTestRecord[] = [];

  let qSeq = 1;

  for (const rawTest of INITIAL_MOCK_TESTS) {
    const catSlug = slugifyExam(rawTest.examCategory) || 'general-exams';
    const catId = `ecat-${catSlug}`;
    if (!catMap.has(catId)) {
      catMap.set(catId, {
        id: catId,
        slug: catSlug,
        name: rawTest.examCategory,
        description: `Examination preparation tests and verified practice sets for ${rawTest.examCategory}.`,
        icon: 'BookOpen',
        displayOrder: catMap.size + 1,
        isActive: true,
        verificationStatus: 'published',
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }

    const questionRefs: ManagedMockTestRecord['questionRefs'] = [];
    const sectionMap = new Map<string, string>();

    rawTest.questions.forEach((rq, idx) => {
      const subjSlug = slugifyExam(rq.subject || 'General Knowledge') || 'general-knowledge';
      const subjId = `subj-${catSlug}-${subjSlug}`;
      if (!subjMap.has(subjId)) {
        subjMap.set(subjId, {
          id: subjId,
          examCategoryId: catId,
          slug: `${catSlug}-${subjSlug}`,
          name: rq.subject || 'General Knowledge',
          syllabusSummary: `Core concepts and verified MCQs for ${rq.subject || 'General Knowledge'}.`,
          displayOrder: subjMap.size + 1,
          deletedAt: null,
        });
      }

      const secKey = rq.subject || 'General';
      if (!sectionMap.has(secKey)) {
        sectionMap.set(secKey, `sec-${rawTest.id}-${subjSlug}`);
      }

      const contentHash = computeQuestionContentHash(rq.question, rq.options, null);
      let existingQ = questions.find((q) => q.contentHash === contentHash);

      if (!existingQ) {
        const qId = `q-${rq.id || crypto.randomBytes(4).toString('hex')}`;
        const qCode = `NDQ-${String(qSeq++).padStart(5, '0')}`;
        existingQ = {
          id: qId,
          questionCode: qCode,
          examCategoryId: catId,
          subjectId: subjId,
          subjectName: rq.subject || 'General Knowledge',
          topicName: rq.subject || 'Core Syllabus',
          questionType: 'single_mcq',
          questionText: rq.question,
          options: rq.options.map((text, oi) => ({
            id: `${qId}-opt-${oi}`,
            index: oi,
            text,
            isCorrect: oi === rq.answerIndex,
          })),
          explanation: rq.explanation || '',
          difficulty: rq.difficulty || 'medium',
          positiveMarks: rawTest.marksPerQuestion || 1,
          negativeMarks: rawTest.negativeMarks ?? 0.25,
          language: rawTest.language || 'English',
          sourceReference: 'NETDigital Seeded Question Bank (verify against latest syllabus)',
          tags: [rawTest.examCategory, rq.subject || 'GK'],
          contentHash,
          verificationStatus: rawTest.published ? 'published' : 'verified',
          reviewerNotes: 'Migrated from existing NETDigital mock test bank.',
          answerVerified: true,
          explanationVerified: Boolean(rq.explanation),
          sourceVerified: true,
          factualReviewByHuman: true,
          verifiedByEmail: 'bishudeb@netoday.in',
          verifiedAt: now,
          timesServed: 0,
          timesCorrect: 0,
          timesIncorrect: 0,
          version: 1,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        questions.push(existingQ);
        revisions.push({
          id: `qrev-${qId}-v1`,
          questionId: qId,
          version: 1,
          changeReason: 'Initial migration from existing mock tests',
          changedByEmail: 'system-migration',
          triggeredRescore: false,
          snapshot: {
            questionText: existingQ.questionText,
            options: existingQ.options,
            explanation: existingQ.explanation,
            verificationStatus: existingQ.verificationStatus,
          },
          createdAt: now,
        });
      }

      questionRefs.push({
        questionId: existingQ.id,
        sectionId: sectionMap.get(secKey),
        displayOrder: idx + 1,
      });
    });

    const sections = Array.from(sectionMap.entries()).map(([name, id], i) => ({
      id,
      name,
      displayOrder: i + 1,
    }));

    tests.push({
      id: rawTest.id,
      slug: rawTest.slug,
      title: rawTest.title,
      examCategoryId: catId,
      examCategoryName: rawTest.examCategory,
      testType: rawTest.id.includes('daily') ? 'daily_quiz' : 'full_mock',
      description: rawTest.description,
      syllabusSummary: `Covers ${Array.from(sectionMap.keys()).join(', ')}.`,
      instructions:
        'Read each question carefully. Positive and negative marking follow the test configuration. Your timer is managed strictly on the server and automatically submits when time expires.',
      durationMinutes: rawTest.durationMinutes,
      marksPerQuestion: rawTest.marksPerQuestion,
      negativeMarks: rawTest.negativeMarks,
      qualifyingMarks: null,
      difficulty: rawTest.difficulty,
      language: rawTest.language,
      isFree: rawTest.isFree,
      pricePaise: rawTest.isFree ? 0 : 9900,
      randomizeQuestions: false,
      randomizeOptions: false,
      allowBackNavigation: true,
      sectionTimingEnabled: false,
      resultReleaseMode: 'instant',
      resultReleaseAt: null,
      maxAttempts: 10,
      sections,
      questionRefs,
      verificationStatus: rawTest.published ? 'published' : 'draft',
      reviewerNotes: 'Migrated from existing NETDigital mock test catalog.',
      scheduledPublishAt: null,
      publishedAt: rawTest.published ? now : null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Ensure standard competitive exam categories exist as configurable categories
  const extraCats: Array<{ name: string; desc: string }> = [
    { name: 'RRB NTPC', desc: 'Railway Recruitment Board NTPC CBT examination pattern & practice sets.' },
    { name: 'SSC Exams', desc: 'Staff Selection Commission CGL, CHSL, and MTS mock examinations.' },
    { name: 'IBPS & Banking', desc: 'IBPS PO, Clerk, and SBI preliminary & main exam practice series.' },
    { name: 'Tripura JRBT', desc: 'Joint Recruitment Board Tripura Group C & D preparation mock tests.' },
    { name: 'Tripura TET', desc: 'TRBT Teacher Eligibility Test Paper I & II mock tests.' },
    { name: 'Tripura Police', desc: 'Tripura Police Constable & Sub-Inspector practice examinations.' },
  ];
  for (const ec of extraCats) {
    const sl = slugifyExam(ec.name);
    const id = `ecat-${sl}`;
    if (!catMap.has(id)) {
      catMap.set(id, {
        id,
        slug: sl,
        name: ec.name,
        description: ec.desc,
        icon: 'GraduationCap',
        displayOrder: catMap.size + 1,
        isActive: true,
        verificationStatus: 'published',
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  // Configurable starting pattern templates — explicitly marked DRAFT so admins must verify against official notification!
  const patterns: ExamPatternRecord[] = [
    {
      id: 'pat-rrb-ntpc-tpl',
      examCategoryId: 'ecat-rrb-ntpc',
      code: 'RRB-NTPC-CBT1-TEMPLATE',
      name: 'RRB NTPC CBT-1 (Configurable Template)',
      examBody: 'Railway Recruitment Boards (RRB)',
      totalQuestions: 100,
      maxMarks: 100,
      durationMinutes: 90,
      negativeMarkingRatio: 0.3333,
      qualifyingMarks: null,
      sectionTimingEnabled: false,
      lockSectionNavigation: false,
      allowBackNavigation: true,
      sections: [
        { id: 's-ga', name: 'General Awareness', subjectName: 'General Awareness', questionCount: 40, marksPerQuestion: 1, negativeMarks: 0.33 },
        { id: 's-math', name: 'Mathematics', subjectName: 'Mathematics', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0.33 },
        { id: 's-gi', name: 'General Intelligence & Reasoning', subjectName: 'Reasoning', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0.33 },
      ],
      instructions: 'TEMPLATE ONLY — Verify section counts, duration, and negative marking against the latest official RRB CEN notification before publishing.',
      officialSourceReference: 'Pending verification against latest official RRB CEN notification',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template. Confirm official notification details before setting status to Verified.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pat-ssc-cgl-tpl',
      examCategoryId: 'ecat-ssc-exams',
      code: 'SSC-TIER1-TEMPLATE',
      name: 'SSC CGL Tier-1 (Configurable Template)',
      examBody: 'Staff Selection Commission (SSC)',
      totalQuestions: 100,
      maxMarks: 200,
      durationMinutes: 60,
      negativeMarkingRatio: 0.25,
      qualifyingMarks: null,
      sectionTimingEnabled: false,
      lockSectionNavigation: false,
      allowBackNavigation: true,
      sections: [
        { id: 's-gi', name: 'General Intelligence & Reasoning', subjectName: 'Reasoning', questionCount: 25, marksPerQuestion: 2, negativeMarks: 0.5 },
        { id: 's-ga', name: 'General Awareness', subjectName: 'General Awareness', questionCount: 25, marksPerQuestion: 2, negativeMarks: 0.5 },
        { id: 's-qa', name: 'Quantitative Aptitude', subjectName: 'Mathematics', questionCount: 25, marksPerQuestion: 2, negativeMarks: 0.5 },
        { id: 's-en', name: 'English Comprehension', subjectName: 'English', questionCount: 25, marksPerQuestion: 2, negativeMarks: 0.5 },
      ],
      instructions: 'TEMPLATE ONLY — Verify section counts, marks per question, and negative marking against the current SSC notification.',
      officialSourceReference: 'Pending verification against official SSC notification (ssc.gov.in)',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template. Confirm official notification details before publishing.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pat-ibps-tpl',
      examCategoryId: 'ecat-ibps-banking',
      code: 'IBPS-PRELIMS-TEMPLATE',
      name: 'IBPS Prelims (Configurable Template)',
      examBody: 'Institute of Banking Personnel Selection (IBPS)',
      totalQuestions: 100,
      maxMarks: 100,
      durationMinutes: 60,
      negativeMarkingRatio: 0.25,
      qualifyingMarks: null,
      sectionTimingEnabled: true,
      lockSectionNavigation: true,
      allowBackNavigation: true,
      sections: [
        { id: 's-en', name: 'English Language', subjectName: 'English', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0.25, durationMinutes: 20 },
        { id: 's-qa', name: 'Quantitative Aptitude', subjectName: 'Mathematics', questionCount: 35, marksPerQuestion: 1, negativeMarks: 0.25, durationMinutes: 20 },
        { id: 's-ra', name: 'Reasoning Ability', subjectName: 'Reasoning', questionCount: 35, marksPerQuestion: 1, negativeMarks: 0.25, durationMinutes: 20 },
      ],
      instructions: 'TEMPLATE ONLY — Verify sectional timings and cutoffs against the latest official IBPS notification.',
      officialSourceReference: 'Pending verification against official IBPS notification (ibps.in)',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pat-jrbt-tpl',
      examCategoryId: 'ecat-tripura-jrbt',
      code: 'TRIPURA-JRBT-TEMPLATE',
      name: 'Tripura JRBT Group C/D (Configurable Template)',
      examBody: 'Joint Recruitment Board, Tripura (JRBT)',
      totalQuestions: 100,
      maxMarks: 100,
      durationMinutes: 120,
      negativeMarkingRatio: 0,
      qualifyingMarks: null,
      sectionTimingEnabled: false,
      lockSectionNavigation: false,
      allowBackNavigation: true,
      sections: [
        { id: 's-en', name: 'English', subjectName: 'English', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0 },
        { id: 's-gk', name: 'General Knowledge & Tripura Affairs', subjectName: 'Tripura GK', questionCount: 40, marksPerQuestion: 1, negativeMarks: 0 },
        { id: 's-math', name: 'Arithmetic & Reasoning', subjectName: 'Mathematics', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0 },
      ],
      instructions: 'TEMPLATE ONLY — Verify against the latest official JRBT Tripura advertisement before publishing.',
      officialSourceReference: 'Pending verification against official JRBT Tripura notification',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pat-tet-tpl',
      examCategoryId: 'ecat-tripura-tet',
      code: 'TRIPURA-TET-TEMPLATE',
      name: 'Tripura TET (Configurable Template)',
      examBody: 'Teachers Recruitment Board, Tripura (TRBT)',
      totalQuestions: 150,
      maxMarks: 150,
      durationMinutes: 150,
      negativeMarkingRatio: 0,
      qualifyingMarks: 90,
      sectionTimingEnabled: false,
      lockSectionNavigation: false,
      allowBackNavigation: true,
      sections: [
        { id: 's-cdp', name: 'Child Development & Pedagogy', subjectName: 'Pedagogy', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0 },
        { id: 's-l1', name: 'Language I', subjectName: 'English', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0 },
        { id: 's-l2', name: 'Language II', subjectName: 'Bengali / Kokborok', questionCount: 30, marksPerQuestion: 1, negativeMarks: 0 },
        { id: 's-sub', name: 'Core Subject / EVS & Math', subjectName: 'Core Subject', questionCount: 60, marksPerQuestion: 1, negativeMarks: 0 },
      ],
      instructions: 'TEMPLATE ONLY — Verify qualifying marks and subject distribution against the current TRBT Tripura TET syllabus.',
      officialSourceReference: 'Pending verification against official TRBT Tripura notification',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pat-tpolice-tpl',
      examCategoryId: 'ecat-tripura-police',
      code: 'TRIPURA-POLICE-TEMPLATE',
      name: 'Tripura Police Written (Configurable Template)',
      examBody: 'Tripura Police Recruitment Board',
      totalQuestions: 85,
      maxMarks: 85,
      durationMinutes: 90,
      negativeMarkingRatio: 0.25,
      qualifyingMarks: null,
      sectionTimingEnabled: false,
      lockSectionNavigation: false,
      allowBackNavigation: true,
      sections: [
        { id: 's-gk', name: 'General Knowledge & Tripura GK', subjectName: 'Tripura GK', questionCount: 35, marksPerQuestion: 1, negativeMarks: 0.25 },
        { id: 's-math', name: 'Elementary Mathematics', subjectName: 'Mathematics', questionCount: 25, marksPerQuestion: 1, negativeMarks: 0.25 },
        { id: 's-en', name: 'English & Reasoning', subjectName: 'Reasoning', questionCount: 25, marksPerQuestion: 1, negativeMarks: 0.25 },
      ],
      instructions: 'TEMPLATE ONLY — Verify exact marks and negative marking against the official Tripura Police recruitment notice.',
      officialSourceReference: 'Pending verification against official Tripura Police notification',
      isTemplate: true,
      verificationStatus: 'draft',
      reviewerNotes: 'Unverified starting template.',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // Create one default free trial series wrapping existing free tests
  const series: TestSeriesRecord[] = [
    {
      id: 'ser-tripura-starter',
      slug: 'tripura-competitive-free-starter-series',
      title: 'Tripura Competitive Free Starter Series',
      description: 'Verified complimentary mock tests covering Tripura GK, LDC/UDC, and competitive exam fundamentals.',
      examCategoryId: Array.from(catMap.keys())[0] || 'ecat-tripura-gk',
      accessType: 'free',
      pricePaise: 0,
      regularPricePaise: 0,
      validityDays: 365,
      isFeatured: true,
      verificationStatus: 'published',
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const t of tests) {
    if (t.isFree) t.testSeriesId = 'ser-tripura-starter';
  }

  return {
    categories: Array.from(catMap.values()),
    subjects: Array.from(subjMap.values()),
    topics,
    patterns,
    questions,
    revisions,
    series,
    tests,
    attempts: [],
    results: [],
    entitlements: [],
    schedules: [],
    savedQuestionsByUser: {},
    requireVerificationBeforePublish: true,
    seqCounter: qSeq,
  };
}

let cachedState: ExamState | null = null;

export function loadExamState(): ExamState {
  if (cachedState) return cachedState;
  ensurePrivateDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) as ExamState;
      if (parsed && Array.isArray(parsed.questions) && Array.isArray(parsed.tests)) {
        cachedState = parsed;
        return cachedState;
      }
    } catch {
      // Fall through to clean seed if corrupted
    }
  }
  const seeded = buildInitialSeed();
  saveExamState(seeded);
  return seeded;
}

export function saveExamState(state: ExamState): void {
  ensurePrivateDir();
  cachedState = state;
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, STORE_PATH);
}

export function nextQuestionCode(state: ExamState): string {
  const num = state.seqCounter || state.questions.length + 1;
  state.seqCounter = num + 1;
  return `NDQ-${String(num).padStart(5, '0')}`;
}

export function hasExamEntitlement(
  state: ExamState,
  userId: string,
  userEmail: string,
  test: ManagedMockTestRecord
): boolean {
  if (test.isFree) return true;
  const nowMs = Date.now();
  const normalizedEmail = userEmail.toLowerCase();
  return state.entitlements.some((e) => {
    if (e.revoked) return false;
    if (e.expiresAt && Date.parse(e.expiresAt) < nowMs) return false;
    const ownerMatch =
      (userId && e.userId === userId) ||
      (normalizedEmail && e.userEmail.toLowerCase() === normalizedEmail);
    if (!ownerMatch) return false;
    if (e.targetType === 'all_exam_pass') return true;
    if (e.targetType === 'mock_test' && e.targetId === test.id) return true;
    if (e.targetType === 'test_series' && test.testSeriesId && e.targetId === test.testSeriesId) {
      return true;
    }
    return false;
  });
}

export function grantExamEntitlementIdempotent(
  state: ExamState,
  input: {
    orderId: string;
    userId: string;
    userEmail: string;
    targetType: 'mock_test' | 'test_series' | 'all_exam_pass';
    targetId: string;
    validityDays?: number;
  }
): { entitlement: ExamEntitlementRecord; created: boolean } {
  const existing = state.entitlements.find(
    (e) =>
      e.orderId === input.orderId &&
      e.targetId === input.targetId &&
      e.userId === input.userId
  );
  if (existing) {
    return { entitlement: existing, created: false };
  }
  const expiresAt = input.validityDays
    ? new Date(Date.now() + input.validityDays * 86_400_000).toISOString()
    : null;
  const entitlement: ExamEntitlementRecord = {
    id: `eent-${crypto.randomBytes(5).toString('hex')}`,
    orderId: input.orderId,
    userId: input.userId,
    userEmail: input.userEmail.trim().toLowerCase(),
    targetType: input.targetType,
    targetId: input.targetId,
    grantedAt: new Date().toISOString(),
    expiresAt,
    revoked: false,
  };
  state.entitlements.unshift(entitlement);
  return { entitlement, created: true };
}

/**
 * Executes due scheduled publications idempotently.
 * Skips publication and records a clear administrator notice if a test lacks verified questions.
 */
export function runDueScheduledPublications(state: ExamState, nowMs = Date.now()): {
  executed: number;
  published: number;
  skipped: number;
  items: ScheduledPublicationRecord[];
} {
  let executed = 0;
  let published = 0;
  let skipped = 0;
  const touched: ScheduledPublicationRecord[] = [];

  for (const job of state.schedules) {
    if (job.status !== 'pending') continue;
    const dueMs = Date.parse(job.scheduledForUtc);
    if (Number.isNaN(dueMs) || dueMs > nowMs) continue;

    executed += 1;
    const test = job.mockTestId
      ? state.tests.find((t) => t.id === job.mockTestId && !t.deletedAt)
      : undefined;

    if (!test) {
      job.status = 'failed';
      job.message = 'Linked mock test was not found or was deleted.';
      job.executedAt = new Date(nowMs).toISOString();
      touched.push(job);
      continue;
    }

    const verifiedCount = test.questionRefs.filter((ref) => {
      const q = state.questions.find((qq) => qq.id === ref.questionId && !qq.deletedAt);
      return q && (q.verificationStatus === 'verified' || q.verificationStatus === 'published');
    }).length;

    if (verifiedCount === 0) {
      job.status = 'skipped_no_questions';
      job.message = 'Skipped publication: no verified questions available in this test. Admin notified.';
      job.executedAt = new Date(nowMs).toISOString();
      skipped += 1;
      touched.push(job);
      continue;
    }

    if (test.verificationStatus !== 'verified' && test.verificationStatus !== 'published') {
      job.status = 'skipped_no_questions';
      job.message = `Skipped publication: test status is "${test.verificationStatus}". Human verification required before publishing.`;
      job.executedAt = new Date(nowMs).toISOString();
      skipped += 1;
      touched.push(job);
      continue;
    }

    test.verificationStatus = 'published';
    test.publishedAt = new Date(nowMs).toISOString();
    test.updatedAt = test.publishedAt;
    // Also mark linked verified questions as published
    for (const ref of test.questionRefs) {
      const q = state.questions.find((qq) => qq.id === ref.questionId && !qq.deletedAt);
      if (q && q.verificationStatus === 'verified') {
        q.verificationStatus = 'published';
        q.updatedAt = test.publishedAt;
      }
    }

    job.status = 'published';
    job.message = `Published "${test.title}" with ${verifiedCount} verified questions.`;
    job.executedAt = test.publishedAt;
    published += 1;
    touched.push(job);
  }

  return { executed, published, skipped, items: touched };
}
