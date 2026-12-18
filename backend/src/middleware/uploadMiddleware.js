const multer = require('multer');
const crypto = require('crypto');
const path = require('path');

const pdfDiskStorage = multer.diskStorage({
  destination: 'uploads/', // Multer folder khud bana dega
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  },
});

module.exports = multer({ storage: pdfDiskStorage }).single('file');
