const express = require("express");
const {
  createReviewJob,
  getReviewJobById,
  listReviewJobs,
} = require("../controllers/reviewController.js");

const uploadSingleFile = require('../middleware/uploadMiddleware');

const router = express.Router();

// In Express, you pass middleware as the middle argument:
router.post('/', uploadSingleFile, createReviewJob);
router.get("/", listReviewJobs);
router.get("/:id", getReviewJobById);

module.exports = router;