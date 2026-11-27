const fs = require('fs');
const path = require('path');
const multer = require('multer');

const productUploadsDir = path.join(__dirname, '..', 'uploads', 'products');
fs.mkdirSync(productUploadsDir, { recursive: true });

const IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

const VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime'
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.mp4',
  '.webm',
  '.mov'
]);

const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov']);

function getMediaType(file) {
  if (file?.mimetype && VIDEO_MIME_TYPES.has(file.mimetype)) return 'video';
  const ext = path.extname(file?.originalname || '').toLowerCase();
  return VIDEO_EXTENSIONS.has(ext) ? 'video' : 'image';
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, productUploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const fallbackExt = VIDEO_MIME_TYPES.has(file.mimetype) ? '.mp4' : '.jpg';
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : fallbackExt;
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `craft-${unique}${safeExt}`);
  }
});

const uploadProductImages = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isAllowedMime =
      IMAGE_MIME_TYPES.has(file.mimetype) || VIDEO_MIME_TYPES.has(file.mimetype);
    const isAllowedExt = ALLOWED_EXTENSIONS.has(ext);
    if (!isAllowedMime && !isAllowedExt) {
      return cb(
        new Error('Only JPG, PNG, WEBP images and MP4, WEBM, MOV videos are allowed.')
      );
    }
    cb(null, true);
  }
});

module.exports = { uploadProductImages, getMediaType };
