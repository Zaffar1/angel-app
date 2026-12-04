const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const { saveMediaFile } = require('../utils/mediaStorage');

const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/mpeg',
  'video/quicktime',
];

const fileFilter = (req, file, cb) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Unsupported file type'), false);
  }
};

function collectUploadedFiles(req) {
  const files = [];
  if (req.file) files.push(req.file);
  if (Array.isArray(req.files)) {
    files.push(...req.files);
  } else if (req.files && typeof req.files === 'object') {
    for (const list of Object.values(req.files)) {
      if (Array.isArray(list)) files.push(...list);
    }
  }
  return files;
}

async function persistUploadedFiles(req, folder) {
  const files = collectUploadedFiles(req);
  if (files.length === 0) return;

  for (const file of files) {
    const fileType = file.mimetype.startsWith('video') ? 'videos' : 'images';
    const urlPath = `/uploads/${folder}/${fileType}/${file.filename}`;
    try {
      const buffer = await fsp.readFile(file.path);
      // Mirror upload to persistent MySQL storage without writing duplicate disk copy
      await saveMediaFile({
        urlPath,
        mimeType: file.mimetype,
        originalName: file.originalname,
        buffer,
        writeLocal: false,
      });
    } catch (err) {
      console.warn(`Warning: persistent backup failed for ${urlPath}:`, err.message);
    }
  }
}

function wrapMulterMiddleware(multerMiddleware, folder) {
  return (req, res, next) => {
    multerMiddleware(req, res, async (err) => {
      if (err) return next(err);
      try {
        await persistUploadedFiles(req, folder);
        return next();
      } catch (persistErr) {
        return next(persistErr);
      }
    });
  };
}

const getUploadMiddleware = (folder) => {
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const fileType = file.mimetype.startsWith('video') ? 'videos' : 'images';
      const uploadPath = path.join(__dirname, `../uploads/${folder}/${fileType}`);
      fs.mkdirSync(uploadPath, { recursive: true });
      console.log('Saving file to:', uploadPath);
      cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, Date.now() + '-' + file.fieldname + ext);
    },
  });

  const uploader = multer({ storage, fileFilter });

  return {
    single: (fieldName) => wrapMulterMiddleware(uploader.single(fieldName), folder),
    array: (fieldName, maxCount) => wrapMulterMiddleware(uploader.array(fieldName, maxCount), folder),
    fields: (fields) => wrapMulterMiddleware(uploader.fields(fields), folder),
    any: () => wrapMulterMiddleware(uploader.any(), folder),
  };
};

module.exports = getUploadMiddleware;
