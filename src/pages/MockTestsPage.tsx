import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  Flag,
  RotateCcw,
  Timer,
  AlertTriangle,
  XCircle,
  MinusCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AppLink } from '../components/AppLink';
import { NotFoundPage } from './NotFoundPage';
import type { MockTest, MockTestAttempt } from '../types/store';

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

function computeScore(
  test: MockTest,
  answers: Record<string, number>
): {
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  accuracyPercent: number;
} {
  let correctCount = 0;
  let wrongCount = 0;
  let skippedCount = 0;

  for (const q of test.questions) {
    const selected = answers[q.id];
    if (selected === undefined) {
      skippedCount += 1;
    } else if (selected === q.answerIndex) {
      correctCount += 1;
    } else {
      wrongCount += 1;
    }
  }

  const maxScore = Number((test.questions.length * test.marksPerQuestion).toFixed(2));
  const rawScore = correctCount * test.marksPerQuestion - wrongCount * test.negativeMarks;
  const score = Number(rawScore.toFixed(2));
  const attempted = correctCount + wrongCount;
  const accuracyPercent = attempted > 0 ? Math.round((correctCount / attempted) * 100) : 0;

  return { score, maxScore, correctCount, wrongCount, skippedCount, accuracyPercent };
}

function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

const DIFFICULTY_LABEL: Record<MockTest['difficulty'], string> = {
  easy: 'Beginner',
  medium: 'Moderate',
  hard: 'Advanced',
};

export const MockTestsPage: React.FC = () => {
  const { mockTests, mockTestAttempts } = useStore();
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const publishedTests = useMemo(() => mockTests.filter((t) => t.published), [mockTests]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(publishedTests.map((t) => t.examCategory)));
    return ['All', ...unique];
  }, [publishedTests]);

  const filteredTests = useMemo(() => {
    if (selectedCategory === 'All') return publishedTests;
    return publishedTests.filter((t) => t.examCategory === selectedCategory);
  }, [publishedTests, selectedCategory]);

  const totalQuestions = useMemo(
    () => publishedTests.reduce((sum, t) => sum + t.questions.length, 0),
    [publishedTests]
  );

  const avgAccuracy = useMemo(() => {
    if (mockTestAttempts.length === 0) return null;
    const sum = mockTestAttempts.reduce((acc, a) => acc + a.accuracyPercent, 0);
    return Math.round(sum / mockTestAttempts.length);
  }, [mockTestAttempts]);

  const bestByTest = useMemo(() => {
    const map = new Map<string, MockTestAttempt>();
    for (const attempt of mockTestAttempts) {
      const existing = map.get(attempt.testId);
      if (!existing || attempt.score > existing.score) {
        map.set(attempt.testId, attempt);
      }
    }
    return map;
  }, [mockTestAttempts]);

  return (
    <div className="space-y-12 pb-12">
      {/* Header Hero */}
      <section className="border-b border-[#E8B73E]/25 bg-gradient-to-br from-[#071426] via-[#0B1D36] to-[#102B50] text-[#FFFFFF]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-14 lg:px-8">
          <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#F9D978]">
            NEToday Practice Arena
          </p>
          <h1 className="font-editorial mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Free Online Mock Tests
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#CBD5E1] sm:text-base">
            Timed multiple-choice tests designed for Tripura state recruitment, Banking, and SSC aspirants. Practice in Exam Mode with negative marking or switch to Practice Mode for instant explanations.
          </p>

          <dl className="mt-8 grid max-w-2xl grid-cols-3 gap-6 border-t border-white/15 pt-6">
            <div>
              <dt className="text-xs text-[#CBD5E1]">Published Tests</dt>
              <dd className="font-editorial mt-1 text-2xl font-extrabold text-[#FFFFFF] tabular-nums">
                {publishedTests.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">Practice Questions</dt>
              <dd className="font-editorial mt-1 text-2xl font-extrabold text-[#F9D978] tabular-nums">
                {totalQuestions}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">
                {avgAccuracy !== null ? 'Avg. Accuracy' : 'Attempts Saved'}
              </dt>
              <dd className="font-editorial mt-1 text-2xl font-extrabold text-[#FFFFFF] tabular-nums">
                {avgAccuracy !== null ? `${avgAccuracy}%` : mockTestAttempts.length}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Filter & Test Grid */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter mock tests by exam category">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[40px] rounded-md border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-[#071426] bg-[#071426] text-[#F9D978] dark:border-[#E8B73E] dark:bg-[#E8B73E] dark:text-[#071426]'
                      : 'border-[#101828]/15 bg-white text-[#101828] hover:border-[#E8B73E] dark:border-white/15 dark:bg-[#102B50]/60 dark:text-[#E2E8F0]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#CBD5E1] tabular-nums">
            Showing {filteredTests.length} {filteredTests.length === 1 ? 'test' : 'tests'}
          </p>
        </div>

        {filteredTests.length === 0 ? (
          <div className="rounded-xl border border-[#101828]/12 bg-white p-10 text-center dark:border-white/10 dark:bg-[#102B50]/60">
            <p className="text-sm text-[#64748B] dark:text-[#CBD5E1]">
              No mock tests published in this category yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {filteredTests.map((test) => {
              const best = bestByTest.get(test.id);
              const maxScore = test.questions.length * test.marksPerQuestion;
              return (
                <article
                  key={test.id}
                  className="flex flex-col justify-between rounded-xl border border-[#101828]/12 bg-white p-6 shadow-[0_6px_24px_-16px_rgba(7,20,38,0.16)] transition-colors hover:border-[#E8B73E]/70 dark:border-white/10 dark:bg-[#0E1833]"
                >
                  <div>
                    <p className="text-xs font-medium text-[#8A6208] dark:text-[#F9D978]">
                      {test.examCategory} · {DIFFICULTY_LABEL[test.difficulty]} · {test.isFree ? 'Free' : 'Premium'}
                    </p>
                    <h2 className="font-editorial mt-2 text-xl font-bold leading-snug text-[#0B132B] dark:text-[#FAF9F6]">
                      <AppLink
                        to={{ page: 'mock-test', slug: test.slug }}
                        className="hover:text-[#8A6208] dark:hover:text-[#F9D978]"
                      >
                        {test.title}
                      </AppLink>
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">
                      {test.description}
                    </p>

                    <dl className="mt-5 grid grid-cols-3 gap-3 border-y border-[#101828]/10 py-3.5 text-xs dark:border-white/10">
                      <div>
                        <dt className="text-[#64748B] dark:text-[#94A3B8]">Questions</dt>
                        <dd className="mt-0.5 font-semibold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                          {test.questions.length} MCQs
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#64748B] dark:text-[#94A3B8]">Duration</dt>
                        <dd className="mt-0.5 font-semibold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                          {test.durationMinutes} min
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[#64748B] dark:text-[#94A3B8]">Marking</dt>
                        <dd className="mt-0.5 font-semibold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                          +{test.marksPerQuestion} / {test.negativeMarks > 0 ? `-${test.negativeMarks}` : '0'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    {best ? (
                      <p className="text-xs text-[#059669] font-medium tabular-nums dark:text-emerald-400">
                        Best score: {formatScore(best.score)} / {formatScore(maxScore)} ({best.accuracyPercent}% accuracy)
                      </p>
                    ) : (
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                        Not attempted yet
                      </p>
                    )}

                    <AppLink
                      to={{ page: 'mock-test', slug: test.slug }}
                      className="btn-gold-gradient inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      <span>{best ? 'Retake Test' : 'Start Test'}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </AppLink>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Attempt History */}
      {mockTestAttempts.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-4">
          <div>
            <h2 className="font-editorial text-2xl font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Recent Attempts
            </h2>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#CBD5E1]">
              Saved locally in your browser so you can track improvement across practice sessions.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#101828]/12 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#101828]/10 text-[#64748B] dark:border-white/10 dark:text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3 font-medium">Mock Test</th>
                  <th className="px-4 py-3 font-medium">Mode</th>
                  <th className="px-4 py-3 font-medium">Score</th>
                  <th className="px-4 py-3 font-medium">Accuracy</th>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#101828]/8 dark:divide-white/10">
                {mockTestAttempts.slice(0, 10).map((att) => (
                  <tr key={att.id}>
                    <td className="px-4 py-3 font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      {att.testTitle}
                      <div className="text-[11px] font-normal text-[#64748B] dark:text-[#94A3B8]">
                        {att.examCategory}
                      </div>
                    </td>
                    <td className="px-4 py-3 capitalize text-[#475569] dark:text-[#CBD5E1]">{att.mode}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-[#0B132B] dark:text-[#FAF9F6]">
                      {formatScore(att.score)} / {formatScore(att.maxScore)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#059669] dark:text-emerald-400">
                      {att.accuracyPercent}%
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                      {formatDuration(att.timeSpentSeconds)}
                    </td>
                    <td className="px-4 py-3 text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {new Date(att.submittedAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <AppLink
                        to={{ page: 'mock-test', slug: att.testSlug }}
                        className="font-semibold text-[#8A6208] hover:underline dark:text-[#F9D978]"
                      >
                        Retake
                      </AppLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

export const MockTestRunnerPage: React.FC<{ slug: string }> = ({ slug }) => {
  const { mockTests, saveMockTestAttempt, notify } = useStore();
  const test = useMemo(() => mockTests.find((t) => t.slug === slug && t.published), [mockTests, slug]);

  const [phase, setPhase] = useState<'instructions' | 'running' | 'result'>('instructions');
  const [mode, setMode] = useState<'exam' | 'practice'>('exam');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [marked, setMarked] = useState<string[]>([]);
  const [visited, setVisited] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'correct' | 'wrong' | 'skipped'>('all');
  const [lastAttempt, setLastAttempt] = useState<MockTestAttempt | null>(null);

  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  const markedRef = useRef(marked);
  const elapsedRef = useRef(elapsedSeconds);
  answersRef.current = answers;
  markedRef.current = marked;
  elapsedRef.current = elapsedSeconds;

  // Reset state whenever navigating to a different mock test slug
  useEffect(() => {
    setPhase('instructions');
    setCurrentIndex(0);
    setAnswers({});
    setMarked([]);
    setVisited([]);
    setSecondsLeft(test ? test.durationMinutes * 60 : 0);
    setElapsedSeconds(0);
    setConfirmSubmitOpen(false);
    setReviewFilter('all');
    setLastAttempt(null);
    submittedRef.current = false;
  }, [slug, test?.id]);

  const finalizeAttempt = useCallback(
    (reason: 'manual' | 'timeout') => {
      if (!test || submittedRef.current) return;
      submittedRef.current = true;
      const finalAnswers = answersRef.current;
      const finalMarked = markedRef.current;
      const stats = computeScore(test, finalAnswers);
      const attempt: MockTestAttempt = {
        id: `att-${Date.now()}`,
        testId: test.id,
        testSlug: test.slug,
        testTitle: test.title,
        examCategory: test.examCategory,
        mode,
        answers: finalAnswers,
        markedForReview: finalMarked,
        score: stats.score,
        maxScore: stats.maxScore,
        correctCount: stats.correctCount,
        wrongCount: stats.wrongCount,
        skippedCount: stats.skippedCount,
        accuracyPercent: stats.accuracyPercent,
        timeSpentSeconds: elapsedRef.current,
        submittedAt: new Date().toISOString(),
      };
      saveMockTestAttempt(attempt);
      setLastAttempt(attempt);
      setConfirmSubmitOpen(false);
      setPhase('result');
      notify(
        reason === 'timeout'
          ? 'Time is up — your mock test was submitted automatically.'
          : 'Mock test submitted. Review your scorecard below.',
        reason === 'timeout' ? 'info' : 'success'
      );
    },
    [test, mode, saveMockTestAttempt, notify]
  );

  // Countdown timer (Exam Mode) and elapsed tracker (both modes)
  useEffect(() => {
    if (phase !== 'running' || !test) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      if (mode === 'exam') {
        setSecondsLeft((prev) => {
          if (prev <= 1) {
            window.setTimeout(() => finalizeAttempt('timeout'), 0);
            return 0;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, mode, test, finalizeAttempt]);

  // Mark current question as visited
  useEffect(() => {
    if (phase !== 'running' || !test) return;
    const q = test.questions[currentIndex];
    if (!q) return;
    setVisited((prev) => (prev.includes(q.id) ? prev : [...prev, q.id]));
  }, [phase, test, currentIndex]);

  // Keyboard shortcuts during active test
  useEffect(() => {
    if (phase !== 'running' || !test || confirmSubmitOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const q = test.questions[currentIndex];
      if (!q) return;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const optionIdx = Number(e.key) - 1;
        setAnswers((prev) => ({ ...prev, [q.id]: optionIdx }));
      } else if (e.key === 'ArrowRight' && currentIndex < test.questions.length - 1) {
        setCurrentIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [phase, test, currentIndex, confirmSubmitOpen]);

  const startTest = () => {
    if (!test || test.questions.length === 0) {
      notify('This mock test does not have questions yet.', 'error');
      return;
    }
    submittedRef.current = false;
    setCurrentIndex(0);
    setAnswers({});
    setMarked([]);
    setVisited([test.questions[0].id]);
    setSecondsLeft(test.durationMinutes * 60);
    setElapsedSeconds(0);
    setConfirmSubmitOpen(false);
    setReviewFilter('all');
    setLastAttempt(null);
    setPhase('running');
  };

  const subjectBreakdown = useMemo(() => {
    if (!lastAttempt || !test) return [];
    const map = new Map<string, { subject: string; total: number; correct: number; wrong: number }>();
    for (const q of test.questions) {
      const entry = map.get(q.subject) || { subject: q.subject, total: 0, correct: 0, wrong: 0 };
      entry.total += 1;
      const picked = lastAttempt.answers[q.id];
      if (picked === q.answerIndex) entry.correct += 1;
      else if (picked !== undefined) entry.wrong += 1;
      map.set(q.subject, entry);
    }
    return Array.from(map.values()).map((row) => ({
      ...row,
      percent: row.total > 0 ? Math.round((row.correct / row.total) * 100) : 0,
    }));
  }, [lastAttempt, test]);

  const filteredReviewQuestions = useMemo(() => {
    if (!lastAttempt || !test) return [];
    return test.questions.filter((q) => {
      const picked = lastAttempt.answers[q.id];
      if (reviewFilter === 'correct') return picked === q.answerIndex;
      if (reviewFilter === 'wrong') return picked !== undefined && picked !== q.answerIndex;
      if (reviewFilter === 'skipped') return picked === undefined;
      return true;
    });
  }, [lastAttempt, test, reviewFilter]);

  if (!test) {
    return <NotFoundPage path={`/mock-test/${slug}`} />;
  }

  const currentQuestion = test.questions[currentIndex];
  const answeredCount = test.questions.filter((q) => answers[q.id] !== undefined).length;
  const markedCount = marked.length;
  const unvisitedCount = test.questions.filter(
    (q) => !visited.includes(q.id) && answers[q.id] === undefined
  ).length;
  const isLowTime = mode === 'exam' && secondsLeft <= 120;

  // Phase 1: Instructions
  if (phase === 'instructions') {
    const maxMarks = test.questions.length * test.marksPerQuestion;
    return (
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <AppLink
          to={{ page: 'mock-tests' }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B132B] dark:text-[#CBD5E1] dark:hover:text-[#F9D978]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>All Mock Tests</span>
        </AppLink>

        <div className="rounded-2xl border border-[#101828]/12 bg-white p-6 sm:p-9 shadow-[0_12px_36px_-18px_rgba(7,20,38,0.18)] dark:border-white/10 dark:bg-[#0E1833]">
          <p className="text-xs font-semibold tracking-[0.12em] uppercase text-[#8A6208] dark:text-[#F9D978]">
            {test.examCategory} · {DIFFICULTY_LABEL[test.difficulty]} · {test.language}
          </p>
          <h1 className="font-editorial mt-2 text-2xl font-extrabold text-[#0B132B] sm:text-3xl dark:text-[#FAF9F6]">
            {test.title}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#64748B] dark:text-[#CBD5E1]">
            {test.description}
          </p>

          <dl className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-[#101828]/10 bg-[#FAF9F6] p-5 sm:grid-cols-4 dark:border-white/10 dark:bg-[#071426]">
            <div>
              <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Total Questions</dt>
              <dd className="mt-1 text-lg font-bold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                {test.questions.length}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Duration</dt>
              <dd className="mt-1 text-lg font-bold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                {test.durationMinutes} min
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Total Marks</dt>
              <dd className="mt-1 text-lg font-bold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                {formatScore(maxMarks)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">Marking Scheme</dt>
              <dd className="mt-1 text-lg font-bold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                +{test.marksPerQuestion} / {test.negativeMarks > 0 ? `-${test.negativeMarks}` : '0'}
              </dd>
            </div>
          </dl>

          {/* Mode Selection */}
          <div className="mt-7 space-y-3">
            <h2 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">Choose Test Mode</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode('exam')}
                className={`flex min-h-[76px] flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  mode === 'exam'
                    ? 'border-[#071426] bg-[#071426] text-[#FFFFFF] dark:border-[#E8B73E] dark:bg-[#102B50]'
                    : 'border-[#101828]/15 bg-white text-[#0B132B] hover:border-[#E8B73E] dark:border-white/15 dark:bg-[#071426]/60 dark:text-[#E2E8F0]'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  <Timer className="h-4 w-4 text-[#F9D978]" aria-hidden="true" />
                  <span>Exam Mode (Timed)</span>
                </span>
                <span
                  className={`mt-1 text-xs ${
                    mode === 'exam' ? 'text-[#CBD5E1]' : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  Countdown timer auto-submits at 00:00. Explanations revealed after submission.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMode('practice')}
                className={`flex min-h-[76px] flex-col items-start rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  mode === 'practice'
                    ? 'border-[#071426] bg-[#071426] text-[#FFFFFF] dark:border-[#E8B73E] dark:bg-[#102B50]'
                    : 'border-[#101828]/15 bg-white text-[#0B132B] hover:border-[#E8B73E] dark:border-white/15 dark:bg-[#071426]/60 dark:text-[#E2E8F0]'
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-bold">
                  <BookOpen className="h-4 w-4 text-[#F9D978]" aria-hidden="true" />
                  <span>Practice Mode</span>
                </span>
                <span
                  className={`mt-1 text-xs ${
                    mode === 'practice' ? 'text-[#CBD5E1]' : 'text-[#64748B] dark:text-[#94A3B8]'
                  }`}
                >
                  No countdown limit. Instant right/wrong feedback and explanation after each click.
                </span>
              </button>
            </div>
          </div>

          <ul className="mt-6 space-y-1.5 text-xs text-[#64748B] dark:text-[#CBD5E1]">
            <li>• Use the Question Palette to jump to any question or flag items for review.</li>
            <li>• Keyboard shortcuts: press 1–4 to select options A–D, and Left/Right arrows to navigate.</li>
            <li>
              • {test.negativeMarks > 0
                ? `Each wrong answer deducts ${test.negativeMarks} marks. Unanswered questions score 0.`
                : 'There is no negative marking for wrong answers in this test.'}
            </li>
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={startTest}
              className="btn-gold-gradient inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-7 py-3 text-sm font-bold cursor-pointer"
            >
              <span>Start Mock Test</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <AppLink
              to={{ page: 'mock-tests' }}
              className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-[#101828]/20 px-5 py-3 text-sm font-semibold text-[#0B132B] hover:border-[#E8B73E] dark:border-white/20 dark:text-[#FAF9F6]"
            >
              Back to List
            </AppLink>
          </div>
        </div>
      </div>
    );
  }

  // Phase 2: Active Runner
  if (phase === 'running' && currentQuestion) {
    const selectedOption = answers[currentQuestion.id];
    const isMarked = marked.includes(currentQuestion.id);
    const showInstantFeedback = mode === 'practice' && selectedOption !== undefined;
    const progressPct = Math.round(((currentIndex + 1) / test.questions.length) * 100);

    const toggleMark = () => {
      setMarked((prev) =>
        prev.includes(currentQuestion.id)
          ? prev.filter((id) => id !== currentQuestion.id)
          : [...prev, currentQuestion.id]
      );
    };

    const clearResponse = () => {
      setAnswers((prev) => {
        const next = { ...prev };
        delete next[currentQuestion.id];
        return next;
      });
    };

    return (
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Compact Runner Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#101828]/12 bg-white px-4 py-3 sm:px-5 dark:border-white/10 dark:bg-[#0E1833]">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8A6208] dark:text-[#F9D978]">
              {test.examCategory} · {mode === 'exam' ? 'Exam Mode' : 'Practice Mode'}
            </p>
            <h1 className="truncate font-editorial text-base font-bold text-[#0B132B] sm:text-lg dark:text-[#FAF9F6]">
              {test.title}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold tabular-nums ${
                isLowTime
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'border-[#101828]/15 bg-[#FAF9F6] text-[#0B132B] dark:border-white/15 dark:bg-[#071426] dark:text-[#FAF9F6]'
              }`}
              aria-live="polite"
            >
              {isLowTime ? (
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              ) : (
                <Clock className="h-4 w-4 text-[#8A6208] dark:text-[#F9D978]" aria-hidden="true" />
              )}
              <span>{mode === 'exam' ? formatClock(secondsLeft) : formatClock(elapsedSeconds)}</span>
              {isLowTime && <span className="hidden sm:inline text-xs font-semibold">Time running low</span>}
            </div>
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="btn-gold-gradient min-h-[40px] rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Submit Test
            </button>
          </div>
        </div>

        {/* Two-Zone Runner Layout */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Question Workspace */}
          <div className="lg:col-span-8 space-y-5">
            <div className="rounded-xl border border-[#101828]/12 bg-white p-5 sm:p-7 shadow-[0_6px_24px_-16px_rgba(7,20,38,0.14)] dark:border-white/10 dark:bg-[#0E1833]">
              {/* Progress */}
              <div className="mb-5">
                <div className="flex items-center justify-between text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                  <span>
                    Question {currentIndex + 1} of {test.questions.length}
                  </span>
                  <span>
                    {currentQuestion.subject} · {DIFFICULTY_LABEL[currentQuestion.difficulty]}
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#101828]/10 dark:bg-white/10">
                  <div
                    className="h-full bg-[#E8B73E] transition-all duration-200"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <h2 className="text-base font-semibold leading-relaxed text-[#0B132B] sm:text-lg dark:text-[#FAF9F6]">
                {currentQuestion.question}
              </h2>

              <div className="mt-5 space-y-3" role="radiogroup" aria-label={`Options for question ${currentIndex + 1}`}>
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelected = selectedOption === optIdx;
                  const isCorrectOpt = optIdx === currentQuestion.answerIndex;
                  const letter = String.fromCharCode(65 + optIdx);

                  let optionStyle =
                    'border-[#101828]/15 bg-[#FAF9F6] text-[#0B132B] hover:border-[#E8B73E] dark:border-white/15 dark:bg-[#071426]/60 dark:text-[#FAF9F6]';
                  if (showInstantFeedback) {
                    if (isCorrectOpt) {
                      optionStyle =
                        'border-[#059669] bg-emerald-50 text-emerald-950 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-100';
                    } else if (isSelected && !isCorrectOpt) {
                      optionStyle =
                        'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-400 dark:bg-rose-950/50 dark:text-rose-100';
                    }
                  } else if (isSelected) {
                    optionStyle =
                      'border-[#071426] bg-[#071426] text-[#FFFFFF] dark:border-[#E8B73E] dark:bg-[#102B50] dark:text-[#FFFFFF]';
                  }

                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setAnswers((prev) => ({ ...prev, [currentQuestion.id]: optIdx }))}
                      className={`flex min-h-[52px] w-full items-center gap-3.5 rounded-xl border px-4 py-3 text-left text-sm transition-colors cursor-pointer ${optionStyle}`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold ${
                          isSelected && !showInstantFeedback
                            ? 'border-[#F9D978] bg-[#F9D978] text-[#071426]'
                            : showInstantFeedback && isCorrectOpt
                              ? 'border-[#059669] bg-[#059669] text-white'
                              : showInstantFeedback && isSelected && !isCorrectOpt
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-[#101828]/20 bg-white text-[#0B132B] dark:border-white/25 dark:bg-[#0E1833] dark:text-[#FAF9F6]'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 leading-snug">{option}</span>
                      {showInstantFeedback && isCorrectOpt && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669] dark:text-emerald-400" aria-hidden="true" />
                      )}
                      {showInstantFeedback && isSelected && !isCorrectOpt && (
                        <XCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {showInstantFeedback && (
                <div className="mt-5 rounded-xl border border-[#101828]/12 bg-[#FAF9F6] p-4 text-xs leading-relaxed text-[#334155] dark:border-white/15 dark:bg-[#071426] dark:text-[#CBD5E1]">
                  <p className="font-bold text-[#0B132B] dark:text-[#F9D978]">
                    {selectedOption === currentQuestion.answerIndex
                      ? 'Correct answer'
                      : `Correct answer: ${String.fromCharCode(65 + currentQuestion.answerIndex)}`}
                  </p>
                  <p className="mt-1">{currentQuestion.explanation}</p>
                </div>
              )}

              {/* Bottom Controls */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#101828]/10 pt-5 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleMark}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      isMarked
                        ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'border-[#101828]/15 text-[#475569] hover:border-[#E8B73E] dark:border-white/15 dark:text-[#CBD5E1]'
                    }`}
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isMarked ? 'Marked' : 'Mark for Review'}</span>
                  </button>
                  {selectedOption !== undefined && (
                    <button
                      type="button"
                      onClick={clearResponse}
                      className="min-h-[44px] rounded-lg border border-[#101828]/15 px-3.5 py-2 text-xs font-semibold text-[#64748B] hover:text-[#0B132B] dark:border-white/15 dark:text-[#CBD5E1] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#101828]/15 px-4 py-2 text-xs font-semibold text-[#0B132B] disabled:opacity-40 dark:border-white/20 dark:text-[#FAF9F6] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Prev</span>
                  </button>
                  {currentIndex < test.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((i) => Math.min(test.questions.length - 1, i + 1))}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#071426] px-4 py-2 text-xs font-semibold text-[#F9D978] hover:bg-[#102B50] dark:bg-[#E8B73E] dark:text-[#071426] cursor-pointer"
                    >
                      <span>Save &amp; Next</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSubmitOpen(true)}
                      className="btn-gold-gradient inline-flex min-h-[44px] items-center gap-1 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer"
                    >
                      <span>Finish &amp; Submit</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Question Palette Sidebar */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="rounded-xl border border-[#101828]/12 bg-white p-5 shadow-[0_6px_24px_-16px_rgba(7,20,38,0.14)] dark:border-white/10 dark:bg-[#0E1833]">
              <h2 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
                Question Palette
              </h2>

              <div className="mt-4 grid grid-cols-5 gap-2">
                {test.questions.map((q, idx) => {
                  const isAns = answers[q.id] !== undefined;
                  const isFlg = marked.includes(q.id);
                  const isVis = visited.includes(q.id);
                  const isCur = idx === currentIndex;

                  let cellClass =
                    'border-[#101828]/15 bg-[#FAF9F6] text-[#475569] dark:border-white/15 dark:bg-[#071426] dark:text-[#94A3B8]';
                  if (isFlg) {
                    cellClass =
                      'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950/70 dark:text-amber-300';
                  } else if (isAns) {
                    cellClass =
                      'border-[#059669] bg-[#059669] text-white dark:border-emerald-500 dark:bg-emerald-600';
                  } else if (isVis) {
                    cellClass =
                      'border-[#071426]/35 bg-white text-[#0B132B] dark:border-white/35 dark:bg-[#102B50] dark:text-[#FAF9F6]';
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      aria-label={`Question ${idx + 1}${isFlg ? ' marked for review' : isAns ? ' answered' : isVis ? ' visited' : ' not visited'}`}
                      className={`relative flex min-h-[44px] items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-colors cursor-pointer ${cellClass} ${
                        isCur ? 'ring-2 ring-[#E8B73E] ring-offset-1 dark:ring-offset-[#0E1833]' : ''
                      }`}
                    >
                      <span>{idx + 1}</span>
                      {isFlg && (
                        <Flag className="absolute right-1 top-1 h-2.5 w-2.5" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Explicit Legend (never hue alone) */}
              <dl className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[#101828]/10 pt-4 text-[11px] text-[#475569] dark:border-white/10 dark:text-[#CBD5E1]">
                <div className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-[#059669] dark:text-emerald-400" aria-hidden="true" />
                  <dt>Answered:</dt>
                  <dd className="font-bold tabular-nums">{answeredCount}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <dt>Marked:</dt>
                  <dd className="font-bold tabular-nums">{markedCount}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5 text-[#071426] dark:text-[#FAF9F6]" aria-hidden="true" />
                  <dt>Visited:</dt>
                  <dd className="font-bold tabular-nums">{visited.length}</dd>
                </div>
                <div className="flex items-center gap-1.5">
                  <Circle className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                  <dt>Unvisited:</dt>
                  <dd className="font-bold tabular-nums">{unvisitedCount}</dd>
                </div>
              </dl>

              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(true)}
                className="btn-gold-gradient mt-5 flex min-h-[44px] w-full items-center justify-center rounded-lg px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                Submit Mock Test
              </button>
            </div>
          </aside>
        </div>

        {/* Inline Submit Confirmation Dialog */}
        {confirmSubmitOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-confirm-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-[#101828]/15 bg-white p-6 shadow-2xl dark:border-white/15 dark:bg-[#0E1833]">
              <h2 id="submit-confirm-title" className="font-editorial text-xl font-bold text-[#0B132B] dark:text-[#FAF9F6]">
                Submit Mock Test?
              </h2>
              <p className="mt-2 text-sm text-[#64748B] dark:text-[#CBD5E1]">
                Review your progress before locking in your answers:
              </p>
              <dl className="mt-4 grid grid-cols-3 gap-3 rounded-lg border border-[#101828]/10 bg-[#FAF9F6] p-3.5 text-center text-xs dark:border-white/10 dark:bg-[#071426]">
                <div>
                  <dt className="text-[#64748B] dark:text-[#94A3B8]">Answered</dt>
                  <dd className="mt-0.5 text-base font-bold text-[#059669] tabular-nums dark:text-emerald-400">
                    {answeredCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B] dark:text-[#94A3B8]">Skipped</dt>
                  <dd className="mt-0.5 text-base font-bold text-[#0B132B] tabular-nums dark:text-[#FAF9F6]">
                    {test.questions.length - answeredCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B] dark:text-[#94A3B8]">Marked</dt>
                  <dd className="mt-0.5 text-base font-bold text-amber-600 tabular-nums dark:text-amber-400">
                    {markedCount}
                  </dd>
                </div>
              </dl>
              <div className="mt-6 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(false)}
                  className="min-h-[44px] rounded-lg border border-[#101828]/20 px-4 py-2 text-xs font-semibold text-[#0B132B] dark:border-white/20 dark:text-[#FAF9F6] cursor-pointer"
                >
                  Continue Test
                </button>
                <button
                  type="button"
                  onClick={() => finalizeAttempt('manual')}
                  className="btn-gold-gradient min-h-[44px] rounded-lg px-5 py-2 text-xs font-bold cursor-pointer"
                >
                  Confirm Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Phase 3: Results & Explanations
  if (phase === 'result' && lastAttempt) {
    const scorePercent =
      lastAttempt.maxScore > 0 ? Math.max(0, Math.round((lastAttempt.score / lastAttempt.maxScore) * 100)) : 0;

    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
        {/* Scorecard Hero */}
        <section className="rounded-2xl border border-[#E8B73E]/35 bg-gradient-to-br from-[#071426] via-[#0B1D36] to-[#102B50] p-6 sm:p-8 text-[#FFFFFF]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] uppercase text-[#F9D978]">
                <Award className="h-4 w-4" aria-hidden="true" />
                <span>Test Complete · {lastAttempt.mode === 'exam' ? 'Exam Mode' : 'Practice Mode'}</span>
              </p>
              <h1 className="font-editorial mt-2 text-2xl font-extrabold sm:text-3xl">
                {test.title}
              </h1>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-[#CBD5E1]">Final Score</p>
              <p className="font-editorial text-3xl font-extrabold text-[#F9D978] tabular-nums sm:text-4xl">
                {formatScore(lastAttempt.score)} / {formatScore(lastAttempt.maxScore)}
              </p>
              <p className="text-xs text-[#CBD5E1] tabular-nums">{scorePercent}% of total marks</p>
            </div>
          </div>

          <dl className="mt-7 grid grid-cols-2 gap-4 border-t border-white/15 pt-6 sm:grid-cols-5">
            <div>
              <dt className="text-xs text-[#CBD5E1]">Correct</dt>
              <dd className="mt-1 text-xl font-bold text-emerald-400 tabular-nums">
                {lastAttempt.correctCount}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">Wrong</dt>
              <dd className="mt-1 text-xl font-bold text-rose-400 tabular-nums">
                {lastAttempt.wrongCount}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">Skipped</dt>
              <dd className="mt-1 text-xl font-bold text-[#E2E8F0] tabular-nums">
                {lastAttempt.skippedCount}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">Accuracy</dt>
              <dd className="mt-1 text-xl font-bold text-[#F9D978] tabular-nums">
                {lastAttempt.accuracyPercent}%
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#CBD5E1]">Time Taken</dt>
              <dd className="mt-1 text-xl font-bold text-[#FFFFFF] tabular-nums">
                {formatDuration(lastAttempt.timeSpentSeconds)}
              </dd>
            </div>
          </dl>

          <div className="mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={startTest}
              className="btn-gold-gradient inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2.5 text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retake Test</span>
            </button>
            <AppLink
              to={{ page: 'mock-tests' }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-white/25 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#F9D978]"
            >
              <span>Browse More Tests</span>
            </AppLink>
          </div>
        </section>

        {/* Subject-wise Accuracy */}
        {subjectBreakdown.length > 0 && (
          <section className="rounded-xl border border-[#101828]/12 bg-white p-6 dark:border-white/10 dark:bg-[#0E1833]">
            <h2 className="font-editorial text-xl font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Subject-wise Accuracy
            </h2>
            <div className="mt-4 space-y-4">
              {subjectBreakdown.map((row) => (
                <div key={row.subject} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                      {row.subject}
                    </span>
                    <span className="text-[#64748B] tabular-nums dark:text-[#CBD5E1]">
                      {row.correct}/{row.total} correct ({row.percent}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#101828]/10 dark:bg-white/10">
                    <div
                      className={`h-full transition-all ${
                        row.percent >= 70
                          ? 'bg-[#059669]'
                          : row.percent >= 40
                            ? 'bg-[#E8B73E]'
                            : 'bg-rose-500'
                      }`}
                      style={{ width: `${row.percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Question-by-Question Review */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-editorial text-xl font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              Answer Key &amp; Explanations
            </h2>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter answer review">
              {(
                [
                  { id: 'all', label: `All (${test.questions.length})` },
                  { id: 'correct', label: `Correct (${lastAttempt.correctCount})` },
                  { id: 'wrong', label: `Wrong (${lastAttempt.wrongCount})` },
                  { id: 'skipped', label: `Skipped (${lastAttempt.skippedCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReviewFilter(tab.id)}
                  className={`min-h-[36px] rounded-md border px-3 py-1.5 text-xs font-semibold tabular-nums cursor-pointer ${
                    reviewFilter === tab.id
                      ? 'border-[#071426] bg-[#071426] text-[#F9D978] dark:border-[#E8B73E] dark:bg-[#E8B73E] dark:text-[#071426]'
                      : 'border-[#101828]/15 bg-white text-[#475569] dark:border-white/15 dark:bg-[#0E1833] dark:text-[#CBD5E1]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {filteredReviewQuestions.map((q) => {
              const originalIndex = test.questions.findIndex((item) => item.id === q.id);
              const picked = lastAttempt.answers[q.id];
              const status =
                picked === undefined ? 'skipped' : picked === q.answerIndex ? 'correct' : 'wrong';

              return (
                <article
                  key={q.id}
                  className="rounded-xl border border-[#101828]/12 bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-[#0E1833]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                      Question {originalIndex + 1} · {q.subject}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        status === 'correct'
                          ? 'text-[#059669] dark:text-emerald-400'
                          : status === 'wrong'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-[#64748B] dark:text-[#94A3B8]'
                      }`}
                    >
                      {status === 'correct' && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      {status === 'wrong' && <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                      {status === 'skipped' && <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>
                        {status === 'correct'
                          ? `Correct (+${test.marksPerQuestion})`
                          : status === 'wrong'
                            ? `Incorrect (${test.negativeMarks > 0 ? `-${test.negativeMarks}` : '0'})`
                            : 'Skipped (0)'}
                      </span>
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-sm font-semibold leading-relaxed text-[#0B132B] sm:text-base dark:text-[#FAF9F6]">
                    {q.question}
                  </h3>

                  <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {q.options.map((opt, idx) => {
                      const isCorrectOpt = idx === q.answerIndex;
                      const isPicked = picked === idx;
                      return (
                        <li
                          key={opt}
                          className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                            isCorrectOpt
                              ? 'border-[#059669] bg-emerald-50 font-semibold text-emerald-950 dark:border-emerald-400 dark:bg-emerald-950/50 dark:text-emerald-100'
                              : isPicked
                                ? 'border-rose-500 bg-rose-50 text-rose-950 dark:border-rose-400 dark:bg-rose-950/50 dark:text-rose-100'
                                : 'border-[#101828]/10 bg-[#FAF9F6] text-[#475569] dark:border-white/10 dark:bg-[#071426]/60 dark:text-[#CBD5E1]'
                          }`}
                        >
                          <span className="font-bold">{String.fromCharCode(65 + idx)}.</span> {opt}
                          {isCorrectOpt && <span className="ml-2 text-[#059669] dark:text-emerald-400">(Correct)</span>}
                          {isPicked && !isCorrectOpt && <span className="ml-2 text-rose-600 dark:text-rose-400">(Your choice)</span>}
                        </li>
                      );
                    })}
                  </ul>

                  <p className="mt-4 rounded-lg bg-[#FAF9F6] px-4 py-3 text-xs leading-relaxed text-[#334155] dark:bg-[#071426] dark:text-[#CBD5E1]">
                    <span className="font-bold text-[#0B132B] dark:text-[#F9D978]">Explanation: </span>
                    {q.explanation}
                  </p>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return null;
};
