import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bookmark,
  Clock,
  GraduationCap,
  Play,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { AppLink } from './AppLink';
import { fetchStudentExamDashboard } from '../lib/examApi';

interface Props {
  userId: string;
  userEmail: string;
}

type DashboardData = Awaited<ReturnType<typeof fetchStudentExamDashboard>>;

export const StudentExamDashboardPanel: React.FC<Props> = ({ userId, userEmail }) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchStudentExamDashboard({ userId, userEmail })
      .then((res) => {
        if (active && res.ok) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, userEmail]);

  if (loading) {
    return (
      <div className="border border-[#0B132B]/10 bg-white p-8 text-center text-sm text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
        Loading your examination dashboard…
      </div>
    );
  }

  const activeAttempts = data?.activeAttempts || [];
  const results = data?.completedResults || [];
  const subjects = data?.subjectAnalysis || [];
  const incorrect = data?.incorrectRevision || [];
  const saved = data?.savedQuestions || [];
  const tests = data?.availableTests || [];
  const recommended = data?.recommendedTopics || [];

  // Build simple SVG trend line from real chronological attempts
  const trendPoints = [...results].reverse().slice(-10);
  const maxTrend = Math.max(10, ...trendPoints.map((r) => r.accuracyPercent));
  const svgPoints = trendPoints
    .map((r, i) => {
      const x = trendPoints.length <= 1 ? 150 : (i / (trendPoints.length - 1)) * 280 + 10;
      const y = 90 - (r.accuracyPercent / maxTrend) * 70;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <GraduationCap className="mt-0.5 h-5 w-5 text-[#D4AF37]" />
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              My Examinations & Performance
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Tracked directly from your real server-timed attempts, saved questions, and weak-subject analysis.
            </p>
          </div>
        </div>
        <AppLink
          to={{ page: 'mock-tests' }}
          className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <Play className="h-3.5 w-3.5" /> Browse Mock Tests
        </AppLink>
      </div>

      {/* Continue active exam banner */}
      {activeAttempts.length > 0 && (
        <div className="space-y-2 border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/30">
          <p className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <Clock className="h-4 w-4" /> Continue Interrupted Examination
          </p>
          {activeAttempts.map((a) => (
            <div key={a.attemptId} className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 text-xs dark:bg-[#0B132B]">
              <div>
                <div className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{a.title}</div>
                <div className="text-[#64748B]">{a.answeredCount}/{a.totalQuestions} answered · {Math.floor(a.remainingSeconds / 60)}m {a.remainingSeconds % 60}s remaining</div>
              </div>
              <AppLink
                to={{ page: 'mock-test', slug: a.slug }}
                className="bg-[#0B132B] px-3.5 py-2 font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]"
              >
                Resume Exam
              </AppLink>
            </div>
          ))}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Completed Tests', results.length],
          ['Active Sessions', activeAttempts.length],
          ['Saved Questions', saved.length],
          ['To Revise', incorrect.length],
        ].map(([label, val]) => (
          <div key={String(label)} className="border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="text-[11px] text-[#64748B]">{label}</div>
            <div className="mt-1 font-editorial text-2xl font-semibold text-[#0B132B] dark:text-[#D4AF37]">{val}</div>
          </div>
        ))}
      </div>

      {/* Performance Graph & Weak Subjects */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">
            <TrendingUp className="h-3.5 w-3.5" /> Accuracy Trend
          </h3>
          {trendPoints.length === 0 ? (
            <p className="py-6 text-xs text-[#64748B]">Complete a mock test to view your accuracy curve.</p>
          ) : (
            <svg viewBox="0 0 300 105" className="h-32 w-full">
              <line x1="10" y1="90" x2="290" y2="90" stroke="currentColor" strokeOpacity="0.15" />
              <line x1="10" y1="20" x2="290" y2="20" stroke="currentColor" strokeOpacity="0.08" strokeDasharray="3 3" />
              <polyline fill="none" stroke="#D4AF37" strokeWidth="2.5" points={svgPoints} />
              {trendPoints.map((r, i) => {
                const x = trendPoints.length <= 1 ? 150 : (i / (trendPoints.length - 1)) * 280 + 10;
                const y = 90 - (r.accuracyPercent / maxTrend) * 70;
                return <circle key={r.id} cx={x} cy={y} r="3.5" fill="#0B132B" stroke="#D4AF37" strokeWidth="1.5" />;
              })}
            </svg>
          )}
        </div>

        <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">
            <AlertCircle className="h-3.5 w-3.5" /> Subject Analysis & Recommended Topics
          </h3>
          {subjects.length === 0 ? (
            <p className="py-4 text-xs text-[#64748B]">No subject analytics recorded yet.</p>
          ) : (
            <div className="space-y-2.5">
              {subjects.slice(0, 6).map((s) => (
                <div key={s.subject} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium">{s.subject}</span>
                    <span className="font-mono text-[#64748B]">{s.accuracyPercent}% ({s.correct}/{s.correct + s.incorrect})</span>
                  </div>
                  <div className="h-2 w-full bg-[#0B132B]/10 dark:bg-white/10">
                    <div
                      className={`h-full ${s.accuracyPercent < 50 ? 'bg-rose-600' : s.accuracyPercent < 75 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                      style={{ width: `${Math.min(100, s.accuracyPercent)}%` }}
                    />
                  </div>
                </div>
              ))}
              {recommended.length > 0 && (
                <p className="pt-1 text-[11px] text-[#64748B]">
                  Focus next on: <strong className="text-[#0B132B] dark:text-[#FAF9F6]">{recommended.join(', ')}</strong>
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Completed Result History */}
      <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">
          <Award className="h-3.5 w-3.5" /> Result History ({results.length})
        </h3>
        {results.length === 0 ? (
          <p className="text-xs text-[#64748B]">No completed mock tests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="border-b text-[#64748B]">
                <tr><th className="py-2">Examination</th><th>Score</th><th>Accuracy</th><th>Correct / Wrong</th><th>Time</th></tr>
              </thead>
              <tbody className="divide-y">
                {results.slice(0, 12).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-medium">{r.mockTestTitle}</td>
                    <td className="font-mono">{r.obtainedMarks} / {r.totalMarks}</td>
                    <td>{r.accuracyPercent}%</td>
                    <td className="text-[#64748B]">{r.correctCount} / {r.incorrectCount}</td>
                    <td className="font-mono text-[11px]">{Math.floor(r.completionTimeSeconds / 60)}m {r.completionTimeSeconds % 60}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Incorrect Revision Queue & Saved Questions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-300">
            <RotateCcw className="h-3.5 w-3.5" /> Incorrect Question Revision ({incorrect.length})
          </h3>
          {incorrect.length === 0 ? (
            <p className="text-xs text-[#64748B]">No incorrect answers queued for revision.</p>
          ) : (
            <ul className="divide-y text-xs">
              {incorrect.slice(0, 5).map((item) => (
                <li key={item.questionId} className="py-2.5 space-y-1">
                  <div className="font-medium text-[#0B132B] dark:text-[#FAF9F6]">{item.questionText}</div>
                  <div className="text-[11px] text-[#64748B]">{item.subjectName} · {item.explanation || 'Review explanation in test result.'}</div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">
            <Bookmark className="h-3.5 w-3.5" /> Saved Questions ({saved.length})
          </h3>
          {saved.length === 0 ? (
            <p className="text-xs text-[#64748B]">Bookmark questions during result review to revise them here.</p>
          ) : (
            <ul className="divide-y text-xs">
              {saved.slice(0, 5).map((s) => (
                <li key={s.questionId} className="py-2.5">
                  <div className="font-medium">{s.questionText}</div>
                  <div className="text-[10px] text-[#64748B]">{s.questionCode} · {s.subjectName} · {s.difficulty}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Available Quick Start Tests */}
      {tests.length > 0 && (
        <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833] space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#8C6D14] dark:text-[#D4AF37]">
            Available Mock Tests & Daily Quizzes
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tests.slice(0, 6).map((t) => (
              <AppLink
                key={t.id}
                to={{ page: 'mock-test', slug: t.slug }}
                className="border border-[#0B132B]/10 p-3.5 text-xs hover:border-[#D4AF37] dark:border-white/10"
              >
                <div className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">{t.title}</div>
                <div className="mt-1 text-[11px] text-[#64748B]">{t.questionCount} Q · {t.durationMinutes} min · {t.isFree ? 'Free' : `₹${(t.pricePaise / 100).toFixed(0)}`}</div>
              </AppLink>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
