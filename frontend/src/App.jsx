import { useCallback, useEffect, useRef, useState } from 'react';
import { checkHealth, getReviewById, listReviews } from './api/reviews';
import SubmitPanel from './components/SubmitPanel';
import ReportView from './components/ReportView';

const PAGE_LIMIT = 15;

const STATUS_DOT = {
  QUEUED: 'bg-zinc-400',
  PROCESSING: 'bg-sky-400 animate-pulse',
  COMPLETED: 'bg-emerald-400',
  FAILED: 'bg-red-400',
};

const TYPE_TAG = {
  code: 'CODE',
  github_repo: 'REPO',
  github: 'REPO',
  pdf: 'PDF',
};

export default function App() {
  const [health, setHealth] = useState('checking'); // checking | online | offline
  const [jobs, setJobs] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    totalJobs: 0,
    totalPages: 1,
  });
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [jobsError, setJobsError] = useState('');

  const [activeTab, setActiveTab] = useState('code');
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [selectedJobDetail, setSelectedJobDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const pageRef = useRef(1);

  const loadJobs = useCallback(async (targetPage = pageRef.current) => {
    try {
      const data = await listReviews({ page: targetPage, limit: PAGE_LIMIT });
      setJobs(data?.jobs || []);
      if (data?.pagination) {
        setPagination(data.pagination);
        pageRef.current = data.pagination.page;
      }
      setJobsError('');
    } catch (err) {
      setJobsError(err.message || 'Could not load reviews');
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  const loadJobsRef = useRef(loadJobs);
  useEffect(() => {
    loadJobsRef.current = loadJobs;
  }, [loadJobs]);

  useEffect(() => {
    let active = true;

    checkHealth()
      .then(() => {
        if (active) setHealth('online');
      })
      .catch(() => {
        if (active) setHealth('offline');
      });

    loadJobs(1);

    return () => {
      active = false;
    };
  }, [loadJobs]);

  // Fetch full job details + auto-poll while QUEUED or PROCESSING
  useEffect(() => {
    if (!selectedJobId) {
      setSelectedJobDetail(null);
      setDetailError('');
      setLoadingDetail(false);
      return;
    }

    let active = true;
    let timerId = null;

    async function fetchDetail(isFirstFetch) {
      if (isFirstFetch) {
        setLoadingDetail(true);
        setDetailError('');
      }
      try {
        const data = await getReviewById(selectedJobId);
        if (!active) return;

        const job = data?.job || data;
        setSelectedJobDetail(job);
        setDetailError('');

        if (job?.status === 'QUEUED' || job?.status === 'PROCESSING') {
          timerId = setTimeout(() => fetchDetail(false), 2000);
        } else if (!isFirstFetch) {
          // Status transitioned to COMPLETED or FAILED — sync sidebar dot & score
          loadJobsRef.current?.();
        }
      } catch (err) {
        if (!active) return;
        setDetailError(err.message || 'Could not load review details.');
      } finally {
        if (active && isFirstFetch) setLoadingDetail(false);
      }
    }

    fetchDetail(true);

    return () => {
      active = false;
      if (timerId) clearTimeout(timerId);
    };
  }, [selectedJobId]);

  function handleSubmitted(result) {
    if (result?.jobId) {
      setSelectedJobId(result.jobId);
    }
    loadJobs(1);
  }

  function handlePageChange(nextPage) {
    if (nextPage < 1 || nextPage > pagination.totalPages) return;
    setLoadingJobs(true);
    loadJobs(nextPage);
  }

  const sidebarFallbackJob = jobs.find(
    (job) => (job._id || job.id) === selectedJobId
  );
  const activeJob =
    selectedJobDetail &&
    (selectedJobDetail._id || selectedJobDetail.id) === selectedJobId
      ? selectedJobDetail
      : sidebarFallbackJob;

  return (
    <div className="h-screen overflow-hidden bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Bar */}
      <header className="h-14 shrink-0 border-b border-zinc-800 px-5 flex items-center justify-between bg-zinc-950/90">
        <div className="flex items-center gap-2.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
            Async AI Review Pipeline
          </h1>
        </div>

        <span
          className={`text-xs font-medium px-2.5 py-1 rounded-full border ${
            health === 'online'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : health === 'offline'
              ? 'border-red-500/30 bg-red-500/10 text-red-400'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400'
          }`}
        >
          {health === 'online'
            ? 'API Online'
            : health === 'offline'
            ? 'API Offline'
            : 'Checking API...'}
        </span>
      </header>

      {/* Body: Scrollable Sidebar + Scrollable Main Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: Job History */}
        <aside className="w-72 shrink-0 border-r border-zinc-800 bg-zinc-900/40 p-3 flex flex-col gap-3 min-h-0">
          <button
            type="button"
            onClick={() => setSelectedJobId(null)}
            className="w-full shrink-0 py-2 px-3 rounded-lg bg-zinc-100 text-zinc-950 text-sm font-medium hover:bg-white transition cursor-pointer"
          >
            + New Review
          </button>

          <div className="shrink-0 flex items-center justify-between px-1 pt-1">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Recent Reviews
            </span>
            {pagination.totalJobs > 0 && (
              <span className="text-[11px] text-zinc-500">
                {pagination.totalJobs} total
              </span>
            )}
          </div>

          {/* Scrollable List Container */}
          <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
            {loadingJobs && (
              <p className="text-xs text-zinc-500 px-2 py-3">Loading history...</p>
            )}

            {!loadingJobs && jobsError && (
              <p className="text-xs text-red-400 px-2 py-2">{jobsError}</p>
            )}

            {!loadingJobs && !jobsError && jobs.length === 0 && (
              <p className="text-xs text-zinc-500 px-2 py-3">
                No reviews yet. Submit your first review on the right.
              </p>
            )}

            {jobs.map((job) => {
              const id = job._id || job.id;
              const isSelected = id === selectedJobId;
              const score = job.result?.score;

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedJobId(id)}
                  className={`w-full text-left px-2.5 py-2.5 rounded-lg border transition cursor-pointer ${
                    isSelected
                      ? 'bg-zinc-800 border-zinc-700'
                      : 'bg-transparent border-transparent hover:bg-zinc-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-zinc-100 truncate">
                      {job.title || 'Untitled Review'}
                    </span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        STATUS_DOT[job.status] || 'bg-zinc-500'
                      }`}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{TYPE_TAG[job.inputType] || job.inputType}</span>
                    <span>
                      {score != null ? `Score: ${score}` : job.status}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Pagination Footer */}
          {pagination.totalPages > 1 && (
            <div className="shrink-0 pt-2 border-t border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
              <button
                type="button"
                disabled={pagination.page <= 1 || loadingJobs}
                onClick={() => handlePageChange(pagination.page - 1)}
                className="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Prev
              </button>
              <span>
                Page {pagination.page} / {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages || loadingJobs}
                onClick={() => handlePageChange(pagination.page + 1)}
                className="px-2.5 py-1 rounded border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-h-0 overflow-y-auto p-6 lg:p-8 custom-scrollbar">
          <div className="max-w-4xl mx-auto pb-8">
            {!selectedJobId ? (
              <SubmitPanel
                activeTab={activeTab}
                onTabChange={setActiveTab}
                onSubmitted={handleSubmitted}
              />
            ) : (
              <ReportView
                key={selectedJobId}
                job={activeJob}
                loading={loadingDetail}
                error={detailError}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
