require("dotenv").config();

const fs = require("fs");
const path = require("path");
const app = require("./src/app");
const connectToDB = require("./src/config/db");

const startServer = async () => {
  try {
    // Ensure Multer's uploads folder exists on fresh deployments (e.g., Render)
    fs.mkdirSync(path.join(__dirname, "uploads"), { recursive: true });

    await connectToDB();

    const PORT = process.env.PORT || 5000;

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server is running on port ${PORT}`);
    });

    // Co-locate BullMQ worker in the same free-tier service when enabled
    if (process.env.START_WORKER === "true") {
      require("./src/workers/reviewWorker");
      console.log("BullMQ review worker started in-process");
    }
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
};

startServer();
