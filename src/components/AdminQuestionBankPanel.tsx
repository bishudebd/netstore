import React, { useMemo, useState } from 'react';
import { ArrowRight, FileQuestion, Search } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export const AdminQuestionBankPanel: React.FC<{
  onOpenMockTests: () => void;
}> = ({ onOpenMockTests }) => {
  const { mockTests } = useStore();
  const [query, setQuery] = useState('');
  const [examFilter, setExamFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');

  const allRows = useMemo(() => {
    return mockTests.flatMap((test) =>
      test.questions.map((q) => ({
        ...q,
        testId: test.id,
        testTitle: test.title,
        examCategory: test.examCategory,
        published: test.published,
      }))
    );
  }, [mockTests]);

  const categories = useMemo(() => {
    return Array.from(new Set(mockTests.map((t) => t.examCategory))).sort();
  }, [mockTests]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (examFilter !== 'all' && row.examCategory !== examFilter) return false;
      if (difficultyFilter !== 'all' && row.difficulty !== difficultyFilter) return false;
      if (
        q &&
        !row.question.toLowerCase().includes(q) &&
        !row.subject.toLowerCase().includes(q) &&
        !row.testTitle.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allRows, query, examFilter, difficultyFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <FileQuestion className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Question Bank ({allRows.length} MCQs)
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Unified read-only index of every question across {mockTests.length} mock tests. Add or bulk-import questions via CSV in Mock Tests.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenMockTests}
          className="inline-flex min-h-[42px] items-center gap-2 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
        >
          <span>Manage in Mock Tests</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="sm:col-span-2 relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search question prompt, subject, or test..."
            className="min-h-[42px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] pl-9 pr-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
          />
        </div>
        <select
          value={examFilter}
          onChange={(e) => setExamFilter(e.target.value)}
          className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
        >
          <option value="all">All Exam Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={difficultyFilter}
          onChange={(e) => setDifficultyFilter(e.target.value)}
          className="min-h-[42px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
        >
          <option value="all">All Difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>

      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
            <tr>
              <th className="px-4 py-3 font-medium">Question Prompt</th>
              <th className="px-4 py-3 font-medium">Exam / Test</th>
              <th className="px-4 py-3 font-medium">Subject</th>
              <th className="px-4 py-3 font-medium">Answer</th>
              <th className="px-4 py-3 font-medium">Difficulty</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                  No questions match your current filters.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={`${row.testId}-${row.id}`}>
                  <td className="max-w-md px-4 py-3 font-medium text-[#0B132B] dark:text-[#FAF9F6]">
                    {row.question}
                  </td>
                  <td className="px-4 py-3 text-[#64748B] dark:text-[#CBD5E1]">
                    <div className="font-medium text-[#0B132B] dark:text-[#E6DFCE]">{row.testTitle}</div>
                    <div className="text-[11px]">{row.examCategory}</div>
                  </td>
                  <td className="px-4 py-3 text-[#64748B] dark:text-[#CBD5E1]">{row.subject}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                    {String.fromCharCode(65 + row.answerIndex)}
                  </td>
                  <td className="px-4 py-3 capitalize">{row.difficulty}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
