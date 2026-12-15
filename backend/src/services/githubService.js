const IGNORED_DIRS = [
  "node_modules/",
  ".git/",
  "dist/",
  "build/",
  ".next/",
  "coverage/",
  "vendor/",
  "__pycache__/",
];

const IGNORED_FILES = [
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "composer.lock",
];

const ALLOWED_EXTENSIONS = [
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".java",
  ".go",
  ".rs",
  ".cpp",
  ".c",
  ".cs",
  ".php",
  ".rb",
  ".html",
  ".css",
  ".json",
  ".yml",
  ".yaml",
  ".md",
];

const MAX_FILES = 12;
const MAX_TOTAL_CHARS = 28000;

function parseGithubUrl(repoUrl) {
  let parsed;
  try {
    parsed = new URL(repoUrl.trim());
  } catch {
    throw new Error("Invalid GitHub repository URL.");
  }

  if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") {
    throw new Error("URL must point to github.com.");
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error("GitHub URL must include both owner and repository name.");
  }

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  return { owner, repo };
}

function getGithubHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "async-ai-review-pipeline",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function isRelevantCodeFile(filePath) {
  const lower = filePath.toLowerCase();
  if (IGNORED_DIRS.some((dir) => lower.includes(dir))) return false;

  const fileName = lower.split("/").pop();
  if (IGNORED_FILES.includes(fileName)) return false;
  if (fileName.endsWith(".min.js") || fileName.endsWith(".min.css")) return false;

  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function scoreFilePriority(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.startsWith("src/")) return 1;
  if (/(controller|route|service|model|worker|middleware|api)/.test(lower)) return 2;
  if (/(server|app|index|main)\.(js|ts|py|java|go)$/.test(lower)) return 3;
  if (lower === "package.json" || lower === "readme.md") return 4;
  return 5;
}

async function fetchGithubRepoBundle(repoUrl) {
  const { owner, repo } = parseGithubUrl(repoUrl);
  const headers = getGithubHeaders();

  const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers,
  });
  if (!repoRes.ok) {
    throw new Error(
      `GitHub repo fetch failed (${repoRes.status}): Make sure the repository is public.`
    );
  }
  const repoMeta = await repoRes.json();
  const defaultBranch = repoMeta.default_branch || "main";

  const treeRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`,
    { headers }
  );
  if (!treeRes.ok) {
    throw new Error(`Failed to fetch repository file tree (${treeRes.status}).`);
  }
  const treeData = await treeRes.json();

  const candidateFiles = (treeData.tree || [])
    .filter((item) => item.type === "blob" && isRelevantCodeFile(item.path))
    .sort((a, b) => scoreFilePriority(a.path) - scoreFilePriority(b.path))
    .slice(0, MAX_FILES);

  if (candidateFiles.length === 0) {
    throw new Error("No supported source code files found in this repository.");
  }

  let totalChars = 0;
  const fetchedFiles = [];

  for (const file of candidateFiles) {
    if (totalChars >= MAX_TOTAL_CHARS) break;

    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${file.path}`;
    const fileRes = await fetch(rawUrl, { headers });
    if (!fileRes.ok) continue;

    const rawText = await fileRes.text();
    const remainingBudget = MAX_TOTAL_CHARS - totalChars;
    const clippedText = rawText.slice(0, remainingBudget);

    fetchedFiles.push({
      path: file.path,
      content: clippedText,
    });
    totalChars += clippedText.length;
  }

  const bundleText = fetchedFiles
    .map((f) => `=== FILE: ${f.path} ===\n${f.content}`)
    .join("\n\n");

  return {
    repoFullName: `${owner}/${repo}`,
    branch: defaultBranch,
    filesReviewed: fetchedFiles.map((f) => f.path),
    bundleText,
  };
}

module.exports = { fetchGithubRepoBundle };