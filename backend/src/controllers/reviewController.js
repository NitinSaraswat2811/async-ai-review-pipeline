const reviewModel = require("../models/ReviewJob");
const mongoose = require("mongoose");
const crypto = require("crypto");

const generateCodeContentHash = (language, content) => {
    const normalizedLanguage = (language || "plaintext").trim().toLowerCase();
    const normalizedContent = content.replace(/\r\n/g, "\n").trim();

    // Combine language and normalized code so identical inputs produce the exact same fingerprint
    const hashInput = `${normalizedLanguage}:${normalizedContent}`;

    return crypto
        .createHash("sha256")
        .update(hashInput, "utf8")
        .digest("hex");
};

const normalizeGitHubRepoUrl = (rawUrl) => {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return null;
  }

  try {
    const parsedUrl = new URL(rawUrl.trim());

    // Only allow HTTPS GitHub URLs
    if (parsedUrl.protocol !== "https:") return null;
    if (parsedUrl.hostname !== "github.com" && parsedUrl.hostname !== "www.github.com") {
      return null;
    }

    // Extract owner and repo from path (e.g., "/owner/repo.git")
    const pathSegments = parsedUrl.pathname.split("/").filter(Boolean);
    if (pathSegments.length < 2) return null;

    const owner = pathSegments[0];
    const repo = pathSegments[1].replace(/\.git$/i, "");
    if (!repo) return null;

    return `https://github.com/${owner}/${repo}`;
  } catch {
    return null;
  }
};

async function createReviewJob(req, res) {
  try {
    const { title, inputType, language, content, sourceUrl } = req.body || {};

    // 1. Validate common required fields
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ message: "Title is required." });
    }

    const normalizedLanguage =
      typeof language === "string" && language.trim()
        ? language.trim().toLowerCase()
        : "plaintext";

    let sanitizedContent = null;
    let hashedContent = null;
    let normalizedUrl = null;

    // 2. Polymorphic validation based on inputType
    if (inputType === "code") {
      if (typeof content !== "string" || !content.trim()) {
        return res
          .status(400)
          .json({ message: "Non-empty code content is required." });
      }
      sanitizedContent = content.trim();
      hashedContent = generateCodeContentHash(normalizedLanguage, sanitizedContent);
    } else if (inputType === "github_repo") {
      normalizedUrl = normalizeGitHubRepoUrl(sourceUrl);
      if (!normalizedUrl) {
        return res
          .status(400)
          .json({ message: "A valid HTTPS GitHub repository URL is required." });
      }
    } else if (inputType === "pdf") {
      return res
        .status(501)
        .json({ message: "PDF uploads are not enabled yet." });
    } else {
      return res.status(400).json({
        message: "Invalid inputType. Must be 'code', 'github_repo', or 'pdf'.",
      });
    }

    // 3. Persist job in MongoDB first (await ensures job._id is ready on the next line)
    const createdJob = await reviewModel.create({
      title: title.trim(),
      inputType,
      language: normalizedLanguage,
      content: sanitizedContent,
      contentHash: hashedContent,
      sourceUrl: normalizedUrl,
    });

    // TODO (Layer 2): Enqueue createdJob._id.toString() into BullMQ

    // 4. Respond fast with 202 Accepted and lightweight metadata
    return res.status(202).json({
      jobId: createdJob._id,
      status: createdJob.status,
      createdAt: createdJob.createdAt,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    console.error("Failed to create review job:", error);
    return res.status(500).json({ message: "Internal server error." });
  }
}

module.exports = {
    createReviewJob,
}