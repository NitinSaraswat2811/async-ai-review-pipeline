const { Queue } = require("bullmq");
const { redisConnectionOptions } = require("../config/redis");

const REVIEW_QUEUE_NAME = "review-jobs";

const reviewQueue = new Queue(REVIEW_QUEUE_NAME, {
  connection: {
    ...redisConnectionOptions,
    enableOfflineQueue: false, // Fail fast with 503 if Redis is down instead of hanging HTTP requests
  },
  defaultJobOptions: {
    attempts: 3, // Retry failed jobs up to 3 times
    backoff: {
      type: "exponential",
      delay: 2000, // 2s, 4s, 8s between retries
    },
    removeOnComplete: {
      count: 100, // Keep latest 100 completed records in Redis
    },
    removeOnFail: {
      count: 200, // Keep latest 200 failed records for debugging
    },
  },
});

module.exports = { reviewQueue, REVIEW_QUEUE_NAME };