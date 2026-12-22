const { fetchGithubRepoBundle } = require("./githubService");
const fs = require("fs/promises");
const path = require("path");
const pdfParse = require("pdf-parse");

const MAX_PDF_CHARS = 28000;
// aiReviewService.js `backend/src/services/` mein hai, isliye ../../uploads => backend/uploads
const uploadsDir = path.resolve(__dirname, "../../uploads");

async function extractTextFromPdf(fileMeta) {
  if (!fileMeta?.storageKey) {
    throw new Error("PDF file ka naam (storageKey) job mein missing hai.");
  }

  // path.basename sirf file ka naam rakhta hai taaki folder se bahar ki koi file na khule
  const safeFileName = path.basename(fileMeta.storageKey);
  const pdfPath = path.join(uploadsDir, safeFileName);

  // 1. Disk se PDF ko raw data mein padho
  const fileBuffer = await fs.readFile(pdfPath);

  // 2. pdf-parse se andar ka saara text nikaalo
  const parsedPdf = await pdfParse(fileBuffer);
  const extractedText = (parsedPdf.text || "").trim();

  // Agar PDF sirf photo/scan ho toh text khaali aata hai
  if (!extractedText) {
    throw new Error("Is PDF se readable text nahi mila (shayad scanned image PDF hai).");
  }

  // githubService.js ki tarah 28,000 characters ki limit
  return extractedText.slice(0, MAX_PDF_CHARS);
}


async function callGroqApi(prompt, apiKey) {
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: (process.env.GROQ_MODEL || "openai/gpt-oss-120b").trim(),
      messages: [
        {
          role: "system",
          content: "You are a senior software engineer. Return valid JSON only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      response_format: { type: "json_object" },
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Groq HTTP ${response.status}: ${errText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

function buildReviewPrompt(job, codeContext, filesReviewed = []) {
  const fileNote =
    filesReviewed.length > 0
      ? `Files analyzed: ${filesReviewed.join(", ")}`
      : `Language hint: ${job.language || "auto-detect"}`;

  return `You are a senior software engineer performing a thorough, practical code review.
Analyze the provided ${job.inputType === "github_repo" ? "GitHub repository files" : "code snippet"} for bugs, security vulnerabilities, performance bottlenecks, error-handling gaps, and maintainability.

Title: ${job.title}
${fileNote}

Return ONLY valid JSON matching this exact structure (no markdown fences, no extra commentary):
{
  "summary": "2-3 sentence overall engineering assessment",
  "score": 85,
  "issues": [
    {
      "severity": "high | medium | low",
      "file": "filename or snippet",
      "message": "Clear description of the issue",
      "suggestion": "Concrete fix or improvement"
    }
  ]
}

Rules:
- "score" must be an integer from 0 to 100.
- "severity" must be strictly "high", "medium", or "low".
- Provide 2 to 6 concrete, actionable issues grounded in the actual code.

CODE TO REVIEW:
${codeContext}`;
}

function normalizeReviewResult(rawText) {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned);

  const numericScore = Number(parsed.score);
  const safeScore = Number.isFinite(numericScore)
    ? Math.max(0, Math.min(100, Math.round(numericScore)))
    : 75;

  const allowedSeverities = new Set(["high", "medium", "low"]);
  const safeIssues = Array.isArray(parsed.issues)
    ? parsed.issues.map((item) => ({
      severity: allowedSeverities.has(String(item.severity).toLowerCase())
        ? String(item.severity).toLowerCase()
        : "medium",
      file: item.file ? String(item.file) : "snippet",
      message: String(item.message || "Code improvement recommended."),
      suggestion: item.suggestion ? String(item.suggestion) : "",
    }))
    : [];

  return {
    summary: String(parsed.summary || "Code review completed."),
    score: safeScore,
    issues: safeIssues,
  };
}

async function generateCodeReview(job) {
  if (process.env.USE_MOCK_AI === "true") {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return {
      summary: `[MOCK MODE] Baseline review completed for "${job.title}".`,
      score: 82,
      issues: [
        {
          severity: "low",
          file: "snippet",
          message: "Mock mode is enabled in .env (USE_MOCK_AI=true).",
          suggestion: "Set USE_MOCK_AI=false to run live AI analysis.",
        },
      ],
    };
  }

  let codeContext = "";
  let filesReviewed = [];

  if (job.inputType === "code") {
    codeContext = job.content;
  } else if (job.inputType === "github_repo") {
    const repoBundle = await fetchGithubRepoBundle(job.sourceUrl);
    codeContext = repoBundle.bundleText;
    filesReviewed = repoBundle.filesReviewed;
  } else if (job.inputType === "pdf") {
    codeContext = await extractTextFromPdf(job.fileMeta);
    filesReviewed = [job.fileMeta.originalName];
  } else {
    throw new Error(`Unsupported inputType: ${job.inputType}`);
  }

  const apiKey = (process.env.GROQ_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is missing in .env");
  }

  const prompt = buildReviewPrompt(job, codeContext, filesReviewed);
  const rawJson = await callGroqApi(prompt, apiKey);
  const structured = normalizeReviewResult(rawJson);

  return {
    ...structured,
    ...(filesReviewed.length > 0 ? { filesReviewed } : {}),
  };
}

module.exports = { generateCodeReview };