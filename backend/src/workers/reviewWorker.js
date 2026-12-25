require("dotenv").config();
const mongoose = require("mongoose");
const { Worker } = require("bullmq");
const { redisConnectionOptions } = require("../config/redis");
const { REVIEW_QUEUE_NAME } = require("../queues/reviewQueue");
const reviewModel = require("../models/ReviewModel");
const { generateCodeReview } = require("../services/aiReviewService");

async function processReviewJob(bullJob) {
  const { jobId } = bullJob.data;
  console.log(`[Worker] Picked up job: ${jobId}`);

  const jobDoc = await reviewModel.findById(jobId);
  if (!jobDoc) {
    console.warn(`[Worker] Job ${jobId} not found in MongoDB. Skipping.`);
    return;
  }

  if (jobDoc.status === "COMPLETED") {
    console.log(`[Worker] Job ${jobId} already completed. Skipping.`);
    return;
  }

  try {
    await reviewModel.findByIdAndUpdate(jobId, {
      $set: {
        status: "PROCESSING",
        progress: 20,
        startedAt: new Date(),
        error: null,
      },
      $inc: { attempts: 1 },
    });

    const reviewOutput = await generateCodeReview(jobDoc);

    await reviewModel.findByIdAndUpdate(jobId, {
      $set: {
        status: "COMPLETED",
        progress: 100,
        result: reviewOutput,
        completedAt: new Date(),
      },
    });

    console.log(`[Worker] Completed job: ${jobId}`);
  } catch (err) {
    console.error(`[Worker] Failed job ${jobId}:`, err.message);

    await reviewModel.findByIdAndUpdate(jobId, {
      $set: {
        status: "FAILED",
        error: err.message,
      },
    });

    throw err;
  }
}

async function startWorker({ skipDbConnect = false } = {}) {
  if (!skipDbConnect) {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("[Worker] Connected to MongoDB");
  }

  const worker = new Worker(REVIEW_QUEUE_NAME, processReviewJob, {
    connection: redisConnectionOptions,
    concurrency: 2,
  });

  worker.on("failed", (job, err) => {
    console.error(`[Worker] BullMQ job ${job?.id} failed:`, err.message);
  });
  
  worker.on("error", (err) => {
    console.error("[Worker] Redis/worker error:", err.message);
  });
  
  console.log(`[Worker] Listening on queue "${REVIEW_QUEUE_NAME}"...`);
  return worker;
}

if (require.main === module) {
  startWorker().catch((err) => {
    console.error("[Worker] Startup error:", err);
    process.exit(1);
  });
}

module.exports = { startWorker };
