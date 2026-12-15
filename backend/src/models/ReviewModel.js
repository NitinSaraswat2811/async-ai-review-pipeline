const mongoose = require("mongoose");

const fileMetaSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    storageKey: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
  },
  { _id: false }
);

const issueSchema = new mongoose.Schema(
  {
    severity: {
      type: String,
      enum: ["high", "medium", "low"],
      default: "medium",
    },
    file: {
      type: String,
      default: "snippet",
    },
    message: {
      type: String,
      required: true,
    },
    suggestion: {
      type: String,
      default: "",
    },
  },
  { _id: false }
);

const resultSchema = new mongoose.Schema(
  {
    summary: {
      type: String,
      default: null,
    },
    score: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    filesReviewed: {
      type: [String],
      default: [],
    },
    issues: {
      type: [issueSchema],
      default: [],
    },
  },
  { _id: false }
);

const reviewJobSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      required: [true, "Title is required"],
    },
    inputType: {
      type: String,
      required: true,
      enum: ["code", "pdf", "github_repo"],
    },
    language: {
      type: String,
      default: "plaintext",
    },
    content: {
      type: String,
      default: null,
    },
    sourceUrl: {
      type: String,
      default: null,
    },
    fileMeta: {
      type: fileMetaSchema,
      default: null,
    },
    contentHash: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ["QUEUED", "PROCESSING", "COMPLETED", "FAILED"],
      default: "QUEUED",
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    result: {
      type: resultSchema,
      default: null,
    },
    error: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Indexes for fast cache lookups and status-filtered history
reviewJobSchema.index({ contentHash: 1 });
reviewJobSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("ReviewJob", reviewJobSchema);