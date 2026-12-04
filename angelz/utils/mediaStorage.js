const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const connectDB = require('../config/db');

const LOCAL_UPLOADS_DIR = path.join(__dirname, '../uploads');
const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.mpeg': 'video/mpeg',
  '.mov': 'video/quicktime',
};

let ensureTablePromise = null;

function getExternalUploadDir() {
  const configured = (process.env.UPLOAD_DIR || process.env.MEDIA_STORAGE_DIR || '').trim();
  return configured ? path.resolve(configured) : null;
}

function normalizeUrlPath(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let cleaned = rawUrl.trim().split('?')[0].replace(/\\/g, '/');
  try {
    if (/^https?:\/\//i.test(cleaned)) {
      cleaned = new URL(cleaned).pathname;
    }
    cleaned = decodeURIComponent(cleaned);
  } catch {
    return null;
  }

  if (!cleaned.startsWith('/')) cleaned = `/${cleaned}`;
  if (cleaned.includes('..') || cleaned.includes('\0')) return null;
  if (!cleaned.startsWith('/uploads/')) return null;
  return cleaned;
}

function getRelativeUploadSubpath(urlPath) {
  const normalized = normalizeUrlPath(urlPath);
  if (!normalized) return null;
  return normalized.slice('/uploads/'.length);
}

async function ensureMediaTable() {
  if (!ensureTablePromise) {
    ensureTablePromise = (async () => {
      const pool = await connectDB();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS uploaded_media (
          id INT AUTO_INCREMENT PRIMARY KEY,
          url_path VARCHAR(512) NOT NULL UNIQUE,
          mime_type VARCHAR(128) NOT NULL,
          original_name VARCHAR(255) NULL,
          size_bytes INT UNSIGNED NOT NULL,
          data LONGBLOB NOT NULL,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);
      return pool;
    })().catch((err) => {
      ensureTablePromise = null;
      throw err;
    });
  }
  return ensureTablePromise;
}

function generateUniqueFilename(fieldname, originalname) {
  const safeField = String(fieldname || 'file').replace(/[^a-zA-Z0-9_-]/g, '');
  const ext = path.extname(originalname || '').slice(0, 16) || '';
  return `${Date.now()}-${safeField}${ext}`;
}

async function writeToDirIfSafe(rootDir, urlPath, buffer) {
  if (!rootDir) return null;
  const rel = getRelativeUploadSubpath(urlPath);
  if (!rel) return null;

  const target = path.resolve(rootDir, rel);
  if (!target.startsWith(rootDir + path.sep)) return null;

  await fsp.mkdir(path.dirname(target), { recursive: true, mode: 0o755 });
  await fsp.writeFile(target, buffer, { mode: 0o644 });
  return target;
}

/**
 * Persists an uploaded media file to the standard `angelz/uploads` folder on disk
 * AND mirrors it into managed MySQL `uploaded_media` (and optional `UPLOAD_DIR`) so
 * future deployments never lose uploaded assets.
 */
async function saveMediaFile({ urlPath, mimeType, originalName, buffer, writeLocal = true }) {
  const normalized = normalizeUrlPath(urlPath);
  if (!normalized) {
    throw new Error(`Invalid media urlPath: ${urlPath}`);
  }
  if (!Buffer.isBuffer(buffer)) {
    throw new Error('Missing uploaded file buffer');
  }

  let localFilePath = null;
  if (writeLocal) {
    localFilePath = await writeToDirIfSafe(LOCAL_UPLOADS_DIR, normalized, buffer);
  }

  const externalRoot = getExternalUploadDir();
  if (externalRoot) {
    try {
      await writeToDirIfSafe(externalRoot, normalized, buffer);
    } catch (diskErr) {
      console.warn(`Optional external disk write failed for ${normalized}:`, diskErr.message);
    }
  }

  const pool = await ensureMediaTable();
  const safeMime = String(mimeType || 'application/octet-stream').slice(0, 128);
  const safeName = originalName ? String(originalName).slice(0, 255) : null;

  await pool.query(
    `INSERT INTO uploaded_media (url_path, mime_type, original_name, size_bytes, data)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       mime_type = VALUES(mime_type),
       original_name = VALUES(original_name),
       size_bytes = VALUES(size_bytes),
       data = VALUES(data)`,
    [normalized, safeMime, safeName, buffer.length, buffer]
  );

  return localFilePath || normalized;
}

async function getMediaFile(urlPath) {
  const normalized = normalizeUrlPath(urlPath);
  if (!normalized) return null;

  const pool = await ensureMediaTable();
  const [rows] = await pool.query(
    `SELECT id, url_path, mime_type, size_bytes, data, created_at
     FROM uploaded_media
     WHERE url_path = ?
     LIMIT 1`,
    [normalized]
  );
  return rows[0] || null;
}

/**
 * Deletes an uploaded media asset from persistent DB storage and optional external disk.
 * Safe no-op if the asset does not exist or is an external URL.
 */
async function deleteMediaFile(urlPath) {
  const normalized = normalizeUrlPath(urlPath);
  if (!normalized) return false;

  let removed = false;
  try {
    const pool = await ensureMediaTable();
    const [result] = await pool.query(
      `DELETE FROM uploaded_media WHERE url_path = ?`,
      [normalized]
    );
    removed = result.affectedRows > 0;
  } catch (err) {
    console.warn(`Failed to delete ${normalized} from uploaded_media:`, err.message);
  }

  const rel = getRelativeUploadSubpath(normalized);
  if (rel) {
    const localTarget = path.resolve(LOCAL_UPLOADS_DIR, rel);
    if (localTarget.startsWith(LOCAL_UPLOADS_DIR + path.sep)) {
      await fsp.unlink(localTarget).catch(() => {});
    }

    const externalRoot = getExternalUploadDir();
    if (externalRoot) {
      const extTarget = path.resolve(externalRoot, rel);
      if (extTarget.startsWith(externalRoot + path.sep)) {
        await fsp.unlink(extTarget).catch(() => {});
      }
    }
  }

  return removed;
}

/**
 * Express middleware under app.use('/uploads', ...) that serves persisted files from MySQL
 * with caching and HTTP Range support for videos/images.
 */
async function serveUploadedMedia(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }

  const normalized = normalizeUrlPath(`/uploads${req.path || ''}`);
  if (!normalized) {
    return next();
  }

  try {
    const media = await getMediaFile(normalized);
    if (!media || !media.data) {
      return next();
    }

    const totalSize = media.data.length;
    const etag = `W/"media-${media.id}-${totalSize}"`;

    res.set({
      'Content-Type': media.mime_type || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=2678400',
      ETag: etag,
    });

    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
      const start = startStr ? parseInt(startStr, 10) : 0;
      const end = endStr ? Math.min(parseInt(endStr, 10), totalSize - 1) : totalSize - 1;

      if (isNaN(start) || isNaN(end) || start > end || start >= totalSize) {
        res.set('Content-Range', `bytes */${totalSize}`);
        return res.status(416).end();
      }

      const chunk = media.data.subarray(start, end + 1);
      res.status(206);
      res.set({
        'Content-Range': `bytes ${start}-${end}/${totalSize}`,
        'Content-Length': String(chunk.length),
      });
      return req.method === 'HEAD' ? res.end() : res.end(chunk);
    }

    res.set('Content-Length', String(totalSize));
    return req.method === 'HEAD' ? res.status(200).end() : res.status(200).send(media.data);
  } catch (err) {
    console.error(`Error serving persistent media ${normalized}:`, err.message);
    return next(err);
  }
}

/**
 * Non-destructive startup backup: syncs any existing files present under `angelz/uploads`
 * into `uploaded_media` using INSERT IGNORE so existing committed/local assets stay protected.
 */
async function syncLocalUploadsToDatabase(rootDir = LOCAL_UPLOADS_DIR) {
  if (!fs.existsSync(rootDir)) return { synced: 0 };
  const pool = await ensureMediaTable();
  let synced = 0;

  async function walk(currentDir) {
    const entries = await fsp.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;

      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const urlPath = normalizeUrlPath(`/uploads/${rel}`);
      if (!urlPath) continue;

      const ext = path.extname(entry.name).toLowerCase();
      const mimeType = MIME_BY_EXT[ext] || 'application/octet-stream';
      const stat = await fsp.stat(fullPath);
      // Guard against oversized files exceeding typical packet size during background sync
      if (stat.size === 0 || stat.size > 32 * 1024 * 1024) continue;

      const buffer = await fsp.readFile(fullPath);
      const [res] = await pool.query(
        `INSERT IGNORE INTO uploaded_media (url_path, mime_type, original_name, size_bytes, data)
         VALUES (?, ?, ?, ?, ?)`,
        [urlPath, mimeType, entry.name.slice(0, 255), buffer.length, buffer]
      );
      if (res.affectedRows > 0) synced += 1;
    }
  }

  await walk(rootDir);
  return { synced };
}

module.exports = {
  getExternalUploadDir,
  normalizeUrlPath,
  ensureMediaTable,
  generateUniqueFilename,
  saveMediaFile,
  getMediaFile,
  deleteMediaFile,
  serveUploadedMedia,
  syncLocalUploadsToDatabase,
};
