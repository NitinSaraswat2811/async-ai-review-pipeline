import { useMemo, useState } from 'react';

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low'];

const SEVERITY_META = {
  critical: {
    label: 'Critical',
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    border: 'border-l-rose-500',
    dot: 'bg-rose-500',
    activePill: 'border-rose-500/50 bg-rose-500/20 text-rose-200',
  },
  high: {
    label: 'High',
    badge: 'border-red-500/40 bg-red-500/15 text-red-300',
    border: 'border-l-red-500',
    dot: 'bg-red-400',
    activePill: 'border-red-500/50 bg-red-500/20 text-red-200',
  },
  medium: {
    label: 'Medium',
    badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    border: 'border-l-amber-400',
    dot: 'bg-amber-400',
    activePill: 'border-amber-500/50 bg-amber-500/20 text-amber-200',
  },
  low: {
    label: 'Low',
    badge: 'border-teal-500/40 bg-teal-500/15 text-teal-300',
    border: 'border-l-teal-400',
    dot: 'bg-teal-400',
    activePill: 'border-teal-500/50 bg-teal-500/20 text-teal-200',
  },
};

const TYPE_LABEL = {
  code: 'Code Snippet',
  github_repo: 'GitHub Repo',
  github: 'GitHub Repo',
  pdf: 'PDF Document',
};

const STATUS_BADGE = {
  QUEUED: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  PROCESSING: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
  COMPLETED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  FAILED: 'border-red-500/40 bg-red-500/15 text-red-300',
};

function normalizeSeverity(raw) {
  const value = String(raw || '').toLowerCase().trim();
  if (SEVERITY_META[value]) return value;
  return 'low';
}

function getScoreTone(score) {
  if (score >= 75) return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
  if (score >= 50) return 'border-amber-500/40 bg-amber-500/10 text-amber-300';
  return 'border-red-500/40 bg-red-500/10 text-red-300';
}

function IssueCard({ issue }) {
  const sevKey = normalizeSeverity(issue.severity);
  const meta = SEVERITY_META[sevKey];

  return (
    <article
      className={`rounded-lg border border-zinc-800 border-l-4 ${meta.border} bg-zinc-900/60 p-4 space-y-3`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold uppercase tracking-wide ${meta.badge}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
          </span>

          {issue.file && (
            <code className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-300 break-all">
              {issue.file}
            </code>
          )}
        </div>
      </div>

      {/* Vulnerability / Finding Message */}
      <p className="text-sm leading-relaxed text-zinc-100">
        {issue.message || 'No issue description provided.'}
      </p>

      {/* AI Suggestion Box */}
      {issue.suggestion && (
        <div className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 mb-1">
            Suggestion
          </div>
          <p className="text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap">
            {issue.suggestion}
          </p>
        </div>
      )}
    </article>
  );
}

export default function ReportView({ job, loading, error }) {
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [fileFilter, setFileFilter] = useState('ALL');
  const [groupBy, setGroupBy] = useState('severity'); // severity | file

  const issues = useMemo(
    () => (Array.isArray(job?.result?.issues) ? job.result.issues : []),
    [job]
  );

  const counts = useMemo(() => {
    const map = { critical: 0, high: 0, medium: 0, low: 0 };
    issues.forEach((item) => {
      const key = normalizeSeverity(item.severity);
      map[key] += 1;
    });
    return map;
  }, [issues]);

  const uniqueFiles = useMemo(() => {
    const set = new Set();
    issues.forEach((item) => {
      if (item.file) set.add(item.file);
    });
    return Array.from(set);
  }, [issues]);

  const filteredIssues = useMemo(() => {
    const list = issues.filter((item) => {
      const matchesSeverity =
        severityFilter === 'ALL' || normalizeSeverity(item.severity) === severityFilter;
      const matchesFile = fileFilter === 'ALL' || item.file === fileFilter;
      return matchesSeverity && matchesFile;
    });

    return [...list].sort(
      (a, b) =>
        SEVERITY_ORDER.indexOf(normalizeSeverity(a.severity)) -
        SEVERITY_ORDER.indexOf(normalizeSeverity(b.severity))
    );
  }, [issues, severityFilter, fileFilter]);

  const groupedByFile = useMemo(() => {
    const groups = {};
    filteredIssues.forEach((item) => {
      const key = item.file || 'General';
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    });
    return Object.entries(groups);
  }, [filteredIssues]);

  if (loading && !job) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-sm text-zinc-400">
        Loading review details...
      </div>
    );
  }

  if (error && !job) {
    return (
      <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!job) return null;

  const status = job.status || 'QUEUED';
  const score = job.result?.score;
  const filesCount = Array.isArray(job.result?.filesReviewed)
    ? job.result.filesReviewed.length
    : typeof job.result?.filesReviewed === 'number'
    ? job.result.filesReviewed
    : null;
  const hasMultipleFiles = uniqueFiles.length > 1;
  const visibleSeverities = ['high', 'medium', 'low'];
  if (counts.critical > 0) visibleSeverities.unshift('critical');

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wider px-2 py-0.5 rounded border border-zinc-700 bg-zinc-950 text-zinc-300">
                {TYPE_LABEL[job.inputType] || job.inputType}
              </span>
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  STATUS_BADGE[status] || STATUS_BADGE.QUEUED
                }`}
              >
                {status}
              </span>
              {filesCount != null && (
                <span className="text-xs text-zinc-400">
                  {filesCount} {filesCount === 1 ? 'file' : 'files'} reviewed
                </span>
              )}
            </div>

            <h2 className="text-xl font-semibold tracking-tight text-zinc-100 break-words">
              {job.title || 'Untitled Review'}
            </h2>

            {job.createdAt && (
              <p className="text-xs text-zinc-500">
                Submitted {new Date(job.createdAt).toLocaleString()}
              </p>
            )}
          </div>

          {/* Score Badge */}
          {score != null && (
            <div
              className={`shrink-0 rounded-xl border px-4 py-2.5 text-center min-w-[92px] ${getScoreTone(
                score
              )}`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
                Score
              </div>
              <div className="text-2xl font-bold leading-tight">
                {score}
                <span className="text-xs font-medium opacity-70">/100</span>
              </div>
            </div>
          )}
        </div>

        {/* Inline Error Warning (if background refetch fails) */}
        {error && (
          <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Active Processing Banner */}
        {(status === 'QUEUED' || status === 'PROCESSING') && (
          <div className="mt-5 rounded-lg border border-sky-500/25 bg-sky-500/10 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-sky-200">
              <span className="font-medium">
                {status === 'QUEUED'
                  ? 'Waiting in BullMQ queue for worker...'
                  : 'AI worker is analyzing your submission...'}
              </span>
              {typeof job.progress === 'number' && <span>{job.progress}%</span>}
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-300 animate-pulse"
                style={{
                  width: `${
                    typeof job.progress === 'number' && job.progress > 0
                      ? Math.min(job.progress, 100)
                      : status === 'PROCESSING'
                      ? 55
                      : 18
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Failed State */}
        {status === 'FAILED' && (
          <div className="mt-5 rounded-lg border border-red-500/30 bg-red-500/10 p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-red-300 mb-1">
              Review Failed
            </div>
            <p className="text-sm text-red-200">
              {job.error || job.errorMessage || 'The worker failed to complete this review job.'}
            </p>
          </div>
        )}

        {/* Summary */}
        {job.result?.summary && (
          <div className="mt-5 pt-5 border-t border-zinc-800">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
              Summary
            </h3>
            <p className="text-sm leading-relaxed text-zinc-200 whitespace-pre-wrap">
              {job.result.summary}
            </p>
          </div>
        )}
      </section>

      {/* Findings & Suggestions Section */}
      {status === 'COMPLETED' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-zinc-100">
              Findings &amp; Suggestions{' '}
              <span className="text-zinc-500 font-normal">({issues.length})</span>
            </h3>

            {hasMultipleFiles && (
              <div className="inline-flex rounded-lg border border-zinc-800 bg-zinc-900 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setGroupBy('severity')}
                  className={`px-3 py-1 rounded-md transition cursor-pointer ${
                    groupBy === 'severity'
                      ? 'bg-zinc-100 text-zinc-950 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  By Severity
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy('file')}
                  className={`px-3 py-1 rounded-md transition cursor-pointer ${
                    groupBy === 'file'
                      ? 'bg-zinc-100 text-zinc-950 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  By File
                </button>
              </div>
            )}
          </div>

          {/* Severity Count / Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSeverityFilter('ALL')}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                severityFilter === 'ALL'
                  ? 'border-zinc-500 bg-zinc-100 text-zinc-950'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              All ({issues.length})
            </button>

            {visibleSeverities.map((sev) => {
              const meta = SEVERITY_META[sev];
              const isActive = severityFilter === sev;
              return (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(isActive ? 'ALL' : sev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
                    isActive
                      ? meta.activePill
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                  {meta.label} ({counts[sev]})
                </button>
              );
            })}
          </div>

          {/* File Filter Chips (auto-shown for multi-file reviews) */}
          {hasMultipleFiles && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFileFilter('ALL')}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-mono transition cursor-pointer ${
                  fileFilter === 'ALL'
                    ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                All files
              </button>
              {uniqueFiles.map((file) => (
                <button
                  key={file}
                  type="button"
                  onClick={() => setFileFilter(fileFilter === file ? 'ALL' : file)}
                  className={`px-2.5 py-1 rounded-md border text-[11px] font-mono transition cursor-pointer ${
                    fileFilter === file
                      ? 'border-zinc-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {file}
                </button>
              ))}
            </div>
          )}

          {/* Issue Cards */}
          {issues.length === 0 ? (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-6 text-sm text-emerald-300">
              No vulnerabilities or issues reported in this review.
            </div>
          ) : filteredIssues.length === 0 ? (
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-6 text-sm text-zinc-400">
              No issues match the selected filters.
            </div>
          ) : groupBy === 'file' && hasMultipleFiles ? (
            <div className="space-y-5">
              {groupedByFile.map(([file, fileIssues]) => (
                <div key={file} className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs border-b border-zinc-800 pb-1.5">
                    <code className="font-mono text-zinc-200">{file}</code>
                    <span className="text-zinc-500">
                      {fileIssues.length} {fileIssues.length === 1 ? 'issue' : 'issues'}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {fileIssues.map((issue, idx) => (
                      <IssueCard key={`${file}-${idx}`} issue={issue} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIssues.map((issue, idx) => (
                <IssueCard key={`${issue.file || 'item'}-${idx}`} issue={issue} />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
