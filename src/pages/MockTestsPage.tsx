import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Bookmark,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Trophy,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AppLink } from '../components/AppLink';
import {
  fetchAttemptState,
  fetchAttemptResult,
  fetchExamTest,
  fetchExamCatalog,
  fetchLeaderboard,
  saveAttemptResponse,
  startOrResumeAttempt,
  submitAttempt,
  toggleSavedQuestion,
  type ActiveAttemptPayload,
  type PublicExamTestMeta,
  type ReviewItem,
} from '../lib/examApi';
import type {
  ExamResultRecord,
  LeaderboardEntry,
  QuestionPaletteStatus,
} from '../shared/examEngine';

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const PALETTE_COLORS: Record<QuestionPaletteStatus, string> = {
  not_visited: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
  unanswered: 'bg-rose-600 text-white',
  answered: 'bg-emerald-600 text-white',
  marked_review: 'bg-purple-600 text-white',
  answered_review: 'bg-indigo-600 text-white ring-2 ring-emerald-400',
};

export const MockTestsPage: React.FC = () => {
  const [tests, setTests] = useState<PublicExamTestMeta[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [selectedCat, setSelectedCat] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([fetchExamCatalog(), fetchLeaderboard()])
      .then(([cat, lb]) => {
        if (!active) return;
        if (cat.ok) {
          setTests(cat.tests || []);
          setCategories(cat.categories || []);
        }
        if (lb.ok) setLeaderboard(lb.leaderboard || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(
    () => (selectedCat === 'all' ? tests : tests.filter((t) => t.examCategoryId === selectedCat)),
    [tests, selectedCat]
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="space-y-3 border-b border-[#0B132B]/10 pb-8 dark:border-white/10">
        <p className="text-xs font-medium uppercase tracking-[0.14em] text-[#8C6D14] dark:text-[#D4AF37]">
          NETDigital Examination Engine
        </p>
        <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] sm:text-4xl dark:text-[#FAF9F6]">
          Computer-Based Mock Tests & Daily Quizzes
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-[#64748B] dark:text-[#B0BBD0]">
          Real server-timed CBT examinations with automatic refresh recovery, negative marking accuracy, answer explanations, and real anonymized rankings.
        </p>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCat('all')}
          className={`px-3.5 py-2 text-xs font-semibold ${selectedCat === 'all' ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15 dark:border-white/15'}`}
        >
          All Exams ({tests.length})
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedCat(c.id)}
            className={`px-3.5 py-2 text-xs font-semibold ${selectedCat === c.id ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border border-[#0B132B]/15 dark:border-white/15'}`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-[#64748B]">Loading examinations…</div>
      ) : filtered.length === 0 ? (
        <div className="border border-[#0B132B]/10 bg-white p-10 text-center text-sm text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
          No published mock tests found in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((t) => (
            <div key={t.id} className="flex flex-col justify-between border border-[#0B132B]/12 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#0E1833]">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">{t.examCategoryName}</span>
                  <span className={t.isFree ? 'text-emerald-700 font-semibold dark:text-emerald-300' : 'text-amber-700 font-semibold dark:text-amber-300'}>
                    {t.isFree ? 'FREE' : `₹${(t.pricePaise / 100).toFixed(0)}`}
                  </span>
                </div>
                <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{t.title}</h2>
                <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8] line-clamp-3">{t.description}</p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-medium text-[#0B132B] dark:text-[#CBD5E1]">
                  <span>{t.questionCount} Questions</span>
                  <span>{t.durationMinutes} min</span>
                  <span>+{t.marksPerQuestion} / -{t.negativeMarks}</span>
                </div>
              </div>
              <div className="mt-5 pt-4 border-t border-[#0B132B]/10 dark:border-white/10">
                <AppLink
                  to={{ page: 'mock-test', slug: t.slug }}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 bg-[#0B132B] text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  {!t.isFree && <Lock className="h-3.5 w-3.5" />}
                  <span>Open Examination</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </AppLink>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Real Anonymized Leaderboard */}
      <div className="border border-[#0B132B]/10 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833] space-y-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-[#D4AF37]" />
          <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Live Ranking Leaderboard</h2>
        </div>
        {leaderboard.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            No completed examination attempts yet. Rankings and percentiles appear here solely from real verified attempts.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b text-[#64748B]">
                <tr><th className="py-2">Rank</th><th>Aspirant</th><th>Exam</th><th>Score</th><th>Accuracy</th><th>Time</th><th>Percentile</th></tr>
              </thead>
              <tbody className="divide-y">
                {leaderboard.slice(0, 15).map((e) => (
                  <tr key={`${e.anonymizedId}-${e.submittedAt}`}>
                    <td className="py-2 font-mono font-semibold">#{e.rank}</td>
                    <td>{e.displayName}</td>
                    <td className="text-[#64748B]">{e.mockTestTitle}</td>
                    <td className="font-mono">{e.obtainedMarks} / {e.totalMarks}</td>
                    <td>{e.accuracyPercent}%</td>
                    <td className="font-mono">{formatClock(e.completionTimeSeconds)}</td>
                    <td className="font-semibold text-[#8C6D14] dark:text-[#D4AF37]">{e.percentile}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export const MockTestRunnerPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { session } = useStore();
  const userIdentity = useMemo(() => {
    if (session) {
      return {
        userId: session.isDemoSession ? 'demo-customer-01' : session.uid,
        userEmail: session.email,
        displayName: session.displayName || 'Aspirant',
      };
    }
    return {
      userId: 'guest-aspirant',
      userEmail: 'guest@netoday.in',
      displayName: 'Guest',
    };
  }, [session]);

  const [phase, setPhase] = useState<'loading' | 'instructions' | 'exam' | 'result' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [testMeta, setTestMeta] = useState<PublicExamTestMeta | null>(null);
  const [attempt, setAttempt] = useState<ActiveAttemptPayload | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [networkOffline, setNetworkOffline] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [result, setResult] = useState<ExamResultRecord | null>(null);
  const [rankInfo, setRankInfo] = useState<{ rank: number; percentile: number; totalAttempts: number } | null>(null);
  const [review, setReview] = useState<ReviewItem[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [responses, setResponses] = useState<Record<string, {
    selectedOptionIndices: number[];
    numericalResponse?: number | null;
    status: QuestionPaletteStatus;
  }>>({});
  const autoSubmitFired = useRef(false);
  const saveQueue=useRef<Promise<void>>(Promise.resolve());
  const responseRef=useRef<typeof responses>({});
  const navigating=useRef(false);
  const unsaved=useRef(new Map<string,{selectedOptionIndices:number[];numericalResponse?:number|null;status:QuestionPaletteStatus}>());
  const submitting=useRef(false);
  const deadline=useRef(0);
  const preview=new URLSearchParams(window.location.search).get('preview')==='1';
  const attemptKey=(id:string)=>'nd_att_'+(preview?'preview_':'')+id;

  // Load test instructions (and check if an active session already exists)
  useEffect(() => {
    let active = true;
    setPhase('loading');
    fetchExamTest(slug)
      .then(async (res) => {
        if (!active) return;
        if (!res.ok || !res.test) {
          setErrorMsg(res.error || 'Examination not found.');
          setPhase('error');
          return;
        }
        setTestMeta(res.test);
        // Check sessionStorage attempt pointer strictly for fast resume lookup (server remains source of truth!)
        const savedAttId = window.sessionStorage.getItem(attemptKey(res.test.id));
        if (savedAttId) {
          const attRes = await fetchAttemptState(savedAttId, userIdentity);
          if (active && attRes.ok && attRes.attempt?.status === 'active') {
            hydrateActiveAttempt(attRes.attempt);
            return;
          }
          if(active&&attRes.ok&&attRes.attempt?.resultAvailable){const rr=await fetchAttemptResult(savedAttId,userIdentity);if(active&&rr.ok&&rr.result){setResult(rr.result);setRankInfo(rr.rankInfo||null);setReview(rr.review||[]);setPhase('result');return;}}
        }
        setPhase('instructions');
      })
      .catch(() => {
        if (active) {
          setErrorMsg('Unable to reach examination server.');
          setPhase('error');
        }
      });
    return () => {
      active = false;
    };
  }, [slug, userIdentity.userId, preview]);

  const hydrateActiveAttempt = (att: ActiveAttemptPayload) => {
    setAttempt(att);
    setRemainingSec(att.remainingSeconds);
    deadline.current=performance.now()+att.remainingSeconds*1000;
    unsaved.current.clear();
    saveQueue.current=Promise.resolve();
    const map: typeof responses = {};
    for (const q of att.questions) {
      const existing = att.responses[q.questionId];
      map[q.questionId] = existing
        ? {
            selectedOptionIndices: existing.selectedOptionIndices || [],
            numericalResponse: existing.numericalResponse ?? null,
            status: existing.status,
          }
        : { selectedOptionIndices: [], numericalResponse: null, status: 'not_visited' };
    }
    if (att.questions[0] && map[att.questions[0].questionId].status === 'not_visited') {
      map[att.questions[0].questionId].status = 'unanswered';
    }
    responseRef.current=map;
    setResponses(map);
    setCurrentIdx(0);
    autoSubmitFired.current = false;
    window.sessionStorage.setItem(attemptKey(att.mockTestId), att.id);
    setPhase('exam');
  };

  const handleStartExam = async () => {
    if (!testMeta) return;
    setPhase('loading');
    try {
    const res = await startOrResumeAttempt({
      mockTestId: testMeta.id,
      userId: userIdentity.userId,
      userEmail: userIdentity.userEmail,
      displayName: userIdentity.displayName,
    });
    if (!res.ok || !res.attempt) {
      setErrorMsg(res.error || 'Could not start examination.');
      setPhase('error');
      return;
    }
    hydrateActiveAttempt(res.attempt);
    } catch {setErrorMsg('Could not connect. Please try again.');setPhase('error');}
  };

  const persistResponse = useCallback(async(qId:string,next:{selectedOptionIndices:number[];numericalResponse?:number|null;status:QuestionPaletteStatus})=>{
    if(!attempt||submitting.current||performance.now()>=deadline.current)return false;
    responseRef.current={...responseRef.current,[qId]:next};setResponses(responseRef.current);unsaved.current.set(qId,next);
    const job=async()=>{try{const res=await saveAttemptResponse(attempt.id,userIdentity,{questionId:qId,...next});if(!res.ok)throw Error(res.error||'Save failed');if(unsaved.current.get(qId)===next)unsaved.current.delete(qId);setNetworkOffline(unsaved.current.size>0);}catch{setNetworkOffline(true);}};
    saveQueue.current=saveQueue.current.then(job,job);await saveQueue.current;return !unsaved.current.has(qId);
  },[attempt,userIdentity]);
  const handleFinalSubmit=useCallback(async()=>{
    if(!attempt||submitting.current)return;submitting.current=true;setConfirmSubmit(false);setErrorMsg('');
    try{
      await saveQueue.current;
      if(performance.now()<deadline.current){for(const [qId,next] of unsaved.current){const res=await saveAttemptResponse(attempt.id,userIdentity,{questionId:qId,...next});if(!res.ok){if(res.remainingSeconds===0)break;throw Error(res.error||'Answers not synced. Please retry.');}unsaved.current.delete(qId);}}
      const res=await submitAttempt(attempt.id,userIdentity);if(!res.ok||!res.result)throw Error(res.error||'Submission failed. Please retry.');
      window.sessionStorage.removeItem(attemptKey(attempt.mockTestId));setResult(res.result);setRankInfo(res.rankInfo||null);setReview(res.review||[]);setPhase('result');
    }catch(e){setErrorMsg(e instanceof Error?e.message:'Submission failed. Please retry.');setNetworkOffline(true);}finally{submitting.current=false;}
  },[attempt,userIdentity,preview]);

  // Server-authoritative countdown ticker (always derived from attempt.expiresAt!)
  useEffect(() => {
    if (phase !== 'exam' || !attempt) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0 && !autoSubmitFired.current) {
        autoSubmitFired.current = true;
        void handleFinalSubmit();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, attempt, handleFinalSubmit]);

  useEffect(()=>{if(phase!=='exam')return;const before=(event:BeforeUnloadEvent)=>{if(unsaved.current.size){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[phase]);
  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setFullscreen(true);
      } else {
        await document.exitFullscreen();
        setFullscreen(false);
      }
    } catch {
      // Browser may block fullscreen
    }
  };

  if (phase === 'loading') {
    return <div className="mx-auto max-w-4xl px-4 py-24 text-center text-sm text-[#64748B]">Synchronizing with examination server…</div>;
  }

  if (phase === 'error') {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
        <h1 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Unable to Open Examination</h1>
        <p className="text-sm text-[#64748B]">{errorMsg}</p>
        <AppLink to={{ page: 'mock-tests' }} className="inline-block bg-[#0B132B] px-6 py-2.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
          Back to Mock Tests
        </AppLink>
      </div>
    );
  }

  if (phase === 'instructions' && testMeta) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 space-y-6">
        <AppLink to={{ page: 'mock-tests' }} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#FAF9F6]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to All Mock Tests
        </AppLink>
        <div className="border border-[#0B132B]/15 bg-white p-8 dark:border-white/10 dark:bg-[#0E1833] space-y-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">{testMeta.examCategoryName}</p>
            <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{testMeta.title}</h1>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">{testMeta.description}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 border-y border-[#0B132B]/10 py-4 text-xs dark:border-white/10">
            <div><span className="text-[#64748B] block">Questions</span><strong className="text-base">{testMeta.questionCount}</strong></div>
            <div><span className="text-[#64748B] block">Duration</span><strong className="text-base">{testMeta.durationMinutes} min</strong></div>
            <div><span className="text-[#64748B] block">Marking</span><strong className="text-base">+{testMeta.marksPerQuestion} / -{testMeta.negativeMarks}</strong></div>
            <div><span className="text-[#64748B] block">Access</span><strong className="text-base">{testMeta.isFree ? 'Free' : `₹${(testMeta.pricePaise / 100).toFixed(0)}`}</strong></div>
          </div>
          <div className="space-y-2 text-xs text-[#334155] dark:text-[#CBD5E1]">
            <h2 className="font-semibold text-sm text-[#0B132B] dark:text-[#FAF9F6]">Examination Instructions</h2>
            <p>{testMeta.instructions}</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Timer runs strictly on the server and automatically submits when time expires.</li>
              <li>Refreshing the browser safely restores your active session and saved answers.</li>
              <li>Correct answers and explanations remain hidden on the server until submission/release.</li>
              <li>Optional fullscreen mode helps focus, though browser controls cannot completely prevent external cheating.</li>
            </ul>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button type="button" onClick={handleStartExam} className="inline-flex min-h-[46px] items-center gap-2 bg-[#0B132B] px-8 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]">
              <ShieldCheck className="h-4 w-4" /> I Agree & Start Examination
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (phase === 'exam' && attempt) {
    const questions = attempt.questions;
    const currentQ = questions[currentIdx];
    const currentResp = responses[currentQ.questionId] || { selectedOptionIndices: [], numericalResponse: null, status: 'unanswered' as QuestionPaletteStatus };
    const sections = Array.from(new Set(questions.map((q) => q.subjectName)));

    const goToQuestion = (idx: number) => {
      if (idx < 0 || idx >= questions.length) return;
      const targetQ = questions[idx];
      setCurrentIdx(idx);
      const existing = responseRef.current[targetQ.questionId];
      if (!existing || existing.status === 'not_visited') {
        void persistResponse(targetQ.questionId, { selectedOptionIndices: [], numericalResponse: null, status: 'unanswered' });
      }
    };

    const hasAnswer =
      currentQ.questionType === 'numerical'
        ? currentResp.numericalResponse !== undefined && currentResp.numericalResponse !== null
        : currentResp.selectedOptionIndices.length > 0;

    return (
      <div className="min-h-[85vh] bg-[#F1F5F9] dark:bg-[#070D1D]">
        {/* Top CBT Bar */}
        <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-[#0B132B]/15 bg-[#0B132B] px-4 py-3 text-[#FAF9F6]">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{testMeta?.title || 'CBT Examination'}</div>
            <div className="text-[11px] text-[#CBD5E1]">Question {currentIdx + 1} of {questions.length} · +{currentQ.positiveMarks} / -{currentQ.negativeMarks}</div>
          </div>
          <div className="flex items-center gap-3">
            {networkOffline && (
              <span className="inline-flex items-center gap-1 bg-rose-700 px-2 py-1 text-[10px] font-semibold">
                <WifiOff className="h-3 w-3" /> Answers not synced
              </span>
            )}
            <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-mono text-sm font-bold ${remainingSec < 120 ? 'bg-rose-600 text-white' : 'bg-[#D4AF37] text-[#0B132B]'}`}>
              <Clock className="h-4 w-4" /> {formatClock(remainingSec)}
            </div>
            <button type="button" onClick={toggleFullscreen} title="Toggle Fullscreen" className="hidden sm:inline-flex border border-white/25 p-1.5">
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {errorMsg&&<p role="alert" className="bg-rose-100 px-4 py-2 text-sm text-rose-900">{errorMsg}</p>}
        {/* Subject Tabs */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#0B132B]/10 bg-white px-4 py-2 dark:border-white/10 dark:bg-[#0E1833]">
          {sections.map((sec) => {
            const firstIdx = questions.findIndex((q) => q.subjectName === sec);
            return (
              <button
                key={sec}
                type="button"
                onClick={() => goToQuestion(firstIdx)}
                className={`whitespace-nowrap px-3 py-1.5 text-xs font-semibold ${currentQ.subjectName === sec ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'text-[#64748B] hover:bg-slate-100 dark:hover:bg-white/10'}`}
              >
                {sec}
              </button>
            );
          })}
        </div>

        {/* Main CBT Grid */}
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-4 p-4 lg:grid-cols-12">
          <div className="lg:col-span-8 flex flex-col justify-between border border-[#0B132B]/12 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833] space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-[#64748B]">
                <span className="font-mono font-semibold text-[#0B132B] dark:text-[#D4AF37]">{currentQ.questionCode} · {currentQ.questionType.replace('_', ' ')}</span>
                <span className="capitalize">{currentQ.difficulty}</span>
              </div>

              {currentQ.passageText && (
                <div className="border-l-4 border-[#D4AF37] bg-[#FAF9F6] p-4 text-xs leading-relaxed dark:bg-[#0B132B]">
                  {currentQ.passageText}
                </div>
              )}

              <div className="text-base font-medium leading-relaxed text-[#0B132B] dark:text-[#FAF9F6]">
                Q{currentIdx + 1}. {currentQ.questionText}
              </div>

              {currentQ.questionImageUrl && (
                <img src={currentQ.questionImageUrl} alt="Question visual" className="max-h-72 border object-contain" />
              )}

              {currentQ.questionType === 'numerical' ? (
                <input
                  type="number"
                  step="any"
                  value={currentResp.numericalResponse ?? ''}
                  onChange={(e) => {
                    const val = e.target.value === '' ? null : Number(e.target.value);
                    void persistResponse(currentQ.questionId, {
                      selectedOptionIndices: [],
                      numericalResponse: val,
                      status: val !== null ? 'answered' : 'unanswered',
                    });
                  }}
                  placeholder="Enter numerical value…"
                  className="min-h-[44px] w-full max-w-xs border border-[#0B132B]/30 px-3 text-sm bg-[#FAF9F6] dark:bg-[#0B132B]"
                />
              ) : (
                <div className="space-y-2.5">
                  {currentQ.options.map((opt) => {
                    const selected = currentResp.selectedOptionIndices.includes(opt.index);
                    return (
                      <button
                        key={opt.index}
                        type="button"
                        onClick={() => {
                          const nextIndices =
                            currentQ.questionType === 'multiple_mcq'
                              ? selected
                                ? currentResp.selectedOptionIndices.filter((i) => i !== opt.index)
                                : [...currentResp.selectedOptionIndices, opt.index]
                              : [opt.index];
                          void persistResponse(currentQ.questionId, {
                            selectedOptionIndices: nextIndices,
                            numericalResponse: null,
                            status: nextIndices.length > 0 ? 'answered' : 'unanswered',
                          });
                        }}
                        className={`flex w-full items-center gap-3 border p-3.5 text-left text-sm transition ${
                          selected
                            ? 'border-[#0B132B] bg-[#0B132B]/5 font-medium dark:border-[#D4AF37] dark:bg-[#D4AF37]/15'
                            : 'border-[#0B132B]/15 hover:bg-slate-50 dark:border-white/15 dark:hover:bg-white/5'
                        }`}
                      >
                        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center font-mono text-xs font-semibold ${selected ? 'bg-[#0B132B] text-white dark:bg-[#D4AF37] dark:text-[#0B132B]' : 'border'}`}>
                          {String.fromCharCode(65 + opt.index)}
                        </span>
                        <span>{opt.text}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if(navigating.current)return;navigating.current=true;
                    try{const latest=responseRef.current[currentQ.questionId]||currentResp;const answered=latest.selectedOptionIndices.length>0||latest.numericalResponse!=null;
                    if(await persistResponse(currentQ.questionId,{...latest,status:answered?'answered_review':'marked_review'}))goToQuestion(Math.min(questions.length-1,currentIdx+1));}finally{navigating.current=false;}
                  }}
                  className="inline-flex items-center gap-1 border border-purple-500 px-3 py-2 text-xs font-semibold text-purple-800 dark:text-purple-200"
                >
                  <Flag className="h-3.5 w-3.5" /> {hasAnswer ? 'Save & Mark Review' : 'Mark for Review'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void persistResponse(currentQ.questionId, {
                      selectedOptionIndices: [],
                      numericalResponse: null,
                      status: 'unanswered',
                    })
                  }
                  className="inline-flex items-center gap-1 border px-3 py-2 text-xs font-medium"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Clear
                </button>
              </div>
              <div className="flex gap-2">
                {attempt.markingSnapshot.allowBackNavigation && (
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => goToQuestion(currentIdx - 1)}
                    className="inline-flex items-center gap-1 border px-3 py-2 text-xs font-semibold disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if(navigating.current)return;navigating.current=true;
                    try{const latest=responseRef.current[currentQ.questionId]||currentResp;const answered=latest.selectedOptionIndices.length>0||latest.numericalResponse!=null;
                    if(await persistResponse(currentQ.questionId,{...latest,status:answered?'answered':'unanswered'})&&currentIdx<questions.length-1)goToQuestion(currentIdx+1);}finally{navigating.current=false;}
                  }}
                  className="inline-flex items-center gap-1 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
                >
                  <span>Save & Next</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Question Palette */}
          <div className="lg:col-span-4 border border-[#0B132B]/12 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[#0B132B] dark:text-[#FAF9F6]">Question Palette</h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, i) => {
                const st = responses[q.questionId]?.status || 'not_visited';
                return (
                  <button
                    key={q.questionId}
                    type="button"
                    onClick={() => goToQuestion(i)}
                    className={`h-9 text-xs font-semibold ${PALETTE_COLORS[st]} ${i === currentIdx ? 'ring-2 ring-[#D4AF37] ring-offset-1' : ''}`}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2 border-t pt-3 text-[10px] text-[#64748B]">
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-emerald-600 inline-block" /> Answered</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-rose-600 inline-block" /> Unanswered</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-slate-200 inline-block" /> Not Visited</span>
              <span className="flex items-center gap-1.5"><span className="h-3 w-3 bg-purple-600 inline-block" /> Marked Review</span>
              <span className="flex items-center gap-1.5 col-span-2"><span className="h-3 w-3 bg-indigo-600 ring-1 ring-emerald-400 inline-block" /> Answered & Marked Review</span>
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              className="mt-2 min-h-[44px] w-full bg-emerald-700 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Submit Examination
            </button>
          </div>
        </div>

        {/* Submit Confirmation Modal */}
        {confirmSubmit && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md border bg-white p-6 dark:bg-[#0E1833] space-y-4">
              <h3 className="font-editorial text-xl font-semibold">Submit Examination?</h3>
              <p className="text-xs text-[#64748B]">
                Once submitted, answers cannot be modified. Your score and explanations will be computed strictly by the server.
              </p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmSubmit(false)} className="border px-4 py-2 text-xs">Continue Test</button>
                <button type="button" onClick={handleFinalSubmit} className="bg-emerald-700 px-5 py-2 text-xs font-semibold text-white">Confirm Submit</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // RESULT & EXPLANATIONS SCREEN
  if (phase === 'result' && result) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 space-y-6">
        <div className="border border-[#D4AF37]/40 bg-white p-7 dark:bg-[#0E1833] space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">Server-Scored Result</p>
              <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{result.mockTestTitle}</h1>
            </div>
            <Award className="h-10 w-10 text-[#D4AF37]" />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 text-xs">
            <div className="border p-3"><div className="text-[#64748B]">Score</div><div className="font-editorial text-xl font-semibold">{result.obtainedMarks} / {result.totalMarks}</div></div>
            <div className="border p-3"><div className="text-[#64748B]">Accuracy</div><div className="font-editorial text-xl font-semibold">{result.accuracyPercent}%</div></div>
            <div className="border p-3"><div className="text-emerald-700">Correct</div><div className="font-editorial text-xl font-semibold text-emerald-700">{result.correctCount}</div></div>
            <div className="border p-3"><div className="text-rose-700">Wrong</div><div className="font-editorial text-xl font-semibold text-rose-700">{result.incorrectCount}</div></div>
            <div className="border p-3"><div className="text-[#64748B]">Negative</div><div className="font-editorial text-xl font-semibold">-{result.negativeMarksDeducted}</div></div>
            <div className="border p-3"><div className="text-[#64748B]">Time</div><div className="font-editorial text-xl font-semibold">{formatClock(result.completionTimeSeconds)}</div></div>
          </div>

          {rankInfo && (
            <div className="border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 py-2.5 text-xs font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Real Rank: #{rankInfo.rank} of {rankInfo.totalAttempts} attempt(s) · Percentile: {rankInfo.percentile}%
            </div>
          )}

          {/* Subject Breakdown */}
          {result.subjectBreakdown.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-[#64748B]"><tr><th className="py-2">Subject</th><th>Marks</th><th>Correct</th><th>Wrong</th><th>Unattempted</th><th>Acc %</th></tr></thead>
                <tbody className="divide-y">
                  {result.subjectBreakdown.map((s) => (
                    <tr key={s.subjectName}>
                      <td className="py-2 font-medium">{s.subjectName}</td>
                      <td className="font-mono">{s.marksObtained}/{s.maxMarks}</td>
                      <td className="text-emerald-700">{s.correct}</td>
                      <td className="text-rose-700">{s.incorrect}</td>
                      <td>{s.unattempted}</td>
                      <td>{s.accuracyPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Review Explanations */}
        {review.length > 0 && (
          <div className="space-y-4">
            <h2 className="font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">Answer Key & Detailed Explanations</h2>
            {review.map((item, idx) => {
              const picked = item.response?.selectedOptionIndices || [];
              const isCorrect =
                item.questionType === 'numerical'
                  ? item.response?.numericalResponse !== undefined && item.response?.numericalResponse !== null && Math.abs(item.response.numericalResponse - Number(item.numericalAnswer)) <= Number(item.numericalTolerance ?? 0)
                  : picked.length > 0 && picked.length === item.correctOptionIndices.length && [...picked].sort().every((v, i) => v === [...item.correctOptionIndices].sort()[i]);
              const isBookmarked = savedIds.has(item.questionId);
              return (
                <div key={item.questionId} className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-semibold text-sm text-[#0B132B] dark:text-[#FAF9F6]">
                      Q{idx + 1}. {item.questionText}
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await toggleSavedQuestion(item.questionId, userIdentity);
                        if (r.ok) {
                          setSavedIds((prev) => {
                            const next = new Set(prev);
                            if (r.saved) next.add(item.questionId);
                            else next.delete(item.questionId);
                            return next;
                          });
                        }
                      }}
                      className={`inline-flex shrink-0 items-center gap-1 border px-2 py-1 text-[10px] ${isBookmarked ? 'border-[#D4AF37] bg-[#D4AF37]/15' : ''}`}
                    >
                      <Bookmark className="h-3 w-3" /> {isBookmarked ? 'Saved' : 'Save'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 font-semibold">
                    {isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Correct</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-700"><XCircle className="h-3.5 w-3.5" /> {picked.length === 0 ? 'Unattempted' : 'Incorrect'}</span>
                    )}
                    <span className="text-[#64748B]">
                      Correct: {item.questionType === 'numerical' ? item.numericalAnswer : item.correctOptionIndices.map((i) => String.fromCharCode(65 + i)).join(', ')}
                    </span>
                  </div>
                  {item.explanation && (
                    <div className="border-l-2 border-[#D4AF37] bg-[#FAF9F6] p-3 text-[#334155] dark:bg-[#0B132B] dark:text-[#CBD5E1]">
                      <strong>Explanation:</strong> {item.explanation}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex gap-3">
          <AppLink to={{ page: 'mock-tests' }} className="bg-[#0B132B] px-6 py-2.5 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
            Back to Mock Tests
          </AppLink>
          <AppLink to={{ page: 'dashboard', tab: 'exams' }} className="border border-[#0B132B]/20 px-6 py-2.5 text-xs font-semibold dark:border-white/20">
            View My Exam Dashboard
          </AppLink>
        </div>
      </div>
    );
  }

  return null;
};
