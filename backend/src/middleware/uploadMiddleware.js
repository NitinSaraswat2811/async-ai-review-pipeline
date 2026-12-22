const fs = require("fs");
const multer = require("multer");
const crypto = require("crypto");
const path = require("path");

// Fixed path: server kahin se bhi start karo, files backend/uploads mein hi jayengi
const uploadsDir = path.resolve(__dirname, "../../uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const pdfDiskStorage = multer.diskStorage({
  destination: uploadsDir,
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

// 1. Sirf PDF allow karne wala check (file save hone se pehle chalta hai)
function pdfFileFilter(req, file, cb) {
  const isPdfExt = path.extname(file.originalname).toLowerCase() === ".pdf";
  const isPdfMime = file.mimetype === "application/pdf";

  if (!isPdfExt || !isPdfMime) {
    return cb(new Error("Sirf PDF files upload kar sakte ho."), false);
  }
  cb(null, true);
}

const upload = multer({
  storage: pdfDiskStorage,
  fileFilter: pdfFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB limit (bytes mein)
  },
});

// 2. Wrapper: agar size ya type galat ho, toh HTML crash ke bajay clean JSON bhejo
function uploadPdf(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({
        message: "PDF file 5 MB se chhoti honi chahiye.",
      });
    }

    return res.status(400).json({
      message: err.message || "File upload fail ho gaya.",
    });
  });
}

module.exports = uploadPdf;

