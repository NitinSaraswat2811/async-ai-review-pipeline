const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, options);
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const error = new Error(data?.error || data?.message || `Request failed (${res.status})`);
    error.status = res.status;
    error.data = data;
    throw error;
  }

  return data;
}

// GET /health -> { status, uptime, timestamp }
export function checkHealth() {
  return request('/health');
}

// POST /api/reviews (code) -> 202 { jobId, status, createdAt }
export function submitCodeReview({ title, language, content }) {
  return request('/api/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, inputType: 'code', language, content }),
  });
}

// POST /api/reviews (github_repo) -> 202 { jobId, status, createdAt }
export function submitGithubReview({ title, sourceUrl }) {
  return request('/api/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, inputType: 'github_repo', sourceUrl }),
  });
}

// POST /api/reviews (pdf) -> 202 { jobId, status, createdAt }
// Do not set Content-Type manually; browser adds the multipart boundary for Multer
export function submitPdfReview({ title, file }) {
  const formData = new FormData();
  formData.append('title', title);
  formData.append('inputType', 'pdf');
  formData.append('file', file);

  return request('/api/reviews', {
    method: 'POST',
    body: formData,
  });
}

// GET /api/reviews -> { pagination: { page, limit, totalJobs, totalPages }, jobs: [...] }
export function listReviews({ page = 1, limit = 10, status = '' } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (status && status !== 'ALL') params.set('status', status);

  return request(`/api/reviews?${params.toString()}`);
}

// GET /api/reviews/:id -> { job: { ... } }
export function getReviewById(jobId) {
  return request(`/api/reviews/${encodeURIComponent(jobId)}`);
}
