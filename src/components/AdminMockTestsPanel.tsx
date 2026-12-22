import React, { useState } from 'react';
import { Plus, Trash2, Eye, EyeOff, ListChecks, ArrowLeft, Upload, FileSpreadsheet, Loader2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { AppLink } from './AppLink';
import { importMockQuestionsCsv } from '../lib/adminApi';
import type { ParsedCsvQuestionRow } from '../shared/siteBuilder';
import type { MockTest, MockTestDifficulty, MockTestQuestion } from '../types/store';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const AdminMockTestsPanel: React.FC = () => {
  const {
    firebaseUser,
    mockTests,
    addMockTest,
    toggleMockTestPublished,
    deleteMockTest,
    addMockTestQuestion,
    deleteMockTestQuestion,
    notify,
  } = useStore();

  // Create mock test form
  const [title, setTitle] = useState('');
  const [examCategory, setExamCategory] = useState('Tripura GK');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('15');
  const [marksPerQuestion, setMarksPerQuestion] = useState('1');
  const [negativeMarks, setNegativeMarks] = useState('0.25');
  const [difficulty, setDifficulty] = useState<MockTestDifficulty>('medium');

  // Manage questions view
  const [activeTestId, setActiveTestId] = useState<string | null>(null);
  const [qStem, setQStem] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [answerIndex, setAnswerIndex] = useState(0);
  const [subject, setSubject] = useState('General Knowledge');
  const [qDifficulty, setQDifficulty] = useState<MockTestDifficulty>('medium');
  const [explanation, setExplanation] = useState('');

  // Bulk CSV import state
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvChecking, setCsvChecking] = useState(false);
  const [csvPreview, setCsvPreview] = useState<{
    valid: ParsedCsvQuestionRow[];
    duplicates: { rowNumber: number; question: string }[];
    errors: { rowNumber: number; error: string }[];
  } | null>(null);

  // Inline delete confirm (never window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeTest = mockTests.find((t) => t.id === activeTestId) || null;

  const SAMPLE_CSV = [
    'question,option_a,option_b,option_c,option_d,answer,explanation,subject,difficulty',
    '"What is the capital city of Tripura?",Agartala,Dharmanagar,Udaipur,Kailashahar,A,"Agartala is the capital and largest city of Tripura.",Tripura GK,easy',
    '"Which river flows beside Agartala?",Gomati,Howrah,Manu,Khowai,B,"The Howrah (Haora) river flows alongside Agartala.",Tripura Geography,medium',
  ].join('\n');

  const handleValidateCsv = async () => {
    if (!activeTest || !csvText.trim()) {
      notify('Paste CSV rows or upload a .csv file first.', 'error');
      return;
    }
    setCsvChecking(true);
    const res = await importMockQuestionsCsv(
      firebaseUser,
      csvText,
      activeTest.questions.map((q) => q.question)
    );
    setCsvChecking(false);
    if (!res.ok) {
      notify(res.error || 'CSV validation failed.', 'error');
      return;
    }
    setCsvPreview({
      valid: res.valid,
      duplicates: res.duplicates,
      errors: res.errors,
    });
    notify(
      `Validated: ${res.validCount} ready, ${res.duplicateCount} duplicates, ${res.errorCount} errors.`,
      res.validCount > 0 ? 'success' : 'info'
    );
  };

  const handleCommitCsv = () => {
    if (!activeTest || !csvPreview || csvPreview.valid.length === 0) return;
    csvPreview.valid.forEach((row, idx) => {
      const q: MockTestQuestion = {
        id: `q-csv-${Date.now()}-${idx}`,
        question: row.question,
        options: row.options,
        answerIndex: row.answerIndex,
        explanation: row.explanation,
        subject: row.subject || activeTest.examCategory,
        difficulty: row.difficulty,
      };
      addMockTestQuestion(activeTest.id, q);
    });
    notify(`Imported ${csvPreview.valid.length} verified questions.`, 'success');
    setCsvText('');
    setCsvPreview(null);
    setCsvOpen(false);
  };

  const handleCreateTest = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      notify('Enter a mock test title.', 'error');
      return;
    }
    const baseSlug = slugify(cleanedTitle) || `mock-test-${Date.now()}`;
    const uniqueSlug = mockTests.some((t) => t.slug === baseSlug)
      ? `${baseSlug}-${Date.now().toString().slice(-4)}`
      : baseSlug;
    const newTest: MockTest = {
      id: `mt-${Date.now()}`,
      slug: uniqueSlug,
      title: cleanedTitle,
      examCategory: examCategory.trim() || 'General',
      description:
        description.trim() ||
        `Timed ${examCategory.trim() || 'exam'} mock test with instant scoring and detailed explanations.`,
      durationMinutes: Math.max(1, Math.min(240, Number(durationMinutes) || 15)),
      marksPerQuestion: Math.max(0.25, Number(marksPerQuestion) || 1),
      negativeMarks: Math.max(0, Number(negativeMarks) || 0),
      difficulty,
      language: 'English',
      isFree: true,
      published: false,
      questions: [],
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    addMockTest(newTest);
    setTitle('');
    setDescription('');
    setActiveTestId(newTest.id);
  };

  const handleAddQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTest) return;
    if (!qStem.trim() || !optA.trim() || !optB.trim() || !optC.trim() || !optD.trim()) {
      notify('Fill in the question and all four options (A–D).', 'error');
      return;
    }
    const question: MockTestQuestion = {
      id: `q-${Date.now()}`,
      question: qStem.trim(),
      options: [optA.trim(), optB.trim(), optC.trim(), optD.trim()],
      answerIndex,
      explanation: explanation.trim() || `Correct option is ${String.fromCharCode(65 + answerIndex)}.`,
      subject: subject.trim() || activeTest.examCategory,
      difficulty: qDifficulty,
    };
    addMockTestQuestion(activeTest.id, question);
    setQStem('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setAnswerIndex(0);
    setExplanation('');
  };

  if (activeTest) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setActiveTestId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748B] hover:text-[#0B132B] dark:text-[#CBD5E1] dark:hover:text-[#D4AF37] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Mock Tests</span>
            </button>
            <h2 className="font-editorial mt-1 text-xl font-bold text-[#0B132B] dark:text-[#FAF9F6]">
              {activeTest.title}
            </h2>
            <p className="text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
              {activeTest.examCategory} · {activeTest.questions.length} questions · {activeTest.durationMinutes} min · +{activeTest.marksPerQuestion} / -{activeTest.negativeMarks}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCsvOpen((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#D4AF37]/60 bg-[#FAF9F6] px-4 py-2 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:bg-[#0B132B] dark:text-[#D4AF37] cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{csvOpen ? 'Hide CSV Import' : 'Bulk CSV Import'}</span>
            </button>
            <button
              type="button"
              onClick={() => toggleMockTestPublished(activeTest.id)}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-4 py-2 text-xs font-semibold dark:border-white/20 cursor-pointer"
            >
              {activeTest.published ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unpublish (Draft)</span>
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Publish Test</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Bulk CSV Import Panel */}
        {csvOpen && (
          <div className="space-y-3 border border-[#D4AF37]/50 bg-[#FAF9F6] p-5 dark:bg-[#0B132B]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">
                  Bulk Import MCQ Questions via CSV
                </h3>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Columns: <code className="font-mono">question,option_a,option_b,option_c,option_d,answer,explanation,subject,difficulty</code> (automatically detects duplicates).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCsvText(SAMPLE_CSV)}
                  className="border border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                >
                  Load Sample CSV
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 border border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20">
                  <Upload className="h-3 w-3" aria-hidden="true" />
                  <span>Choose .csv</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 500_000) {
                        notify('CSV file must be 500 KB or smaller.', 'error');
                        return;
                      }
                      setCsvText(await file.text());
                      setCsvPreview(null);
                    }}
                  />
                </label>
              </div>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvPreview(null);
              }}
              placeholder="Paste CSV rows here..."
              className="w-full border border-[#0B132B]/20 bg-white p-3 font-mono text-xs dark:border-white/20 dark:bg-[#0E1833]"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleValidateCsv}
                disabled={csvChecking}
                className="inline-flex min-h-[38px] items-center gap-1.5 bg-[#0B132B] px-4 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
              >
                {csvChecking && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                <span>Validate &amp; Detect Duplicates</span>
              </button>
              {csvPreview && csvPreview.valid.length > 0 && (
                <button
                  type="button"
                  onClick={handleCommitCsv}
                  className="inline-flex min-h-[38px] items-center gap-1.5 bg-[#059669] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <span>Import {csvPreview.valid.length} Valid Question{csvPreview.valid.length === 1 ? '' : 's'}</span>
                </button>
              )}
            </div>

            {csvPreview && (
              <div className="space-y-2 border-t border-[#0B132B]/10 pt-3 text-xs dark:border-white/10">
                <p className="font-semibold">
                  <span className="text-[#059669]">{csvPreview.valid.length} valid</span> ·{' '}
                  <span className="text-amber-600">{csvPreview.duplicates.length} duplicate(s) skipped</span> ·{' '}
                  <span className="text-rose-600">{csvPreview.errors.length} error(s)</span>
                </p>
                {csvPreview.errors.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-rose-600 dark:text-rose-400">
                    {csvPreview.errors.slice(0, 6).map((err) => (
                      <li key={`err-${err.rowNumber}`}>Row {err.rowNumber}: {err.error}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* Add Question Form */}
        <form
          onSubmit={handleAddQuestion}
          className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]"
        >
          <h3 className="text-sm font-bold text-[#0B132B] dark:text-[#FAF9F6]">Add MCQ Question</h3>
          <div>
            <label className="mb-1 block text-xs font-medium">Question Prompt</label>
            <textarea
              rows={2}
              value={qStem}
              onChange={(e) => setQStem(e.target.value)}
              placeholder="Enter the question statement..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { label: 'Option A', value: optA, set: setOptA },
              { label: 'Option B', value: optB, set: setOptB },
              { label: 'Option C', value: optC, set: setOptC },
              { label: 'Option D', value: optD, set: setOptD },
            ].map((field) => (
              <div key={field.label}>
                <label className="mb-1 block text-xs font-medium">{field.label}</label>
                <input
                  type="text"
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                  className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Correct Answer</label>
              <select
                value={answerIndex}
                onChange={(e) => setAnswerIndex(Number(e.target.value))}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                <option value={0}>Option A</option>
                <option value={1}>Option B</option>
                <option value={2}>Option C</option>
                <option value={3}>Option D</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Difficulty</label>
              <select
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value as MockTestDifficulty)}
                className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Explanation</label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Explain why the correct option is right..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Question</span>
          </button>
        </form>

        {/* Question List */}
        <div className="space-y-3">
          {activeTest.questions.length === 0 ? (
            <p className="border border-[#0B132B]/10 bg-white p-6 text-center text-xs text-[#64748B] dark:border-white/10 dark:bg-[#0E1833]">
              No questions added yet. Add your first MCQ above before publishing.
            </p>
          ) : (
            activeTest.questions.map((q, idx) => (
              <div
                key={q.id}
                className="flex items-start justify-between gap-4 border border-[#0B132B]/10 bg-white p-4 dark:border-white/10 dark:bg-[#0E1833]"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                    Q{idx + 1}. {q.question}
                  </p>
                  <p className="text-[#64748B] dark:text-[#94A3B8]">
                    Correct: <span className="font-semibold text-[#059669] dark:text-emerald-400">{String.fromCharCode(65 + q.answerIndex)} ({q.options[q.answerIndex]})</span> · {q.subject} · {q.difficulty}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMockTestQuestion(activeTest.id, q.id)}
                  aria-label={`Delete question ${idx + 1}`}
                  className="shrink-0 p-2 text-[#64748B] hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <h2 className="font-editorial text-lg font-bold text-[#0B132B] dark:text-[#FAF9F6]">
          Create New Mock Test
        </h2>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Saved locally in browser preview storage. New tests start as Draft so you can add questions before publishing.
        </p>

        <form onSubmit={handleCreateTest} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Test Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., TPSC Combined Prelims Mini Mock"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Exam Category</label>
            <input
              type="text"
              value={examCategory}
              onChange={(e) => setExamCategory(e.target.value)}
              placeholder="Tripura GK"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Duration (minutes)</label>
            <input
              type="number"
              min={1}
              max={240}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Marks / Question</label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              value={marksPerQuestion}
              onChange={(e) => setMarksPerQuestion(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Negative Marks</label>
            <input
              type="number"
              step="0.25"
              min="0"
              value={negativeMarks}
              onChange={(e) => setNegativeMarks(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm tabular-nums dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as MockTestDifficulty)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Short Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary shown on the mock tests catalog card..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3 py-2 text-sm dark:border-white/20 dark:bg-[#0B132B]"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Draft Mock Test</span>
            </button>
          </div>
        </form>
      </div>

      {/* Existing Mock Tests Table */}
      <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-[#0B132B]/10 text-[#64748B] dark:border-white/10">
            <tr>
              <th className="px-4 py-3 font-medium">Mock Test</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Questions</th>
              <th className="px-4 py-3 font-medium">Duration</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
            {mockTests.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-3 font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
                  <div>{t.title}</div>
                  {t.published && (
                    <AppLink
                      to={{ page: 'mock-test', slug: t.slug }}
                      className="text-[11px] font-normal text-[#8A6208] hover:underline dark:text-[#D4AF37]"
                    >
                      /mock-test/{t.slug}
                    </AppLink>
                  )}
                </td>
                <td className="px-4 py-3 text-[#64748B] dark:text-[#CBD5E1]">{t.examCategory}</td>
                <td className="px-4 py-3 tabular-nums">{t.questions.length}</td>
                <td className="px-4 py-3 tabular-nums">{t.durationMinutes} min</td>
                <td className="px-4 py-3">
                  <span
                    className={`font-semibold ${
                      t.published ? 'text-[#059669] dark:text-emerald-400' : 'text-[#64748B]'
                    }`}
                  >
                    {t.published ? 'Published' : 'Draft'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTestId(t.id)}
                      className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                    >
                      <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Questions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMockTestPublished(t.id)}
                      className="inline-flex items-center gap-1 border border-[#0B132B]/20 px-2.5 py-1.5 text-[11px] font-semibold hover:border-[#D4AF37] dark:border-white/20 cursor-pointer"
                    >
                      {t.published ? 'Draft' : 'Publish'}
                    </button>
                    {confirmDeleteId === t.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            deleteMockTest(t.id);
                            setConfirmDeleteId(null);
                          }}
                          className="bg-rose-600 px-2 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-[11px] text-[#64748B] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(t.id)}
                        aria-label={`Delete ${t.title}`}
                        className="p-1.5 text-[#64748B] hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
