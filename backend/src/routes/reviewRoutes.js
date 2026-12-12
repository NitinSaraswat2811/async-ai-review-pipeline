const express = require("express");
const {
  createReviewJob,
 // getReviewJobById,
 // listReviewJobs,
} = require("../controllers/reviewController.js");

const router = express.Router();

router.post("/", createReviewJob);
//router.get("/", listReviewJobs);
//router.get("/:id", getReviewJobById);

module.exports = router;