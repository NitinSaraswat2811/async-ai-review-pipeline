import { useRef, useState } from 'react';
import {
  submitCodeReview,
  submitGithubReview,
  submitPdfReview,
} from '../api/reviews';

const INPUT_TABS = [
  { id: 'code', label: 'Code Snippet' },
  { id: 'github_repo', label: 'GitHub Repo' },
  { id: 'pdf', label: 'PDF Upload' },
];

const LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'java',
  'go',
  'cpp',
  'c',
  'sql',
];

const EXT_TO_LANG = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  java: 'java',
  go: 'go',
  cpp: 'cpp',
  cc: 'cpp',
  c: 'c',
  sql: 'sql',
};

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB (matches Multer limit)
const MAX_CODE_FILE_BYTES = 500 * 1024; // 500 KB safety cap for editor

const SAMPLE_CODE = `const express = require('express');
const router = express.Router();
const db = require('../db');

const JWT_SECRET = "my-hardcoded-secret-123";

router.post('/login', async (req, res) => {
  var email = req.body.email;
  var password = req.body.password;

  const query = "SELECT * FROM users WHERE email = '" + email + "' AND password = '" + password + "'";
  const result = await db.query(query);

  if (result.rows.length > 0) {
    res.send({ ok: true, user: result.rows[0], secret: JWT_SECRET });
  } else {
    res.send({ ok: false, msg: "bad login" });
  }
});

module.exports = router;`;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SubmitPanel({ activeTab, onTabChange, onSubmitted }) {
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState('javascript');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [pdfFile, setPdfFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const codeFileInputRef = useRef(null);
  const pdfFileInputRef = useRef(null);

  function handleTabSwitch(tabId) {
    onTabChange(tabId);
    setError('');
  }

  function handleLoadSample() {
    setTitle('Login Route Security Check');
    setLanguage('javascript');
    setContent(SAMPLE_CODE);
    setError('');
  }

  async function handleCodeFilePicked(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_CODE_FILE_BYTES) {
      setError(`Code file is too large (${formatBytes(file.size)}). Keep it under 500 KB.`);
      return;
    }

    try {
      const text = await file.text();
      setContent(text);
      const ext = file.name.split('.').pop()?.toLowerCase();
      if (ext && EXT_TO_LANG[ext]) setLanguage(EXT_TO_LANG[ext]);
      if (!title.trim()) setTitle(`Review: ${file.name}`);
      setError('');
    } catch {
      setError('Could not read that file. Try pasting the code directly.');
    }
  }

  function validateAndSetPdf(file) {
    if (!file) return;
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

    if (!isPdf) {
      setError('Only .pdf files are supported for PDF review.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError(`PDF exceeds the 5 MB limit (${formatBytes(file.size)}).`);
      return;
    }

    setPdfFile(file);
    if (!title.trim()) setTitle(file.name.replace(/\.pdf$/i, ''));
    setError('');
  }

  function handlePdfInputChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    validateAndSetPdf(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    validateAndSetPdf(file);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Please enter a title for this review.');
      return;
    }

    if (activeTab === 'code' && !content.trim()) {
      setError('Paste a code snippet, load a sample, or upload a code file.');
      return;
    }

    if (activeTab === 'github_repo') {
      const url = sourceUrl.trim();
      if (!/^https:\/\/github\.com\/[^/\s]+\/[^/\s#?]+/i.test(url)) {
        setError('Enter a valid public GitHub repo URL (e.g. https://github.com/owner/repo).');
        return;
      }
    }

    if (activeTab === 'pdf' && !pdfFile) {
      setError('Select or drop a PDF file (max 5 MB).');
      return;
    }

    setSubmitting(true);
    try {
      let res;
      if (activeTab === 'code') {
        res = await submitCodeReview({
          title: cleanTitle,
          language,
          content,
        });
      } else if (activeTab === 'github_repo') {
        res = await submitGithubReview({
          title: cleanTitle,
          sourceUrl: sourceUrl.trim(),
        });
      } else {
        res = await submitPdfReview({
          title: cleanTitle,
          file: pdfFile,
        });
      }

      setTitle('');
      setContent('');
      setSourceUrl('');
      setPdfFile(null);
      onSubmitted?.(res);
    } catch (err) {
      if (err.status === 413) {
        setError('Upload rejected: file exceeds the 5 MB server limit.');
      } else if (err.status === 503) {
        setError('Queue service is unavailable (check Redis / backend worker).');
      } else {
        setError(err.message || 'Failed to queue review. Is the backend running on port 5000?');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <h2 className="text-xl font-semibold tracking-tight">Start a new review</h2>
      <p className="text-sm text-zinc-400 mt-1">
        Choose an input type to queue an asynchronous AI review.
      </p>

      {/* 3 Mode Tabs */}
      <div className="mt-6 inline-flex p-1 rounded-lg bg-zinc-900 border border-zinc-800 gap-1">
        {INPUT_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabSwitch(tab.id)}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition cursor-pointer ${
              activeTab === tab.id
                ? 'bg-zinc-100 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Form Card */}
      <form
        onSubmit={handleSubmit}
        className="mt-5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 space-y-5"
      >
        {/* Title (shared across all 3 modes) */}
        <div>
          <label className="block text-xs font-medium text-zinc-400 mb-1.5">
            Review Title
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              activeTab === 'code'
                ? 'e.g. Login Route Security Check'
                : activeTab === 'github_repo'
                ? 'e.g. Express API Repo Audit'
                : 'e.g. Resume Review'
            }
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
          />
        </div>

        {/* CODE MODE */}
        {activeTab === 'code' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-zinc-400">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                >
                  {LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={codeFileInputRef}
                  type="file"
                  accept=".js,.jsx,.ts,.tsx,.py,.java,.go,.cpp,.cc,.c,.sql,.txt"
                  onChange={handleCodeFilePicked}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => codeFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
                >
                  Load from file
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-zinc-200 hover:bg-zinc-800 transition cursor-pointer"
                >
                  Load sample code
                </button>
              </div>
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={12}
              spellCheck={false}
              placeholder="Paste your code here or use 'Load from file' above..."
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
          </div>
        )}

        {/* GITHUB REPO MODE */}
        {activeTab === 'github_repo' && (
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">
              Public GitHub Repository URL
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://github.com/owner/repository"
              className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3.5 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
            <p className="mt-2 text-xs text-zinc-500">
              Scans supported source files from the repository asynchronously in the worker queue.
            </p>
          </div>
        )}

        {/* PDF UPLOAD MODE */}
        {activeTab === 'pdf' && (
          <div>
            <input
              ref={pdfFileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfInputChange}
              className="hidden"
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              onClick={() => pdfFileInputRef.current?.click()}
              className={`rounded-xl border border-dashed p-8 text-center transition cursor-pointer ${
                dragActive
                  ? 'border-zinc-300 bg-zinc-800/60'
                  : 'border-zinc-700 bg-zinc-950/60 hover:border-zinc-500'
              }`}
            >
              {pdfFile ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-zinc-100">{pdfFile.name}</p>
                  <p className="text-xs text-zinc-400">{formatBytes(pdfFile.size)}</p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPdfFile(null);
                    }}
                    className="mt-1 text-xs text-red-400 hover:text-red-300 underline cursor-pointer"
                  >
                    Remove file
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-sm text-zinc-200">
                    Drop a PDF here, or <span className="underline">click to browse</span>
                  </p>
                  <p className="text-xs text-zinc-500">PDF only • Max 5 MB</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Inline Error */}
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Submit Button */}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2 rounded-lg bg-zinc-100 text-zinc-950 text-sm font-medium hover:bg-white transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? 'Queueing...' : 'Queue Review'}
          </button>
        </div>
      </form>
    </div>
  );
}
