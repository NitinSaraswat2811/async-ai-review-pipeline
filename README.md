# Async AI Review Pipeline

An asynchronous, queue-backed full-stack app that accepts **raw code snippets**, **GitHub repositories**, and **PDF documents** and runs structured AI code/document reviews without blocking HTTP requests.

Built with Node.js, Express, MongoDB, Redis/BullMQ, the Groq API, and a React + Vite + Tailwind CSS v4 dashboard.

> **Project Status:** Core backend pipeline and React + Vite review dashboard are complete and tested locally. Production deployment and minor polish items are next.

---

## Why This Architecture?

LLM inference and repository fetching can take several seconds and are sensitive to external rate limits. Running them synchronously inside an HTTP request handler ties up connections and leads to timeouts under load.

Instead, this service decouples **ingestion** from **processing**:

1. **Client** submits a job to `POST /api/reviews`.
2. **Express API** validates the payload, stores the job in **MongoDB** (with status `QUEUED`), pushes only a lightweight `{ jobId }` onto a **Redis / BullMQ** queue, and responds immediately with `202 Accepted`.
3. **Background Worker** picks up the `jobId`, loads the job from MongoDB, builds the context (code string, bundled GitHub repo files, or extracted PDF text), and calls the **Groq API**.
4. **Worker** normalizes the JSON review output, writes it back to MongoDB, and updates status to `COMPLETED` (or `FAILED` on unrecoverable errors).
5. **Client** polls `GET /api/reviews/:id` for status, progress, and the final structured report.

> Keeping only `{ jobId }` in Redis keeps queue payloads small and fast, even for multi-MB PDF uploads or large repositories.

---

## Features & Engineering Guardrails

### Backend Pipeline (`backend/`)
- **Polymorphic Ingestion (`POST /api/reviews`)** — Supports three `inputType` modes through one unified endpoint:
  - `code` — Raw code snippets with language normalization and SHA-256 `contentHash` fingerprinting (stored for deduplication/caching).
  - `github_repo` — Validates and normalizes HTTPS GitHub URLs, filters/sorts relevant source files via the GitHub API, and bundles them within strict token/size budgets.
  - `pdf` — Multipart uploads handled via Multer with unique UUID-based filenames on disk and `pdf-parse` text extraction.
- **Cost & Payload Caps**
  - GitHub repository bundle limit: **12 files** and **28,000 characters** max per job.
  - PDF text extraction cap: **28,000 characters** max per job.
  - PDF upload validation: `.pdf` extension + `application/pdf` MIME filter and **5 MB** max size (`413` on overflow, clean JSON errors on invalid uploads).
- **Queue Reliability**
  - MongoDB `_id` is reused as the BullMQ `jobId` to prevent duplicate queue entries.
  - If enqueueing to Redis fails, the persisted job is rolled back to `FAILED` and the API returns `503 Service Unavailable`.
  - Safe pagination (`limit` capped at `50`) and status-filter validation on `GET /api/reviews`.
  - `USE_MOCK_AI=true` mode isolates backend infrastructure benchmarking from external LLM rate limits.

### Frontend Dashboard (`frontend/`)
- **Unified 3-Mode Submission Panel (`SubmitPanel.jsx`)**
  - **Code Snippet:** Language selector, paste editor, sample vulnerable route loader, and local file loader (`.js`, `.ts`, `.py`, `.java`, etc. up to 500 KB).
  - **GitHub Repo:** Client-side HTTPS GitHub repository URL validation.
  - **PDF Upload:** Drag-and-drop or browse picker with `.pdf` type and **5 MB** client-side size validation.
- **Scrollable Paginated History Sidebar** — Fixed left sidebar with type tags (`CODE` / `REPO` / `PDF`), status dots, review scores, custom dark scrollbar, and `Prev / Next` pagination (15 jobs per page).
- **Live Status & Auto-Polling** — Top-bar `/health` status pill and automatic 2-second polling (`GET /api/reviews/:id`) while a selected job is `QUEUED` or `PROCESSING`, syncing the sidebar once it finishes.
- **Structured Report View (`ReportView.jsx`)** — Color-coded score badge (`/100`), summary, clickable severity count/filter pills (`High`, `Medium`, `Low`, and `Critical` if returned), highlighted `Suggestion` box on each issue card, and automatic **`By Severity` / `By File`** toggle with file filter chips for multi-file reviews.
- **Proxy-Ready API Layer (`src/api/reviews.js`)** — Uses Vite's dev proxy for `/api` and `/health` locally (no `frontend/.env` required) and supports `VITE_API_BASE_URL` for deployed builds.

---

## Project Structure

```text
async-ai-review-pipeline/
├── .gitignore
├── README.md
├── backend/
│   ├── scripts/
│   │   └── loadTest.js
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js
│   │   │   └── redis.js
│   │   ├── controllers/
│   │   │   └── reviewController.js
│   │   ├── middleware/
│   │   │   └── uploadMiddleware.js
│   │   ├── models/
│   │   │   └── ReviewModel.js
│   │   ├── queues/
│   │   │   └── reviewQueue.js
│   │   ├── routes/
│   │   │   └── reviewRoutes.js
│   │   ├── services/
│   │   │   ├── aiReviewService.js
│   │   │   └── githubService.js
│   │   └── workers/
│   │       └── reviewWorker.js
│   ├── uploads/             # Auto-created at runtime (gitignored)
│   └── package.json
└── frontend/
    ├── .gitignore
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── api/
        │   └── reviews.js
        ├── components/
        │   ├── ReportView.jsx
        │   └── SubmitPanel.jsx
        ├── App.jsx
        ├── index.css
        └── main.jsx
```

---

## API Reference

### Health Check
`GET /health`

Returns server status, uptime, and current ISO timestamp.

### Create Review Job
`POST /api/reviews` -> `202 Accepted`

**Response:**
```json
{
  "jobId": "6b2a34f1938497a3e3fea874",
  "status": "QUEUED",
  "createdAt": "2026-12-22T08:29:37.575Z"
}
```

**Raw Code (`application/json`):**
```json
{
  "title": "Auth Middleware Review",
  "inputType": "code",
  "language": "javascript",
  "content": "function add(a, b) { return a + b; }"
}
```

**GitHub Repository (`application/json`):**
```json
{
  "title": "Repo Audit",
  "inputType": "github_repo",
  "sourceUrl": "https://github.com/NitinSaraswat2811/async-ai-review-pipeline"
}
```

**PDF Upload (`multipart/form-data`):**
```powershell
curl.exe -X POST "http://localhost:5000/api/reviews" `
  -F "title=PDF Review" `
  -F "inputType=pdf" `
  -F "file=@path/to/document.pdf;type=application/pdf"
```

### Get Job Status & Result
`GET /api/reviews/:id` -> `200 OK`

Returns the full job document including `status` (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`), `progress`, `attempts`, timestamps, `error`, and `result`:
```json
{
  "job": {
    "_id": "...",
    "title": "PDF Review",
    "inputType": "pdf",
    "status": "COMPLETED",
    "progress": 100,
    "result": {
      "summary": "...",
      "score": 85,
      "filesReviewed": ["document.pdf"],
      "issues": [
        {
          "severity": "medium",
          "file": "document.pdf",
          "message": "...",
          "suggestion": "..."
        }
      ]
    }
  }
}
```

### List Review Jobs
`GET /api/reviews?status=COMPLETED&page=1&limit=20` -> `200 OK`

- `status` (optional): `QUEUED`, `PROCESSING`, `COMPLETED`, or `FAILED`
- `page` (optional): defaults to `1`
- `limit` (optional): defaults to `20`, capped at `50`
- Omits the heavy `content` field from list responses for lightweight payloads.

---

## Performance Benchmarks (Local)

All numbers below were measured on a local development environment (Windows + Docker-backed services) to keep claims reproducible.

### 1. Async Ingestion Load Test
Command: `node scripts/loadTest.js` (`USE_MOCK_AI=true` to avoid external Groq rate limits distorting backend ingestion metrics)

| Metric | Result |
| :--- | :--- |
| Requests Sent / Concurrency | 50 / 10 |
| Ingestion Accepted / Failed | 50 (`202 Accepted`) / 0 failed |
| Burst Throughput | 247.6 req/s |
| Ingestion Latency (p50 / p95 / max) | 17.7 ms / 93.9 ms / 115.2 ms |
| Worker `COMPLETED` Delta | +50 (5 -> 55) |

### 2. Live End-to-End PDF Review Sample
Run with `USE_MOCK_AI=false` (live Groq API) on a ~100 KB (`102,204` bytes) PDF document:

| Metric | Result |
| :--- | :--- |
| Queue-to-Worker Pickup (`startedAt - createdAt`) | 64 ms |
| Total Completion Time (`completedAt - createdAt`) | ~2.06 s (1 attempt) |

---

## Running Locally

### Prerequisites
- **Node.js** v18+ (required for built-in `fetch` used in `loadTest.js`)
- **MongoDB** (local instance or Docker container)
- **Redis** (local instance or Docker container)
- **Groq API key** (required when `USE_MOCK_AI=false`)

### 1. Backend Setup & Run

1. **Clone the repository and move into `backend/`:**
   ```bash
   git clone https://github.com/NitinSaraswat2811/async-ai-review-pipeline.git
   cd async-ai-review-pipeline/backend
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create `backend/.env`:**
   Add your environment variables matching the exact keys read in `src/config/db.js`, `src/config/redis.js`, and `src/services/aiReviewService.js`:
   - `PORT=5000`
   - MongoDB connection URI
   - Redis connection URL / host settings
   - Groq API key
   - `USE_MOCK_AI=false` *(set to `true` only while running load tests)*

4. **Start the API server and worker (in two separate terminals):**
   Run both from `async-ai-review-pipeline/backend` using the start scripts defined in `backend/package.json` (ensure MongoDB and Redis are already running).

5. **Verify the backend is up:**
   ```bash
   curl http://localhost:5000/health
   ```
   You should get a JSON response with `"status": "ok"`.

### 2. Frontend Setup & Run

1. **Open a third terminal and move into `frontend/`:**
   ```bash
   cd async-ai-review-pipeline/frontend
   npm install
   npm run dev
   ```

2. **Open the dashboard:**
   Visit `http://localhost:5173`. In local dev, `vite.config.js` proxies `/api` and `/health` to the backend on port `5000`, so no `frontend/.env` file is needed. *(When deploying later, set `VITE_API_BASE_URL` to your deployed API URL — never put secrets in `VITE_*` variables.)*

### 3. *(Optional)* Run the Ingestion Benchmark
Set `USE_MOCK_AI=true` in `backend/.env`, restart both the API server and worker, then run from `backend/`:
```bash
node scripts/loadTest.js
```
Switch `USE_MOCK_AI=false` back and restart both services once done.

> **Note:** Keep `.env`, `node_modules/`, and `uploads/` listed in `.gitignore` so secrets and uploaded PDFs are never committed.

---

## Roadmap

- [x] React + Vite dashboard for submitting reviews, polling live status, and browsing history
- [ ] Sidebar status & input-type filter controls
- [ ] Automatic cleanup of temporary uploaded PDFs after job completion or permanent failure
- [ ] `contentHash` caching to return prior `COMPLETED` results for duplicate code submissions
- [ ] PDF prompt adaptation (distinguishing source code PDFs vs technical docs/resumes)
- [ ] `DELETE /api/reviews/:id` endpoint and stale-job recovery for interrupted workers
- [ ] Production deployment of backend, worker, and frontend (using `VITE_API_BASE_URL`)
