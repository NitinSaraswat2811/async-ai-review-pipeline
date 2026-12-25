const express = require("express");
const cors = require("cors");

const app = express();

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));


app.use(express.json({limit : "2mb"}));

// Health check route
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});
const reviewRouter = require("./routes/reviewRoutes");

app.use("/api/reviews", reviewRouter);
module.exports = app;