import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Copy,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  adminCategoryAction,
  adminCreateExamCategory,
  adminCreateSchedule,
  adminCreateSeries,
  adminCreateSubject,
  adminDuplicateMockTest,
  adminFetchExamAnalytics,
  adminFetchExamMeta,
  adminGeneratorPreview,
  adminGeneratorRun,
  adminGrantExamEntitlement,
  adminMockTestAction,
  adminRunDueSchedules,
  adminSaveMockTest,
  adminSavePattern,
  fetchLeaderboard,
} from '../lib/examApi';
import type {
  ExamCategoryRecord,
  ExamEntitlementRecord,
  ExamPatternRecord,
  ExamSubjectRecord,
  ExamTopicRecord,
  GeneratorConfig,
  LeaderboardEntry,
  ManagedMockTestRecord,
  ScheduledPublicationRecord,
  TestSeriesRecord,
  TestType,
} from '../shared/examEngine';

type Tab = 'tests' | 'generator' | 'patterns' | 'categories' | 'schedules' | 'analytics';

const STATUS_CLS: Record<string, string> = {
  draft: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
  pending_review: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
  verified: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200',
  published: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200',
  rejected: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-200',
  skipped_no_questions: 'bg-amber-100 text-amber-900',
  pending: 'bg-blue-100 text-blue-900',
  failed: 'bg-rose-100 text-rose-900',
};

export const AdminMockTestsPanel: React.FC = () => {
  const [tab, setTab] = useState<Tab>('tests');
  const [categories, setCategories] = useState<ExamCategoryRecord[]>([]);
  const [subjects, setSubjects] = useState<ExamSubjectRecord[]>([]);
  const [topics, setTopics] = useState<ExamTopicRecord[]>([]);
  const [patterns, setPatterns] = useState<ExamPatternRecord[]>([]);
  const [series, setSeries] = useState<TestSeriesRecord[]>([]);
  const [tests, setTests] = useState<Array<ManagedMockTestRecord & { questionCount?: number; attemptCount?: number }>>([]);
  const [schedules, setSchedules] = useState<ScheduledPublicationRecord[]>([]);
  const [entitlements, setEntitlements] = useState<ExamEntitlementRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof adminFetchExamAnalytics>>['analytics'] | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  // Forms
  const [newTestTitle, setNewTestTitle] = useState('');
  const [newTestCat, setNewTestCat] = useState('');
  const [newTestType, setNewTestType] = useState<TestType>('full_mock');
  const [newTestFree, setNewTestFree] = useState(true);
  const [newSeriesTitle, setNewSeriesTitle] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newSubjName, setNewSubjName] = useState('');
  const [newSchTestId, setNewSchTestId] = useState('');
  const [newSchTitle, setNewSchTitle] = useState('');
  const [newSchIst, setNewSchIst] = useState('2026-12-23T09:00');
  const [entEmail, setEntEmail] = useState('');
  const [entUid, setEntUid] = useState('');
  const [entTargetId, setEntTargetId] = useState('');

  // Generator config
  const [genCfg, setGenCfg] = useState<GeneratorConfig>({
    examCategoryId: '',
    titlePrefix: 'Verified Mock Test Series',
    testType: 'full_mock',
    numberOfTests: 2,
    questionsPerTest: 5,
    subjectDistribution: {},
    topicDistribution: {},
    difficultyDistribution: { easy: 30, medium: 50, hard: 20 },
    durationMinutes: 15,
    positiveMarks: 1,
    negativeMarks: 0.25,
    isFree: true,
    pricePaise: 0,
    randomizeQuestions: true,
    randomizeOptions: true,
    scheduleCadence: 'none',
    scheduleStartIst: '2026-12-23T09:00',
    initialStatus: 'pending_review',
  });
  const [genResult, setGenResult] = useState<{
    ok?: boolean;
    shortages?: string[];
    availableVerifiedCount?: number;
    repeatedAcrossSeriesCount?: number;
    generated?: Array<{ title: string; questionIds: string[] }>;
  } | null>(null);

  const flash = (kind: 'ok' | 'err', msg: string) => {
    setToast({ kind, msg });
    window.setTimeout(() => setToast(null), 5000);
  };

  const refresh = useCallback(async () => {
    const [meta, an, lb] = await Promise.all([
      adminFetchExamMeta(),
      adminFetchExamAnalytics(),
      fetchLeaderboard(),
    ]);
    setCategories(meta.categories);
    setSubjects(meta.subjects);
    setTopics(meta.topics);
    setPatterns(meta.patterns);
    setSeries(meta.series);
    setTests(meta.tests);
    setSchedules(meta.schedules);
    setEntitlements(meta.entitlements);
    if (an.ok) setAnalytics(an.analytics);
    if (lb.ok) setLeaderboard(lb.leaderboard || []);
    const firstCat = meta.categories.find((c) => !c.deletedAt)?.id || '';
    if (!newTestCat && firstCat) setNewTestCat(firstCat);
    if (!genCfg.examCategoryId && firstCat) setGenCfg((g) => ({ ...g, examCategoryId: firstCat }));
  }, [newTestCat, genCfg.examCategoryId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleGenPreview = async () => {
    const res = await adminGeneratorPreview(genCfg);
    setGenResult(res);
  };

  const handleGenRun = async () => {
    const res = await adminGeneratorRun(genCfg);
    if (!res.ok) {
      setGenResult(res);
      flash('err', res.error || 'Generator could not build tests.');
      return;
    }
    flash('ok', `Generated ${res.createdTests?.length || 0} draft/pending test(s) from verified internal bank.`);
    setGenResult(null);
    setTab('tests');
    await refresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div>
          <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
            CBT Examination Engine & Mock Test Control
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Manage examinations, test series, rule-based auto generator, official exam patterns, Asia/Kolkata scheduling, and real analytics.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} className="inline-flex items-center gap-1.5 border border-[#0B132B]/20 px-3 py-2 text-xs font-medium dark:border-white/20">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {toast && (
        <div className={`border px-4 py-3 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200' : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200'}`}>
          {toast.msg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#0B132B]/10 pb-2 dark:border-white/10">
        {([
          ['tests', 'Tests & Series', Layers],
          ['generator', 'Auto Generator', Sparkles],
          ['patterns', 'Exam Patterns', ShieldCheck],
          ['categories', 'Categories & Subjects', Plus],
          ['schedules', 'Scheduled Publishing', CalendarClock],
          ['analytics', 'Analytics & Leaderboard', BarChart3],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold transition ${
              tab === id
                ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'text-[#64748B] hover:bg-[#0B132B]/5 dark:text-[#94A3B8]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* TAB 1: MOCK TESTS & SERIES */}
      {tab === 'tests' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Create Mock Test</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <input placeholder="Mock test title" value={newTestTitle} onChange={(e) => setNewTestTitle(e.target.value)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <select value={newTestCat} onChange={(e) => setNewTestCat(e.target.value)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                  {categories.filter((c) => !c.deletedAt).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <select value={newTestType} onChange={(e) => setNewTestType(e.target.value as TestType)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                  <option value="full_mock">Full Mock Test</option>
                  <option value="sectional">Sectional Test</option>
                  <option value="daily_quiz">Daily Quiz</option>
                  <option value="current_affairs">Current Affairs Quiz</option>
                  <option value="practice">Practice Test</option>
                  <option value="previous_year">Previous-Year Set</option>
                </select>
                <label className="flex items-center gap-2 px-2"><input type="checkbox" checked={newTestFree} onChange={(e) => setNewTestFree(e.target.checked)} /> Free Access</label>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const res = await adminSaveMockTest(null, { title: newTestTitle, examCategoryId: newTestCat, testType: newTestType, isFree: newTestFree, pricePaise: newTestFree ? 0 : 9900 });
                  if (!res.ok) return flash('err', res.error || 'Could not create test.');
                  setNewTestTitle('');
                  flash('ok', 'Mock test created in Draft. Add verified questions or use Auto Generator.');
                  await refresh();
                }}
                className="bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                Create Draft Test
              </button>
            </div>

            <div className="space-y-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Create Test Series ({series.length})</h3>
              <div className="flex gap-2 text-xs">
                <input placeholder="Series title (e.g. Tripura JRBT Pass 2026)" value={newSeriesTitle} onChange={(e) => setNewSeriesTitle(e.target.value)} className="min-h-[38px] flex-1 border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <button
                  type="button"
                  onClick={async () => {
                    const res = await adminCreateSeries({ title: newSeriesTitle, examCategoryId: newTestCat, accessType: 'premium', pricePaise: 29900 });
                    if (!res.ok) return flash('err', res.error || 'Could not create series.');
                    setNewSeriesTitle('');
                    flash('ok', 'Test series created in Draft.');
                    await refresh();
                  }}
                  className="bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  Add Series
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {series.map((s) => (
                  <span key={s.id} className="border px-2.5 py-1 text-[11px]">{s.title} ({s.accessType})</span>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b bg-[#FAF9F6] text-[#64748B] dark:bg-[#0B132B]">
                <tr>
                  <th className="px-4 py-3">Test Title</th>
                  <th className="px-3 py-3">Category / Type</th>
                  <th className="px-3 py-3">Questions</th>
                  <th className="px-3 py-3">Access</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                {tests.map((t) => (
                  <tr key={t.id} className={t.deletedAt ? 'opacity-50' : ''}>
                    <td className="px-4 py-3 font-medium text-[#0B132B] dark:text-[#FAF9F6]">
                      <div>{t.title}</div>
                      <div className="text-[10px] text-[#64748B]">{t.durationMinutes}m · +{t.marksPerQuestion}/-{t.negativeMarks} · {t.attemptCount || 0} attempts</div>
                    </td>
                    <td className="px-3 py-3">
                      <div>{t.examCategoryName}</div>
                      <div className="text-[10px] text-[#64748B]">{t.testType.replace('_', ' ')}</div>
                    </td>
                    <td className="px-3 py-3 font-mono">{t.questionCount ?? t.questionRefs.length}</td>
                    <td className="px-3 py-3">{t.isFree ? 'Free' : `₹${(t.pricePaise / 100).toFixed(0)}`}</td>
                    <td className="px-3 py-3">
                      <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLS[t.verificationStatus] || ''}`}>
                        {t.deletedAt ? 'Deleted' : t.verificationStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1">
                        {!t.deletedAt && t.verificationStatus !== 'verified' && t.verificationStatus !== 'published' && (
                          <button type="button" onClick={async () => { const r = await adminMockTestAction(t.id, 'verify'); flash(r.ok ? 'ok' : 'err', r.ok ? 'Test verified.' : r.error); await refresh(); }} className="bg-blue-700 px-2 py-1 text-[10px] font-semibold text-white">Verify</button>
                        )}
                        {!t.deletedAt && t.verificationStatus === 'verified' && (
                          <button type="button" onClick={async () => { const r = await adminMockTestAction(t.id, 'publish'); flash(r.ok ? 'ok' : 'err', r.ok ? 'Test published live.' : r.error); await refresh(); }} className="bg-emerald-700 px-2 py-1 text-[10px] font-semibold text-white">Publish</button>
                        )}
                        {!t.deletedAt && t.verificationStatus === 'published' && (
                          <button type="button" onClick={async () => { await adminMockTestAction(t.id, 'unpublish'); await refresh(); }} className="border px-2 py-1 text-[10px]">Unpublish</button>
                        )}
                        <button type="button" title="Duplicate" onClick={async () => { await adminDuplicateMockTest(t.id); await refresh(); }} className="border p-1"><Copy className="h-3.5 w-3.5" /></button>
                        <button
                          type="button"
                          title={t.deletedAt ? 'Restore' : 'Delete'}
                          onClick={async () => { await adminMockTestAction(t.id, t.deletedAt ? 'restore' : 'delete'); await refresh(); }}
                          className="border p-1 text-rose-700 dark:text-rose-300"
                        >
                          {t.deletedAt ? <RotateCcw className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: RULE-BASED AUTOMATIC MOCK TEST GENERATOR */}
      {tab === 'generator' && (
        <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
          <div>
            <h3 className="font-semibold text-sm text-[#0B132B] dark:text-[#FAF9F6]">
              Rule-Based Automatic Mock Test Generator (Zero AI / Paid API Required)
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Draws exclusively from verified/published internal questions, prevents duplicates within a test, minimizes repeats across the series, and reports exact shortages without inventing content.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <label className="space-y-1"><span>Exam Category</span>
              <select value={genCfg.examCategoryId} onChange={(e) => setGenCfg({ ...genCfg, examCategoryId: e.target.value })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <option value="all">All Verified Categories</option>
                {categories.filter((c) => !c.deletedAt).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="space-y-1"><span>Series Title Prefix</span>
              <input value={genCfg.titlePrefix} onChange={(e) => setGenCfg({ ...genCfg, titlePrefix: e.target.value })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Test Type</span>
              <select value={genCfg.testType} onChange={(e) => setGenCfg({ ...genCfg, testType: e.target.value as TestType })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <option value="full_mock">Full Mock</option>
                <option value="daily_quiz">Daily Quiz</option>
                <option value="sectional">Sectional</option>
                <option value="practice">Practice</option>
              </select>
            </label>
            <label className="space-y-1"><span>Number of Tests</span>
              <input type="number" min={1} max={20} value={genCfg.numberOfTests} onChange={(e) => setGenCfg({ ...genCfg, numberOfTests: Number(e.target.value) })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Questions per Test</span>
              <input type="number" min={1} max={200} value={genCfg.questionsPerTest} onChange={(e) => setGenCfg({ ...genCfg, questionsPerTest: Number(e.target.value) })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Duration (minutes)</span>
              <input type="number" min={5} max={240} value={genCfg.durationMinutes} onChange={(e) => setGenCfg({ ...genCfg, durationMinutes: Number(e.target.value) })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Easy %</span>
              <input type="number" value={genCfg.difficultyDistribution.easy} onChange={(e) => setGenCfg({ ...genCfg, difficultyDistribution: { ...genCfg.difficultyDistribution, easy: Number(e.target.value) } })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Medium %</span>
              <input type="number" value={genCfg.difficultyDistribution.medium} onChange={(e) => setGenCfg({ ...genCfg, difficultyDistribution: { ...genCfg.difficultyDistribution, medium: Number(e.target.value) } })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
            <label className="space-y-1"><span>Hard %</span>
              <input type="number" value={genCfg.difficultyDistribution.hard} onChange={(e) => setGenCfg({ ...genCfg, difficultyDistribution: { ...genCfg.difficultyDistribution, hard: Number(e.target.value) } })} className="min-h-[38px] w-full border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2"><input type="checkbox" checked={genCfg.randomizeQuestions} onChange={(e) => setGenCfg({ ...genCfg, randomizeQuestions: e.target.checked })} /> Randomize Questions</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={genCfg.randomizeOptions} onChange={(e) => setGenCfg({ ...genCfg, randomizeOptions: e.target.checked })} /> Randomize Options</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={genCfg.isFree} onChange={(e) => setGenCfg({ ...genCfg, isFree: e.target.checked })} /> Free Access</label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleGenPreview} className="border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold">Preview Coverage & Shortages</button>
            <button type="button" onClick={handleGenRun} className="inline-flex items-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
              <Sparkles className="h-3.5 w-3.5" /> Generate as Pending Review
            </button>
          </div>
          {genResult && (
            <div className={`border p-4 text-xs space-y-2 ${genResult.ok ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30' : 'border-amber-300 bg-amber-50 dark:bg-amber-950/30'}`}>
              <div className="font-semibold">
                {genResult.ok ? 'Ready to generate' : 'Shortage reported — no questions were invented'}: {genResult.availableVerifiedCount} verified questions available
                {genResult.repeatedAcrossSeriesCount ? ` (${genResult.repeatedAcrossSeriesCount} repeated across series)` : ''}.
              </div>
              {genResult.shortages && genResult.shortages.length > 0 && (
                <ul className="list-disc pl-5 text-amber-900 dark:text-amber-200">
                  {genResult.shortages.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              )}
              {genResult.generated && genResult.generated.map((g, i) => (
                <div key={i} className="font-mono text-[11px]">{g.title}: {g.questionIds.length} verified questions</div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXAM PATTERNS */}
      {tab === 'patterns' && (
        <div className="space-y-4">
          <div className="border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Starting templates (RRB NTPC, SSC, IBPS, Tripura JRBT, Tripura TET, Tripura Police) are intentionally saved as Draft. Always enter the official notification reference and effective date before verifying.
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {patterns.map((p) => (
              <div key={p.id} className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833] space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{p.name}</div>
                    <div className="text-[11px] text-[#64748B]">{p.examBody} · {p.totalQuestions} Q · {p.maxMarks} marks · {p.durationMinutes} min</div>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLS[p.verificationStatus]}`}>{p.verificationStatus}</span>
                </div>
                <div className="text-[11px] text-[#64748B]">Source: {p.officialSourceReference || 'Not verified'}</div>
                <div className="flex flex-wrap gap-1.5">
                  {p.sections.map((s) => (
                    <span key={s.id} className="border px-2 py-0.5 text-[10px]">{s.name}: {s.questionCount}Q</span>
                  ))}
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const ref = p.officialSourceReference.includes('Pending')
                        ? 'Official Notification Ref — Verified by Admin'
                        : p.officialSourceReference;
                      const res = await adminSavePattern(p.id, { ...p, officialSourceReference: ref, officialEffectiveDate: new Date().toISOString().slice(0, 10), verificationStatus: 'verified' });
                      flash(res.ok ? 'ok' : 'err', res.ok ? `Verified pattern "${p.name}".` : res.error);
                      await refresh();
                    }}
                    className="border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-semibold text-[#8C6D14] dark:text-[#D4AF37]"
                  >
                    Mark Verified
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CATEGORIES, SUBJECTS & TOPICS */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Exam Categories ({categories.length})</h3>
            <div className="flex gap-2 text-xs">
              <input placeholder="New exam category name..." value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="flex-1 border px-2.5 py-2 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <button type="button" onClick={async () => {
                const res = await adminCreateExamCategory({ name: newCatName });
                if (!res.ok) return flash('err', res.error);
                setNewCatName('');
                await refresh();
              }} className="bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">Add</button>
            </div>
            <div className="divide-y text-xs">
              {categories.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2">
                  <span className={c.deletedAt ? 'line-through opacity-50' : 'font-medium'}>{c.name}</span>
                  <button type="button" onClick={async () => { await adminCategoryAction(c.id, c.deletedAt ? 'restore' : 'delete'); await refresh(); }} className="text-[11px] text-rose-700 dark:text-rose-300">
                    {c.deletedAt ? 'Restore' : 'Delete'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Subjects ({subjects.length}) & Topics ({topics.length})</h3>
            <div className="flex gap-2 text-xs">
              <input placeholder="New subject name..." value={newSubjName} onChange={(e) => setNewSubjName(e.target.value)} className="flex-1 border px-2.5 py-2 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <button type="button" onClick={async () => {
                const res = await adminCreateSubject({ name: newSubjName, examCategoryId: newTestCat || categories[0]?.id });
                if (!res.ok) return flash('err', res.error);
                setNewSubjName('');
                await refresh();
              }} className="bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">Add</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {subjects.map((s) => (
                <span key={s.id} className="border px-2.5 py-1 text-[11px]">{s.name}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SCHEDULED PUBLISHING (Asia/Kolkata) */}
      {tab === 'schedules' && (
        <div className="space-y-4">
          <div className="space-y-3 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Schedule Publication (Timezone: Asia/Kolkata / IST)</h3>
              <button type="button" onClick={async () => {
                const res = await adminRunDueSchedules();
                flash('ok', `Scheduler executed ${res.executed} due job(s): ${res.published} published, ${res.skipped} skipped.`);
                await refresh();
              }} className="inline-flex items-center gap-1.5 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">
                <Play className="h-3.5 w-3.5" /> Run Due Jobs Now
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4 text-xs">
              <select value={newSchTestId} onChange={(e) => setNewSchTestId(e.target.value)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <option value="">Select mock test…</option>
                {tests.filter((t) => !t.deletedAt).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
              <input placeholder="Schedule label" value={newSchTitle} onChange={(e) => setNewSchTitle(e.target.value)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input type="datetime-local" value={newSchIst} onChange={(e) => setNewSchIst(e.target.value)} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <button type="button" onClick={async () => {
                const res = await adminCreateSchedule({ mockTestId: newSchTestId, title: newSchTitle || 'Scheduled Daily Quiz', scheduledForIst: newSchIst, scheduleType: 'daily_quiz' });
                if (!res.ok) return flash('err', res.error);
                flash('ok', res.deduplicated ? 'Duplicate schedule ignored (idempotent).' : 'Schedule created in Asia/Kolkata timezone.');
                await refresh();
              }} className="bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">Add Schedule</button>
            </div>
          </div>

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b bg-[#FAF9F6] dark:bg-[#0B132B]">
                <tr><th className="px-4 py-2.5">Title</th><th className="px-3 py-2.5">Scheduled (IST)</th><th className="px-3 py-2.5">Status</th><th className="px-4 py-2.5">Message</th></tr>
              </thead>
              <tbody className="divide-y">
                {schedules.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-[#64748B]">No scheduled publications yet.</td></tr>
                ) : schedules.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium">{s.title}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">{s.scheduledForIst}</td>
                    <td className="px-3 py-2.5"><span className={`px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_CLS[s.status] || ''}`}>{s.status}</span></td>
                    <td className="px-4 py-2.5 text-[#64748B]">{s.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: REAL ANALYTICS, LEADERBOARD & ENTITLEMENTS */}
      {tab === 'analytics' && (
        <div className="space-y-5">
          {analytics && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {[
                ['Questions', analytics.totalQuestions],
                ['Verified', analytics.verifiedQuestions],
                ['Published Tests', analytics.publishedTests],
                ['Attempts', analytics.totalAttempts],
                ['Completion %', `${analytics.completionRate}%`],
                ['Avg Score', analytics.averageScore],
              ].map(([label, val]) => (
                <div key={String(label)} className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
                  <div className="text-[11px] text-[#64748B]">{label}</div>
                  <div className="mt-1 font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#D4AF37]">{val}</div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Real Leaderboard (Anonymized)</h3>
              {leaderboard.length === 0 ? (
                <p className="text-xs text-[#64748B]">No completed attempts yet. Fake ranks are never generated.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead><tr className="border-b text-[#64748B]"><th className="py-1.5">#</th><th>Aspirant</th><th>Marks</th><th>Acc %</th><th>%ile</th></tr></thead>
                  <tbody className="divide-y">
                    {leaderboard.slice(0, 10).map((e) => (
                      <tr key={`${e.anonymizedId}-${e.submittedAt}`}>
                        <td className="py-1.5 font-mono">{e.rank}</td>
                        <td>{e.displayName}</td>
                        <td className="font-mono">{e.obtainedMarks}/{e.totalMarks}</td>
                        <td>{e.accuracyPercent}%</td>
                        <td>{e.percentile}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Manual Authorized Test Access ({entitlements.length})</h3>
              <p className="text-[11px] text-[#64748B]">Idempotent entitlement grant for verified orders or support access. Does not simulate payment capture.</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                <input placeholder="User ID" value={entUid} onChange={(e) => setEntUid(e.target.value)} className="border px-2 py-1.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <input placeholder="Email" value={entEmail} onChange={(e) => setEntEmail(e.target.value)} className="border px-2 py-1.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <select value={entTargetId} onChange={(e) => setEntTargetId(e.target.value)} className="border px-2 py-1.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                  <option value="">Select Test…</option>
                  {tests.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
              <button type="button" onClick={async () => {
                const res = await adminGrantExamEntitlement({ orderId: `ADMIN-${Date.now()}`, userId: entUid, userEmail: entEmail, targetType: 'mock_test', targetId: entTargetId });
                flash(res.ok ? 'ok' : 'err', res.ok ? 'Authorized entitlement granted.' : res.error);
                await refresh();
              }} className="inline-flex items-center gap-1.5 bg-[#0B132B] px-3 py-1.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
                <CheckCircle2 className="h-3.5 w-3.5" /> Grant Access
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
