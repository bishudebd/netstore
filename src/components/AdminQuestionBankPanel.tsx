import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  FileQuestion,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  adminBatchVerifyQuestions,
  adminCreateQuestion,
  adminFetchExamMeta,
  adminFetchQuestions,
  adminImportCommit,
  adminImportPreview,
  adminQuestionAction,
  adminRescoreQuestion,
  adminUpdateQuestion,
  adminVerifyQuestion,
} from '../lib/examApi';
import type {
  ExamCategoryRecord,
  ExamDifficulty,
  ExamSubjectRecord,
  ExamVerificationStatus,
  ImportRowValidation,
  QuestionBankRecord,
  QuestionType,
} from '../shared/examEngine';

type SubTab = 'bank' | 'import' | 'verify';

const STATUS_BADGE: Record<ExamVerificationStatus, string> = {
  draft: 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
  pending_review: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
  verified: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200',
  published: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200',
  rejected: 'bg-rose-100 text-rose-900 dark:bg-rose-900/40 dark:text-rose-200',
};

const SAMPLE_CSV = `question_type,subject,topic,difficulty,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,source_reference,exam_year
single_mcq,Mathematics,Algebra,medium,"If x + 1/x = 4, what is x² + 1/x²?",12,14,16,18,B,"Squaring both sides gives x² + 2 + 1/x² = 16, so x² + 1/x² = 14.",NCERT Class 10 Algebra,2024`;

export const AdminQuestionBankPanel: React.FC<{
  onOpenMockTests?: () => void;
}> = ({ onOpenMockTests }) => {
  const [subTab, setSubTab] = useState<SubTab>('bank');
  const [categories, setCategories] = useState<ExamCategoryRecord[]>([]);
  const [subjects, setSubjects] = useState<ExamSubjectRecord[]>([]);
  const [items, setItems] = useState<QuestionBankRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [diffFilter, setDiffFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [includeDeleted,setIncludeDeleted]=useState(false);
  const [exporting,setExporting]=useState(false);
  const [saveError,setSaveError]=useState('');
  const [importBusy,setImportBusy]=useState(false);
  const [previewKey,setPreviewKey]=useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modal editor
  const [editing, setEditing] = useState<Partial<QuestionBankRecord> | null>(null);
  const [savingQ, setSavingQ] = useState(false);

  // Bulk import
  const [impFormat, setImpFormat] = useState<'csv' | 'json'>('csv');
  const [impData, setImpData] = useState(SAMPLE_CSV);
  const [impCatId, setImpCatId] = useState('');
  const [impTargetStatus, setImpTargetStatus] = useState<'draft' | 'pending_review'>('pending_review');
  const [impPreview, setImpPreview] = useState<{
    summary: { totalRows: number; validCount: number; warningCount: number; duplicateCount: number; errorCount: number };
    preview: ImportRowValidation[];
  } | null>(null);

  // Verification / Rescore
  const [verifyTarget, setVerifyTarget] = useState<QuestionBankRecord | null>(null);
  const [vAnswer, setVAnswer] = useState(false);
  const [vExpl, setVExpl] = useState(false);
  const [vSource, setVSource] = useState(false);
  const [vHuman, setVHuman] = useState(false);
  const [vNotes, setVNotes] = useState('');
  const [rescoreReason, setRescoreReason] = useState('');
  const [reviewBusy,setReviewBusy]=useState(false);
  const [reviewError,setReviewError]=useState('');
  const [batchIntent,setBatchIntent]=useState<{status:'verified'|'published';ids:string[]}|null>(null);
  const [batchConfirmed,setBatchConfirmed]=useState(false);

  const loadMeta = useCallback(async () => {
    const meta = await adminFetchExamMeta();
    setCategories(meta.categories.filter((c) => !c.deletedAt));
    setSubjects(meta.subjects);
    if (!impCatId && meta.categories[0]) setImpCatId(meta.categories[0].id);
  }, [impCatId]);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetchQuestions({
        page,
        pageSize: 50,
        includeDeleted,
        search,
        examCategoryId: catFilter,
        difficulty: diffFilter,
        status: subTab === 'verify' && statusFilter === 'all' ? 'all' : statusFilter,
      });
      if (res.ok) {
        setItems(res.items || []);
        setTotal(res.total || 0);
        setTotalPages(res.totalPages || 1);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, catFilter, diffFilter, statusFilter, subTab,includeDeleted]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  useEffect(()=>{setSelectedIds([]);},[page,search,catFilter,diffFilter,statusFilter,subTab,includeDeleted]);

  const flash = (kind: 'ok' | 'err', msg: string) => {
    setFeedback({ kind, msg });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const openNewQuestion = () => {
    setSaveError('');
    setEditing({
      examCategoryId: categories[0]?.id || '',
      subjectName: subjects[0]?.name || 'General Knowledge',
      questionType: 'single_mcq',
      questionText: '',
      options: [
        { id: 'o0', index: 0, text: '', isCorrect: false },
        { id: 'o1', index: 1, text: '', isCorrect: false },
        { id: 'o2', index: 2, text: '', isCorrect: false },
        { id: 'o3', index: 3, text: '', isCorrect: false },
      ],
      explanation: '',
      difficulty: 'medium',
      positiveMarks: 1,
      negativeMarks: 0.25,
      language: 'English',
      sourceReference: '',
      tags: [],
      verificationStatus: 'pending_review',
    });
  };

  const saveQuestion = async () => {
    if (!editing) return;
    setSavingQ(true);
    setSaveError('');
    try {
      const payload = {
        ...editing,
        tags: Array.isArray(editing.tags)
          ? editing.tags
          : String(editing.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
      };
      const res = editing.id
        ? await adminUpdateQuestion(editing.id, payload)
        : await adminCreateQuestion(payload);
      if (!res.ok) {
        setSaveError(res.error || 'Could not save question.');
        return;
      }
      flash('ok', editing.id ? 'Question updated & revision logged.' : 'Question added to bank (Draft / Pending Review).');
      setEditing(null);
      await loadQuestions();
    } catch {setSaveError('Could not connect to the server. Retry shortly.');} finally {
      setSavingQ(false);
    }
  };

  const importKey=JSON.stringify([impFormat,impData,impCatId,impTargetStatus]);
  useEffect(()=>{setImpPreview(null);},[importKey]);
  const handleImportPreview = async () => {
    if(importBusy)return;
    setImportBusy(true);setImpPreview(null);
    try {
    const res = await adminImportPreview({
      format: impFormat,
      data: impData,
      examCategoryId: impCatId || categories[0]?.id || '',
      targetStatus: impTargetStatus,
    });
    if (!res.ok || !res.summary || !res.preview) {
      flash('err', res.error || 'Failed to parse import file.');
      return;
    }
    setImpPreview({ summary: res.summary, preview: res.preview });setPreviewKey(importKey);
    }catch{flash('err','Could not check the import file. Retry shortly.');}finally{setImportBusy(false);}
  };

  const handleImportCommit = async () => {
    if(importBusy||!impPreview||previewKey!==importKey){flash('err','Preview the current file first.');return;}
    setImportBusy(true);
    try {
    const res = await adminImportCommit({
      format: impFormat,
      data: impData,
      examCategoryId: impCatId || categories[0]?.id || '',
      targetStatus: impTargetStatus,
      includeWarnings: true,
    });
    if (!res.ok) {
      flash('err', res.error || 'Import commit failed.');
      return;
    }
    flash('ok', `Imported ${res.importedCount} question(s) as "${res.forcedStatus}". Skipped ${res.skippedDuplicates} duplicates and ${res.skippedErrors} errors.`);
    setImpPreview(null);
    setSubTab('verify');
    await loadQuestions();
    }catch{flash('err','Import could not be completed. Retry the preview.');}finally{setImportBusy(false);}
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.json')) setImpFormat('json');
    else setImpFormat('csv');
    const reader = new FileReader();
    reader.onload = () => setImpData(String(reader.result || ''));
    reader.readAsText(file);
  };

  const openVerify = (q: QuestionBankRecord) => {
    setReviewError('');
    setVerifyTarget(q);
    setVAnswer(q.answerVerified);
    setVExpl(q.explanationVerified);
    setVSource(q.sourceVerified);
    setVHuman(q.factualReviewByHuman);
    setVNotes(q.reviewerNotes || '');
    setRescoreReason('');
  };

  const submitVerify = async (status: ExamVerificationStatus) => {
    if (!verifyTarget||reviewBusy) return;
    setReviewBusy(true);setReviewError('');
    try{
      const res=await adminVerifyQuestion(verifyTarget.id,{status,answerVerified:vAnswer,explanationVerified:vExpl,sourceVerified:vSource,factualReviewByHuman:vHuman,reviewerNotes:vNotes});
      if(!res.ok){setReviewError(res.error||'Verification update failed.');return;}
      flash('ok',`Question ${verifyTarget.questionCode} review saved.`);setVerifyTarget(null);await loadQuestions();
    }catch{setReviewError('Could not connect to the review API. Please retry.');}finally{setReviewBusy(false);}
  };

  const submitRescore = async () => {
    if (!verifyTarget) return;
    const res = await adminRescoreQuestion(verifyTarget.id, rescoreReason);
    if (!res.ok) {
      flash('err', res.error || 'Rescore failed.');
      return;
    }
    flash('ok', `Audited rescore complete across ${res.rescoredAttempts} attempt(s).`);
    setRescoreReason('');
  };

  const openBatchVerify=(status:'verified'|'published')=>{
    if(!selectedIds.length||reviewBusy)return;
    setBatchConfirmed(false);setReviewError('');setBatchIntent({status,ids:[...selectedIds]});
  };
  const handleBatchVerify=async()=>{
    if(!batchIntent||reviewBusy)return;
    setReviewBusy(true);setReviewError('');
    try{
      const res=await adminBatchVerifyQuestions(batchIntent.ids,batchIntent.status,batchConfirmed);
      if(!res.ok){setReviewError(res.error||'Batch update failed.');return;}
      flash('ok',`Updated ${res.updated} question(s).`);setBatchIntent(null);setSelectedIds([]);await loadQuestions();
    }catch{setReviewError('Could not connect to the batch review API. Please retry.');}finally{setReviewBusy(false);}
  };

  const exportCsv = async () => {
    if(exporting)return;setExporting(true);
    try{
      const rows:QuestionBankRecord[]=[];
      let current=1,totalPages=1;
      do{const res=await adminFetchQuestions({page:current,pageSize:100});if(!res.ok)throw new Error('Could not export the question bank.');rows.push(...res.items);totalPages=res.totalPages;current++;}while(current<=totalPages);
      const labels=Array.from({length:10},(_,i)=>String.fromCharCode(97+i));
      const header=['exam_category_id','question_type','subject','topic','difficulty','question_text',...labels.map(l=>'option_'+l),'correct_answer','numerical_answer','numerical_tolerance','explanation','source_reference','source_publication_date','exam_year','positive_marks','negative_marks','language','tags','verification_status'];
      const cell=(v:unknown)=>{let s=String(v??'');if(typeof v==='string'&&/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
      const csv=[header,...rows.map(q=>[q.examCategoryId,q.questionType,q.subjectName,q.topicName,q.difficulty,q.questionText,...labels.map((_,i)=>q.options?.find(o=>o.index===i)?.text||''),q.options?.filter(o=>o.isCorrect).map(o=>String.fromCharCode(65+o.index)).join(',')||'',q.numericalAnswer,q.numericalTolerance,q.explanation,q.sourceReference,q.sourcePublicationDate,q.examYear,q.positiveMarks,q.negativeMarks,q.language,q.tags?.join('|'),q.verificationStatus])].map(r=>r.map(cell).join(',')).join('\r\n');
      const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='netoday-question-bank.csv';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);flash('ok','Exported '+rows.length+' question(s).');
    }catch(e){flash('err',e instanceof Error?e.message:'Export failed.');}finally{setExporting(false);}
  };


  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
        <div className="flex items-start gap-3">
          <FileQuestion className="mt-0.5 h-5 w-5 shrink-0 text-[#D4AF37]" aria-hidden="true" />
          <div>
            <h2 className="font-editorial text-lg font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
              Centralized Question Bank ({total})
            </h2>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Supports Single MCQ, Multiple-Answer, Numerical, Passage & Image questions, multilingual Unicode & equations. All imported items require human verification before publishing.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openNewQuestion}
            className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-3.5 text-xs font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Question
          </button>
          <button
            type="button"
            disabled={exporting} onClick={exportCsv}
            className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#0B132B]/20 px-3 text-xs font-medium hover:bg-[#0B132B]/5 dark:border-white/20"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          {onOpenMockTests && (
            <button
              type="button"
              onClick={onOpenMockTests}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#D4AF37] px-3 text-xs font-medium text-[#8C6D14] hover:bg-[#D4AF37]/10 dark:text-[#D4AF37]"
            >
              Mock Tests & Generator
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className={`border px-4 py-3 text-xs font-medium ${feedback.kind === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200' : 'border-rose-300 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200'}`}>
          {feedback.msg}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[#0B132B]/10 pb-2 dark:border-white/10">
        {([
          ['bank', 'Question Bank'],
          ['import', 'Bulk Import (CSV / JSON)'],
          ['verify', 'Verification Centre'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-4 py-2 text-xs font-semibold transition ${
              subTab === id
                ? 'bg-[#0B132B] text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]'
                : 'text-[#64748B] hover:bg-[#0B132B]/5 dark:text-[#94A3B8]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* BULK IMPORT WIZARD */}
      {subTab === 'import' && (
        <div className="space-y-4 border border-[#0B132B]/10 bg-white p-5 dark:border-white/10 dark:bg-[#0E1833]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold text-sm text-[#0B132B] dark:text-[#FAF9F6]">
                CSV / JSON Bulk Import with Duplicate & Validation Preview
              </h3>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Imported questions are always forced to Draft or Pending Review — never auto-published.
              </p>
            </div>
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 border border-[#0B132B]/20 px-3 text-xs font-medium hover:bg-[#0B132B]/5 dark:border-white/20">
              <Upload className="h-3.5 w-3.5" /> Load File (.csv / .json)
              <input type="file" accept=".csv,.json,text/csv,application/json" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select value={impFormat} onChange={(e) => setImpFormat(e.target.value as 'csv' | 'json')} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              <option value="csv">Format: CSV</option>
              <option value="json">Format: JSON Array</option>
            </select>
            <select value={impCatId} onChange={(e) => setImpCatId(e.target.value)} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={impTargetStatus} onChange={(e) => setImpTargetStatus(e.target.value as 'draft' | 'pending_review')} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-3 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              <option value="pending_review">Import as: Pending Review</option>
              <option value="draft">Import as: Draft</option>
            </select>
          </div>

          <textarea
            rows={8}
            value={impData}
            onChange={(e) => setImpData(e.target.value)}
            className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] p-3 font-mono text-[11px] dark:border-white/20 dark:bg-[#0B132B]"
            placeholder="Paste CSV rows with header or JSON array..."
          />

          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={importBusy} onClick={handleImportPreview} className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#0B132B] px-4 text-xs font-semibold text-[#FAF9F6] dark:bg-[#D4AF37] dark:text-[#0B132B]">
              Preview & Validate
            </button>
            {impPreview && (impPreview.summary.validCount + impPreview.summary.warningCount) > 0 && (
              <button type="button" disabled={importBusy||previewKey!==importKey} onClick={handleImportCommit} className="inline-flex min-h-[40px] items-center gap-1.5 bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Commit {impPreview.summary.validCount + impPreview.summary.warningCount} Safe Row(s)
              </button>
            )}
          </div>

          {impPreview && (
            <div className="space-y-3 border-t border-[#0B132B]/10 pt-4 dark:border-white/10">
              <div className="flex flex-wrap gap-3 text-xs font-semibold">
                <span className="text-emerald-700 dark:text-emerald-300">Valid: {impPreview.summary.validCount}</span>
                <span className="text-amber-700 dark:text-amber-300">Warnings: {impPreview.summary.warningCount}</span>
                <span className="text-blue-700 dark:text-blue-300">Duplicates: {impPreview.summary.duplicateCount}</span>
                <span className="text-rose-700 dark:text-rose-300">Errors: {impPreview.summary.errorCount}</span>
              </div>
              <div className="max-h-72 overflow-y-auto border border-[#0B132B]/10 dark:border-white/10">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#FAF9F6] dark:bg-[#0B132B]">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Prompt</th>
                      <th className="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                    {impPreview.preview.map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="px-3 py-2 font-mono">{r.rowIndex}</td>
                        <td className="px-3 py-2 capitalize font-semibold">{r.status}</td>
                        <td className="px-3 py-2 max-w-xs truncate">{r.normalized?.questionText || String(r.raw.question_text || r.raw.question || '—')}</td>
                        <td className="px-3 py-2 text-[#64748B]">
                          {[...r.errors, ...r.warnings].join(' | ') || 'OK'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BANK & VERIFICATION TABLE */}
      {(subTab === 'bank' || subTab === 'verify') && (
        <>
          <div className="grid grid-cols-1 gap-3 border border-[#0B132B]/10 bg-white p-4 sm:grid-cols-5 dark:border-white/10 dark:bg-[#0E1833]">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                placeholder="Search code, prompt, subject, tag..."
                className="min-h-[40px] w-full border border-[#0B132B]/20 bg-[#FAF9F6] pl-9 pr-3 text-xs dark:border-white/20 dark:bg-[#0B132B]"
              />
            </div>
            <select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              <option value="all">All Exams</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={diffFilter} onChange={(e) => { setDiffFilter(e.target.value); setPage(1); }} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              <option value="all">All Difficulties</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
            <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="min-h-[40px] border border-[#0B132B]/20 bg-[#FAF9F6] px-2.5 text-xs dark:border-white/20 dark:bg-[#0B132B]">
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_review">Pending Review</option>
              <option value="verified">Verified</option>
              <option value="published">Published</option>
              <option value="rejected">Rejected</option>
            </select>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={includeDeleted} onChange={e=>{setIncludeDeleted(e.target.checked);setPage(1);}}/> Show deleted</label>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2.5 text-xs">
              <span className="font-semibold">{selectedIds.length} selected</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => openBatchVerify('verified')} className="bg-blue-700 px-3 py-1.5 font-semibold text-white">Batch Verify (Human Approved)</button>
                <button type="button" onClick={() => openBatchVerify('published')} className="bg-emerald-700 px-3 py-1.5 font-semibold text-white">Batch Publish</button>
                <button type="button" onClick={() => setSelectedIds([])} className="border px-3 py-1.5">Clear</button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto border border-[#0B132B]/10 bg-white dark:border-white/10 dark:bg-[#0E1833]">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-[#0B132B]/10 bg-[#FAF9F6] text-[#64748B] dark:border-white/10 dark:bg-[#0B132B]">
                <tr>
                  <th className="w-8 px-3 py-3">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && selectedIds.length === items.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])}
                    />
                  </th>
                  <th className="px-3 py-3">Code / Type</th>
                  <th className="px-3 py-3">Question</th>
                  <th className="px-3 py-3">Subject / Diff</th>
                  <th className="px-3 py-3">Marks</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0B132B]/8 dark:divide-white/10">
                {loading ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">Loading question bank…</td></tr>
                ) : items.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">No questions match your filter.</td></tr>
                ) : items.map((q) => (
                  <tr key={q.id}>
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(q.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) => e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id))
                        }
                      />
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">
                      <div className="font-semibold text-[#0B132B] dark:text-[#D4AF37]">{q.questionCode}</div>
                      <div className="text-[#64748B]">{q.questionType}</div>
                    </td>
                    <td className="max-w-sm px-3 py-3">
                      <div className="line-clamp-2 font-medium text-[#0B132B] dark:text-[#FAF9F6]">{q.questionText}</div>
                      {q.sourceReference && <div className="mt-0.5 text-[10px] text-[#64748B] truncate">Src: {q.sourceReference}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <div>{q.subjectName}</div>
                      <div className="text-[10px] capitalize text-[#64748B]">{q.difficulty} · v{q.version}</div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px]">+{q.positiveMarks} / -{q.negativeMarks}</td>
                    <td className="px-3 py-3">
                      <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold uppercase ${STATUS_BADGE[q.verificationStatus]}`}>
                        {q.deletedAt?'Deleted':q.verificationStatus.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" title="Verify / Review" disabled={Boolean(q.deletedAt)} onClick={() => openVerify(q)} className="border border-[#D4AF37]/40 p-1.5 text-[#8C6D14] hover:bg-[#D4AF37]/10 dark:text-[#D4AF37]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" title="Edit" disabled={Boolean(q.deletedAt)} onClick={() => {setSaveError('');setEditing(q);}} className="border border-[#0B132B]/15 p-1.5 hover:bg-[#0B132B]/5 dark:border-white/20">
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title={q.deletedAt ? 'Restore' : 'Delete'}
                          onClick={async () => {
                            if(!q.deletedAt&&!window.confirm('Move this question to deleted items? It can be restored.'))return;
                            try{const r=await adminQuestionAction(q.id,q.deletedAt?'restore':'delete');if(!r.ok){flash('err',r.error||'Question action failed.');return;}flash('ok',q.deletedAt?'Question restored for review.':'Question moved to deleted items.');setSelectedIds([]);await loadQuestions();}catch{flash('err','Could not connect to the server.');}
                          }}
                          className="border border-[#0B132B]/15 p-1.5 text-rose-700 hover:bg-rose-50 dark:border-white/20 dark:text-rose-300"
                        >
                          {q.deletedAt ? <RotateCcw className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Page {page} of {totalPages} ({total} questions)</span>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="border px-3 py-1 disabled:opacity-40">Prev</button>
              <button disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="border px-3 py-1 disabled:opacity-40">Next</button>
              <button onClick={() => void loadQuestions()} className="inline-flex items-center gap-1 border px-2.5 py-1"><RefreshCw className="h-3 w-3" /> Refresh</button>
            </div>
          </div>
        </>
      )}

      {/* CREATE / EDIT QUESTION MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[#0B132B]/20 bg-white p-6 dark:border-white/20 dark:bg-[#0E1833] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">{editing.id ? 'Edit Question' : 'Add Question to Bank'}</h3>
              <button type="button" onClick={() => setEditing(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <select value={editing.examCategoryId || ''} onChange={(e) => setEditing({ ...editing, examCategoryId: e.target.value })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={editing.questionType || 'single_mcq'} onChange={(e) => setEditing({ ...editing, questionType: e.target.value as QuestionType })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <option value="single_mcq">Single MCQ</option>
                <option value="multiple_mcq">Multiple Answer</option>
                <option value="numerical">Numerical</option>
                <option value="passage">Passage-Based</option>
                <option value="image_mcq">Image-Based MCQ</option>
              </select>
              <select value={editing.difficulty || 'medium'} onChange={(e) => setEditing({ ...editing, difficulty: e.target.value as ExamDifficulty })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]">
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <input placeholder="Subject" value={editing.subjectName || ''} onChange={(e) => setEditing({ ...editing, subjectName: e.target.value })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input placeholder="Topic" value={editing.topicName || ''} onChange={(e) => setEditing({ ...editing, topicName: e.target.value })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input placeholder="Language" value={editing.language || 'English'} onChange={(e) => setEditing({ ...editing, language: e.target.value })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </div>
            {editing.questionType === 'passage' && (
              <textarea rows={3} placeholder="Reading passage / context..." value={editing.passageText || ''} onChange={(e) => setEditing({ ...editing, passageText: e.target.value })} className="w-full border p-2.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />
            )}
            <textarea rows={3} placeholder="Question prompt (Unicode & math symbols supported: √, π, x², ≤, বাংলা, Kokborok)..." value={editing.questionText || ''} onChange={(e) => setEditing({ ...editing, questionText: e.target.value })} className="w-full border p-2.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />
            <input placeholder="Optional Question Image URL (https://... or /api/media/...)" value={editing.questionImageUrl || ''} onChange={(e) => setEditing({ ...editing, questionImageUrl: e.target.value })} className="min-h-[38px] w-full border px-2.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />

            {editing.questionType === 'numerical' ? (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <input type="number" step="any" placeholder="Correct Numerical Answer" value={editing.numericalAnswer ?? ''} onChange={(e) => setEditing({ ...editing, numericalAnswer: Number(e.target.value) })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <input type="number" step="any" placeholder="Tolerance (e.g. 0.01)" value={editing.numericalTolerance ?? 0} onChange={(e) => setEditing({ ...editing, numericalTolerance: Number(e.target.value) })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-[#64748B]">Answer Options (check correct option{editing.questionType === 'multiple_mcq' ? 's' : ''})</p>
                {(editing.options || []).map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type={editing.questionType === 'multiple_mcq' ? 'checkbox' : 'radio'}
                      name="correctOpt"
                      checked={opt.isCorrect}
                      onChange={(e) => {
                        const next = (editing.options || []).map((o, i) =>
                          editing.questionType === 'multiple_mcq'
                            ? i === idx ? { ...o, isCorrect: e.target.checked } : o
                            : { ...o, isCorrect: i === idx }
                        );
                        setEditing({ ...editing, options: next });
                      }}
                    />
                    <span className="w-5 font-mono text-xs font-semibold">{String.fromCharCode(65 + idx)}</span>
                    <input
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...(editing.options || [])];
                        next[idx] = { ...next[idx], text: e.target.value };
                        setEditing({ ...editing, options: next });
                      }}
                      placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                      className="min-h-[36px] flex-1 border px-2.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]"
                    />
                  </div>
                ))}
              </div>
            )}

            <textarea rows={2} placeholder="Detailed explanation..." value={editing.explanation || ''} onChange={(e) => setEditing({ ...editing, explanation: e.target.value })} className="w-full border p-2.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
              <input type="number" step="0.25" placeholder="+Marks" value={editing.positiveMarks ?? 1} onChange={(e) => setEditing({ ...editing, positiveMarks: Number(e.target.value) })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input type="number" step="0.05" placeholder="-Marks" value={editing.negativeMarks ?? 0.25} onChange={(e) => setEditing({ ...editing, negativeMarks: Number(e.target.value) })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input type="number" placeholder="Exam Year" value={editing.examYear ?? ''} onChange={(e) => setEditing({ ...editing, examYear: e.target.value ? Number(e.target.value) : null })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
              <input placeholder="Source Reference" value={editing.sourceReference || ''} onChange={(e) => setEditing({ ...editing, sourceReference: e.target.value })} className="min-h-[38px] border px-2.5 bg-[#FAF9F6] dark:bg-[#0B132B]" />
            </div>
            {saveError&&<p role="alert" className="border border-rose-300 bg-rose-50 p-2 text-xs text-rose-800">{saveError}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="border px-4 py-2 text-xs">Cancel</button>
              <button type="button" disabled={savingQ} onClick={saveQuestion} className="bg-[#0B132B] px-5 py-2 text-xs font-semibold text-[#FAF9F6] disabled:opacity-50 dark:bg-[#D4AF37] dark:text-[#0B132B]">
                {savingQ ? 'Saving…' : 'Save Question'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VERIFICATION & AUDITED RESCORE MODAL */}
      {batchIntent&&(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Confirm batch question review">
          <div className="w-full max-w-lg space-y-4 rounded-xl border bg-white p-5 text-[#0B132B] dark:bg-[#0E1833] dark:text-white">
            <h3 className="text-lg font-semibold">{batchIntent.status==='published'?'Batch Publish':'Batch Verify'} {batchIntent.ids.length} question(s)</h3>
            <p className="text-sm text-[#64748B] dark:text-slate-300">Review the selected questions first. This will update their status and record your review in the audit log.</p>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={batchConfirmed} disabled={reviewBusy} onChange={e=>setBatchConfirmed(e.target.checked)}/> I confirm I have checked the answer keys and factual content of every selected question.</label>
            {reviewError&&<p role="alert" className="rounded border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">{reviewError}</p>}
            <div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={reviewBusy} onClick={()=>{setBatchIntent(null);setReviewError('');}} className="rounded border px-4 py-2 text-sm">Cancel</button><button type="button" disabled={reviewBusy} onClick={handleBatchVerify} className="rounded bg-[#0B132B] px-4 py-2 text-sm font-semibold text-white dark:bg-[#D4AF37] dark:text-[#0B132B] disabled:opacity-50">{reviewBusy?'Saving…':batchIntent.status==='published'?'Confirm Publish':'Confirm Verify'}</button></div>
          </div>
        </div>
      )}
      {verifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto border border-[#0B132B]/20 bg-white p-6 dark:border-white/20 dark:bg-[#0E1833] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">Verify {verifyTarget.questionCode}</h3>
              <button type="button" disabled={reviewBusy} onClick={() => setVerifyTarget(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="border bg-[#FAF9F6] p-3 text-xs dark:bg-[#0B132B]">
              <p className="font-medium whitespace-pre-wrap">{verifyTarget.questionText}</p>
              {verifyTarget.passageText&&<p className="mt-2 whitespace-pre-wrap">{verifyTarget.passageText}</p>}
              {verifyTarget.questionImageUrl&&<img src={verifyTarget.questionImageUrl} alt="Question visual" className="mt-2 max-h-36 object-contain"/>}
              {verifyTarget.questionType==='numerical'?<p className="mt-2 font-semibold">Answer: {verifyTarget.numericalAnswer??'Missing'}</p>:<ul className="mt-2 space-y-1">{(verifyTarget.options||[]).map(o=><li key={o.id} className={o.isCorrect?'font-semibold text-emerald-700 dark:text-emerald-300':'text-[#64748B]'}>{String.fromCharCode(65+o.index)}. {o.text}{o.isCorrect?' — Answer key':''}{o.imageUrl&&<img src={o.imageUrl} alt={`Option ${String.fromCharCode(65+o.index)}`} className="max-h-24 object-contain"/>}</li>)}</ul>}
              <p className="mt-1 text-[#64748B]">Explanation: {verifyTarget.explanation || 'Missing'}</p>
              <p className="mt-0.5 text-[#64748B]">Source: {verifyTarget.sourceReference || 'Not cited'}</p>
            </div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2"><input type="checkbox" checked={vAnswer} onChange={(e) => setVAnswer(e.target.checked)} /> Answer key checked</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={vExpl} onChange={(e) => setVExpl(e.target.checked)} /> Explanation reviewed</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={vSource} onChange={(e) => setVSource(e.target.checked)} /> Source citation verified</label>
              <label className="flex items-center gap-2 font-semibold text-[#8C6D14] dark:text-[#D4AF37]">
                <input type="checkbox" checked={vHuman} onChange={(e) => setVHuman(e.target.checked)} /> I confirm human factual review (required for Verified / Published)
              </label>
            </div>
            {reviewError&&<p role="alert" className="border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">{reviewError}</p>}
            <textarea rows={2} maxLength={3000} placeholder="Reviewer notes..." value={vNotes} onChange={(e) => setVNotes(e.target.value)} className="w-full border p-2 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={reviewBusy} onClick={() => submitVerify('verified')} className="bg-blue-700 px-3 py-2 text-xs font-semibold text-white">Approve (Verified)</button>
              <button type="button" disabled={reviewBusy} onClick={() => submitVerify('published')} className="bg-emerald-700 px-3 py-2 text-xs font-semibold text-white">Publish</button>
              <button type="button" disabled={reviewBusy} onClick={() => submitVerify('rejected')} className="bg-rose-700 px-3 py-2 text-xs font-semibold text-white">Reject / Request Fix</button>
            </div>
            <div className="border-t pt-3 space-y-2">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Audited Rescore (if published answer key changed)
              </p>
              <div className="flex gap-2">
                <input placeholder="Audit reason for rescore..." value={rescoreReason} onChange={(e) => setRescoreReason(e.target.value)} className="flex-1 border px-2.5 py-1.5 text-xs bg-[#FAF9F6] dark:bg-[#0B132B]" />
                <button type="button" disabled title="Historical student results are preserved; production rescoring is not enabled." onClick={submitRescore} className="bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40">Rescore unavailable</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
