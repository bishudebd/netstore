/**
 * NETDigital — Phase 4 Typed Client API Helpers for CBT Engine & Admin Exam Console.
 */
import type {
  AttemptSafeQuestion,
  ExamCategoryRecord,
  ExamEntitlementRecord,
  ExamPatternRecord,
  ExamResultRecord,
  ExamSubjectRecord,
  ExamTopicRecord,
  ExamVerificationStatus,
  GeneratorConfig,
  ImportRowValidation,
  LeaderboardEntry,
  ManagedMockTestRecord,
  QuestionBankRecord,
  QuestionPaletteStatus,
  ScheduledPublicationRecord,
  TestSeriesRecord,
} from '../shared/examEngine';
import { auth } from './firebase';

async function adminHeaders(): Promise<Record<string,string>> {
  const headers:Record<string,string>={'X-Requested-With':'NETodayAdmin','Content-Type':'application/json'};
  const token=await auth.currentUser?.getIdToken().catch(()=>undefined);
  if(token) headers.Authorization='Bearer '+token;
  return headers;
}

async function studentHeaders(userId?: string, userEmail?: string, displayName?: string): Promise<Record<string, string>> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (userId) h['X-Customer-Uid'] = userId;
  if (userEmail) h['X-Customer-Email'] = userEmail;
  if (displayName) h['X-Customer-Name'] = displayName;
  const token=await auth.currentUser?.getIdToken().catch(()=>undefined);
  if(token)h.Authorization='Bearer '+token;
  if(new URLSearchParams(window.location.search).get('preview')==='1')h['X-Exam-Preview']='1';
  return h;
}

export interface PublicExamTestMeta {
  id: string;
  slug: string;
  title: string;
  examCategoryId: string;
  examCategoryName: string;
  testSeriesId?: string;
  testType: string;
  description: string;
  syllabusSummary: string;
  instructions: string;
  durationMinutes: number;
  marksPerQuestion: number;
  negativeMarks: number;
  qualifyingMarks?: number | null;
  difficulty: string;
  language: string;
  isFree: boolean;
  pricePaise: number;
  questionCount: number;
  maxAttempts: number;
  resultReleaseMode: string;
  allowBackNavigation: boolean;
  sectionTimingEnabled: boolean;
  sections: Array<{ id: string; name: string; durationMinutes?: number; displayOrder: number }>;
  unlocked?: boolean;
}

export interface ActiveAttemptPayload {
  id: string;
  mockTestId: string;
  status: 'active' | 'submitted' | 'auto_submitted' | 'abandoned';
  mode: 'exam' | 'practice';
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
  markingSnapshot: {
    durationMinutes: number;
    marksPerQuestion: number;
    negativeMarks: number;
    qualifyingMarks?: number | null;
    allowBackNavigation: boolean;
    sectionTimingEnabled: boolean;
    resultReleaseMode: string;
  };
  questions: AttemptSafeQuestion[];
  responses: Record<
    string,
    {
      questionId: string;
      selectedOptionIndices: number[];
      numericalResponse?: number | null;
      status: QuestionPaletteStatus;
      timeSpentSeconds: number;
      updatedAt: string;
    }
  >;
}

export interface ReviewItem {
  questionId: string;
  questionCode: string;
  subjectName: string;
  topicName?: string;
  questionType: string;
  questionText: string;
  questionImageUrl?: string;
  options: Array<{ index: number; text: string; imageUrl?: string }>;
  correctOptionIndices: number[];
  numericalAnswer?: number | null;
  numericalTolerance?: number;
  explanation: string;
  sourceReference: string;
  positiveMarks: number;
  negativeMarks: number;
  response: {
    selectedOptionIndices: number[];
    numericalResponse?: number | null;
    status: QuestionPaletteStatus;
  } | null;
}

// Public
export async function fetchExamCatalog(): Promise<{
  ok: boolean;
  categories: ExamCategoryRecord[];
  tests: PublicExamTestMeta[];
  series: TestSeriesRecord[];
}> {
  const res = await fetch('/api/exams/catalog');
  return res.json();
}

export async function fetchLeaderboard(mockTestId?: string, days = 0): Promise<{
  ok: boolean;
  leaderboard: LeaderboardEntry[];
  totalEligibleAttempts: number;
  tieBreakingRules: string[];
}> {
  const params = new URLSearchParams();
  if (mockTestId) params.set('mockTestId', mockTestId);
  if (days > 0) params.set('days', String(days));
  const res = await fetch(`/api/exams/leaderboard?${params.toString()}`);
  return res.json();
}

export async function fetchExamTest(slug:string):Promise<{ok:boolean;test?:PublicExamTestMeta;error?:string}> {
  const res=await fetch('/api/exams/tests/'+encodeURIComponent(slug),{headers:await studentHeaders()});
  return res.json();
}

// Student CBT
export async function startOrResumeAttempt(input: {
  mockTestId: string;
  mode?: 'exam' | 'practice';
  userId: string;
  userEmail: string;
  displayName: string;
}): Promise<{
  ok: boolean;
  resumed?: boolean;
  attempt?: ActiveAttemptPayload;
  testMeta?: PublicExamTestMeta;
  error?: string;
}> {
  const res = await fetch('/api/exams/attempts/start', {
    method: 'POST',
    headers: await studentHeaders(input.userId, input.userEmail, input.displayName),
    body: JSON.stringify(input),
  });
  return res.json();
}

export async function fetchAttemptState(
  attemptId: string,
  user: { userId: string; userEmail: string }
): Promise<{
  ok: boolean;
  attempt?: ActiveAttemptPayload & { resultAvailable?: boolean };
  testMeta?: PublicExamTestMeta;
  error?: string;
}> {
  const res = await fetch(`/api/exams/attempts/${encodeURIComponent(attemptId)}`, {
    headers: await studentHeaders(user.userId, user.userEmail),
  });
  return res.json();
}

export async function saveAttemptResponse(
  attemptId: string,
  user: { userId: string; userEmail: string },
  payload: {
    questionId: string;
    selectedOptionIndices?: number[];
    numericalResponse?: number | null;
    status: QuestionPaletteStatus;
    timeSpentSeconds?: number;
    tabSwitchIncrement?: boolean;
  }
): Promise<{ ok: boolean; savedAt?: string; remainingSeconds?: number; autoSubmitted?: boolean; error?: string }> {
  const res = await fetch(`/api/exams/attempts/${encodeURIComponent(attemptId)}/response`, {
    method: 'PUT',
    headers: await studentHeaders(user.userId, user.userEmail),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function submitAttempt(
  attemptId: string,
  user: { userId: string; userEmail: string }
): Promise<{
  ok: boolean;
  alreadySubmitted?: boolean;
  autoSubmitted?: boolean;
  result?: ExamResultRecord;
  rankInfo?: { rank: number; percentile: number; totalAttempts: number } | null;
  releaseAllowed?: boolean;
  review?: ReviewItem[];
  error?: string;
}> {
  const res = await fetch(`/api/exams/attempts/${encodeURIComponent(attemptId)}/submit`, {
    method: 'POST',
    headers: await studentHeaders(user.userId, user.userEmail),
  });
  return res.json();
}

export async function fetchAttemptResult(
  attemptId: string,
  user: { userId: string; userEmail: string }
): Promise<{
  ok: boolean;
  result?: ExamResultRecord;
  rankInfo?: { rank: number; percentile: number; totalAttempts: number } | null;
  releaseAllowed?: boolean;
  review?: ReviewItem[];
  error?: string;
}> {
  const res = await fetch(`/api/exams/attempts/${encodeURIComponent(attemptId)}/result`, {
    headers: await studentHeaders(user.userId, user.userEmail),
  });
  return res.json();
}

export async function fetchStudentExamDashboard(user: { userId: string; userEmail: string }) {
  const res = await fetch('/api/exams/student/dashboard', {
    headers: await studentHeaders(user.userId, user.userEmail),
  });
  return res.json() as Promise<{
    ok: boolean;
    activeAttempts: Array<{
      attemptId: string;
      mockTestId: string;
      title: string;
      slug: string;
      startedAt: string;
      expiresAt: string;
      remainingSeconds: number;
      answeredCount: number;
      totalQuestions: number;
    }>;
    completedResults: ExamResultRecord[];
    subjectAnalysis: Array<{
      subject: string;
      correct: number;
      incorrect: number;
      unattempted: number;
      accuracyPercent: number;
    }>;
    recommendedTopics: string[];
    incorrectRevision: Array<{
      questionId: string;
      questionText: string;
      subjectName: string;
      explanation: string;
      mockTestTitle: string;
      attemptedAt: string;
    }>;
    savedQuestions: Array<{
      questionId: string;
      questionCode: string;
      subjectName: string;
      questionText: string;
      difficulty: string;
    }>;
    availableTests: PublicExamTestMeta[];
    entitlements: ExamEntitlementRecord[];
    upcomingSchedules: ScheduledPublicationRecord[];
  }>;
}

export async function toggleSavedQuestion(
  questionId: string,
  user: { userId: string; userEmail: string }
): Promise<{ ok: boolean; saved?: boolean; count?: number }> {
  const res = await fetch('/api/exams/student/saved-questions/toggle', {
    method: 'POST',
    headers: await studentHeaders(user.userId, user.userEmail),
    body: JSON.stringify({ questionId }),
  });
  return res.json();
}

// Admin APIs
export async function adminFetchExamMeta(): Promise<{
  categories: ExamCategoryRecord[];
  subjects: ExamSubjectRecord[];
  topics: ExamTopicRecord[];
  patterns: ExamPatternRecord[];
  series: TestSeriesRecord[];
  tests: Array<ManagedMockTestRecord & { questionCount?: number; attemptCount?: number }>;
  schedules: ScheduledPublicationRecord[];
  entitlements: ExamEntitlementRecord[];
}> {
  const [c, s, p, se, t, sc, e] = await Promise.all([
    fetch('/api/admin/exams/categories', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/subjects', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/patterns', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/series', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/tests', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/schedules', { headers: await adminHeaders() }).then((r) => r.json()),
    fetch('/api/admin/exams/entitlements', { headers: await adminHeaders() }).then((r) => r.json()),
  ]);
  return {
    categories: c.categories || [],
    subjects: s.subjects || [],
    topics: s.topics || [],
    patterns: p.patterns || [],
    series: se.series || [],
    tests: t.tests || [],
    schedules: sc.schedules || [],
    entitlements: e.entitlements || [],
  };
}

export async function adminFetchQuestions(params: {
  page?: number;
  pageSize?: number;
  search?: string;
  examCategoryId?: string;
  difficulty?: string;
  status?: string;
  includeDeleted?: boolean;
}) {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  if (params.search) qs.set('search', params.search);
  if (params.examCategoryId && params.examCategoryId !== 'all') qs.set('examCategoryId', params.examCategoryId);
  if (params.difficulty && params.difficulty !== 'all') qs.set('difficulty', params.difficulty);
  if (params.status && params.status !== 'all') qs.set('status', params.status);
  if (params.includeDeleted) qs.set('includeDeleted', 'true');
  const res = await fetch(`/api/admin/exams/questions?${qs.toString()}`, { headers: await adminHeaders() });
  return res.json() as Promise<{
    ok: boolean;
    items: QuestionBankRecord[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }>;
}

export async function adminCreateQuestion(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/questions', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminUpdateQuestion(id: string, payload: Record<string, unknown>) {
  const res = await fetch(`/api/admin/exams/questions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminQuestionAction(id: string, action: 'delete' | 'restore' | 'submit-review') {
  const res = await fetch(`/api/admin/exams/questions/${encodeURIComponent(id)}/action`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify({ action }),
  });
  return res.json();
}

export async function adminVerifyQuestion(id: string, payload: {
  status: ExamVerificationStatus;
  answerVerified: boolean;
  explanationVerified: boolean;
  sourceVerified: boolean;
  factualReviewByHuman: boolean;
  reviewerNotes: string;
}) {
  const res = await fetch(`/api/admin/exams/questions/${encodeURIComponent(id)}/verify`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminBatchVerifyQuestions(
  ids: string[],
  status: ExamVerificationStatus,
  factualReviewByHuman: boolean
) {
  const res = await fetch('/api/admin/exams/questions/batch-verify', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify({ ids, status, factualReviewByHuman }),
  });
  return res.json();
}

export async function adminRescoreQuestion(id: string, reason: string) {
  const res = await fetch(`/api/admin/exams/questions/${encodeURIComponent(id)}/rescore`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify({ reason }),
  });
  return res.json();
}

export async function adminImportPreview(payload: {
  format: 'csv' | 'json';
  data: string;
  examCategoryId: string;
  subjectId?: string;
  subjectName?: string;
  targetStatus: 'draft' | 'pending_review';
}): Promise<{
  ok: boolean;
  summary?: { totalRows: number; validCount: number; warningCount: number; duplicateCount: number; errorCount: number };
  preview?: ImportRowValidation[];
  error?: string;
}> {
  const res = await fetch('/api/admin/exams/questions/import-preview', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminImportCommit(payload: {
  format: 'csv' | 'json';
  data: string;
  examCategoryId: string;
  subjectId?: string;
  subjectName?: string;
  targetStatus: 'draft' | 'pending_review';
  includeWarnings?: boolean;
}) {
  const res = await fetch('/api/admin/exams/questions/import-commit', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminGeneratorPreview(config: GeneratorConfig) {
  const res = await fetch('/api/admin/exams/generator/preview', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(config),
  });
  return res.json();
}

export async function adminGeneratorRun(config: GeneratorConfig) {
  const res = await fetch('/api/admin/exams/generator/run', {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(config),
  });
  return res.json();
}

export async function adminCreateExamCategory(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/categories', { method: 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminCategoryAction(id: string, action: 'delete' | 'restore' | 'publish' | 'unpublish') {
  const res = await fetch(`/api/admin/exams/categories/${encodeURIComponent(id)}/action`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify({ action }),
  });
  return res.json();
}

export async function adminCreateSubject(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/subjects', { method: 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminCreateTopic(subjectId: string, payload: Record<string, unknown>) {
  const res = await fetch(`/api/admin/exams/subjects/${encodeURIComponent(subjectId)}/topics`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function adminSavePattern(id: string | null, payload: Record<string, unknown>) {
  const url = id ? `/api/admin/exams/patterns/${encodeURIComponent(id)}` : '/api/admin/exams/patterns';
  const res = await fetch(url, { method: id ? 'PUT' : 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminCreateSeries(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/series', { method: 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminSaveMockTest(id: string | null, payload: Record<string, unknown>) {
  const url = id ? `/api/admin/exams/tests/${encodeURIComponent(id)}` : '/api/admin/exams/tests';
  const res = await fetch(url, { method: id ? 'PUT' : 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminMockTestAction(id: string, action: string, notes?: string) {
  const res = await fetch(`/api/admin/exams/tests/${encodeURIComponent(id)}/action`, {
    method: 'POST',
    headers: await adminHeaders(),
    body: JSON.stringify({ action, notes }),
  });
  return res.json();
}

export async function adminDuplicateMockTest(id: string) {
  const res = await fetch(`/api/admin/exams/tests/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    headers: await adminHeaders(),
  });
  return res.json();
}

export async function adminCreateSchedule(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/schedules', { method: 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminRunDueSchedules() {
  const res = await fetch('/api/admin/exams/schedules/run-due', { method: 'POST', headers: await adminHeaders() });
  return res.json();
}

export async function adminGrantExamEntitlement(payload: Record<string, unknown>) {
  const res = await fetch('/api/admin/exams/entitlements/grant', { method: 'POST', headers: await adminHeaders(), body: JSON.stringify(payload) });
  return res.json();
}

export async function adminFetchExamAnalytics() {
  const res = await fetch('/api/admin/exams/analytics', { headers: await adminHeaders() });
  return res.json() as Promise<{
    ok: boolean;
    analytics: {
      totalCategories: number;
      totalPatterns: number;
      totalQuestions: number;
      verifiedQuestions: number;
      pendingQuestions: number;
      totalTests: number;
      publishedTests: number;
      totalAttempts: number;
      completedAttempts: number;
      completionRate: number;
      averageScore: number;
      difficultyStats: Array<{ difficulty: string; questionCount: number; served: number; accuracyPercent: number }>;
      subjectStats: Array<{ subject: string; questions: number; served: number; correct: number; accuracyPercent: number }>;
    };
  }>;
}
