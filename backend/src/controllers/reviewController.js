const reviewModel = require("../models/ReviewModel");
const { reviewQueue } = require("../queues/reviewQueue");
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

    // 3. Persist job in MongoDB first so job._id is available for BullMQ
    const createdJob = await reviewModel.create({
      title: title.trim(),
      inputType,
      language: normalizedLanguage,
      content: sanitizedContent,
      contentHash: hashedContent,
      sourceUrl: normalizedUrl,
    });

    const jobId = createdJob._id.toString();

    // 4. Enqueue lightweight jobId into BullMQ (rollback status if Redis fails)
    try {
      await reviewQueue.add(
        "process-review",
        { jobId },
        { jobId } // Reusing MongoDB _id as BullMQ jobId prevents duplicate queue entries
      );
    } catch (queueError) {
      console.error(`Failed to enqueue review job ${jobId}:`, queueError);

      await reviewModel.findByIdAndUpdate(jobId, {
        status: "FAILED",
        error: {
          code: "QUEUE_ENQUEUE_FAILED",
          message: "Job could not be queued for background processing.",
        },
      });

      return res.status(503).json({
        message: "Review service is temporarily unavailable. Please try again.",
      });
    }

    // 5. Respond fast with 202 Accepted and lightweight metadata
    return res.status(202).json({
      jobId,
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

async function getReviewJobById(req, res) {
    try {
        // Extract the :id route parameter as a string
        const { id: jobId } = req.params;

        // Reject malformed MongoDB ObjectIds before hitting the database
        if (!mongoose.Types.ObjectId.isValid(jobId)) {
            return res.status(400).json({ message: "Invalid job ID format." });
        }

        const existingJob = await reviewModel.findById(jobId).lean();

        if (!existingJob) {
            return res.status(404).json({ message: "Review job not found." });
        }

        return res.status(200).json({ job: existingJob });
    } catch (error) {
        console.error("Failed to fetch review job:", error);
        return res.status(500).json({ message: "Internal server error." });
    }
}

const ALLOWED_STATUSES = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED"];

async function listReviewJobs(req, res) {
    try {
        const { status, page = "1", limit = "20" } = req.query;
        const queryFilter = {};

        // Validate status only if provided (and guard against array/object query injection)
        if (status !== undefined) {
            if (typeof status !== "string") {
                return res.status(400).json({ message: "Status filter must be a single string." });
            }

            const normalizedStatus = status.trim().toUpperCase();
            if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
                return res.status(400).json({
                    message: `Invalid status. Allowed values: ${ALLOWED_STATUSES.join(", ")}`,
                });
            }

            queryFilter.status = normalizedStatus;
        }

        // Enforce safe pagination bounds (min limit: 1, max limit: 50)
        const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
        const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
        const skipCount = (parsedPage - 1) * parsedLimit;

        // Fetch paginated jobs and total count concurrently
        const [jobs, totalJobs] = await Promise.all([
            reviewModel
                .find(queryFilter)
                .select("-content")
                .sort({ createdAt: -1 })
                .skip(skipCount)
                .limit(parsedLimit)
                .lean(),
            reviewModel.countDocuments(queryFilter),
        ]);

        return res.status(200).json({
            pagination: {
                page: parsedPage,
                limit: parsedLimit,
                totalJobs,
                totalPages: Math.ceil(totalJobs / parsedLimit),
            },
            jobs,
        });
    } catch (error) {
        console.error("Failed to list review jobs:", error);
        return res.status(500).json({ message: "Internal server error." });
    }
}

module.exports = {
    createReviewJob,
    getReviewJobById,
    listReviewJobs,
}