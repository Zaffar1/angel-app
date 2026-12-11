const express = require('express');
const connectDB = require('./config/db');
require('dotenv').config();
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

// Import routes
const adminController = require('./controllers/adminController');
const asyncHandler = require('./middleware/asyncHandler');
const userRoutes = require('./routes/userRoutes');
const organizationRoutes = require('./routes/organizationRoutes');
const postRoutes = require('./routes/postRoutes');
const missionRoutes = require('./routes/missionRoutes');
const adminRoutes = require('./routes/adminRoutes');
const errorHandler = require('./middleware/errorHandler');
const volunteerRoutes = require('./routes/volunteerRoutes');
const userPostRoutes = require('./routes/userPostRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const missionScheduler = require('./cron/missionScheduler');
const volunteerGroupRoutes = require('./routes/volunteerGroupRoutes');
const { extractRequestTimeZone } = require('./utils/datetime');
const {
  getExternalUploadDir,
  serveUploadedMedia,
  syncLocalUploadsToDatabase,
} = require('./utils/mediaStorage');
const { checkMissionWorkTypeColumn } = require('./models/Mission');
const { checkUserAuthColumns } = require('./models/userModel');

const app = express();

// Disable ETag on dynamic API responses to prevent cross-user proxy/browser cache hits
app.set('etag', false);

// JSON middleware
app.use(express.json());

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://localhost:3000',
  'https://angelzapp.com',
  'https://www.angelzapp.com',
  'https://cjbizac45e.preview.c37.airoapp.ai',
  'https://4f1q60cnrl.preview.c40.airoapp.ai'
];

app.use(
  cors({
    origin: function (origin, callback) {
      // Allow requests with no origin
      if (!origin) {
        return callback(null, true);
      }

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Timezone']
  })
);

// Attach validated caller IANA timezone (fallback: UTC) on every request
app.use((req, res, next) => {
  req.userTimezone = extractRequestTimeZone(req);
  next();
});

// ==========================================
// DATABASE & SCHEDULER
// ==========================================

connectDB()
  .then(async (pool) => {
    await checkMissionWorkTypeColumn(pool);
    await checkUserAuthColumns(pool);
    return syncLocalUploadsToDatabase();
  })
  .then((res) => {
    if (res?.synced > 0) {
      console.log(`✅ Backed up ${res.synced} local upload(s) into persistent media storage.`);
    }
  })
  .catch((err) => {
    console.warn('⚠️ Startup setup warning:', err.message);
  });
missionScheduler.start();

// ==========================================
// ROOT ROUTE
// ==========================================

// app.get('/', (req, res) => {
//   res.json({
//     success: true,
//     message: 'Angelz API is running'
//   });
// });

// ==========================================
// API ROUTES
// ==========================================

// Prevent caching of authenticated / user-specific API responses across proxies and browsers
app.use('/api', (req, res, next) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'Expires': '0',
    'Vary': 'Authorization',
  });
  next();
});

app.all('/api/drop-all-tables', asyncHandler(adminController.dropAllTables));
app.all('/api/clear-all-data', asyncHandler(adminController.clearDatabaseData));
app.all('/api/tables', asyncHandler(adminController.getAllTables));
app.get('/api/database/retrieve', asyncHandler(adminController.retrieveDatabase));
app.get('/api/database/download', asyncHandler(adminController.downloadDatabase));

app.use('/api/admin', adminRoutes);
app.use('/api/users', userRoutes);
app.use('/api/organization', organizationRoutes);
app.use('/api/posts', postRoutes);
app.use('/api/mission', missionRoutes);
app.use('/api/user-posts', userPostRoutes);
app.use('/api/volunteer', volunteerRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/volunteer-groups', volunteerGroupRoutes);

// Return JSON 404 for unmatched /api/* routes instead of serving SPA index.html
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found'
  });
});

// ==========================================
// UPLOADS
// ==========================================

const externalUploadDir = getExternalUploadDir();
if (externalUploadDir) {
  app.use('/uploads', express.static(externalUploadDir));
}

app.use(
  '/uploads',
  express.static(path.join(__dirname, 'uploads'))
);

app.use('/uploads', serveUploadedMedia);

app.use('/uploads', (req, res) => {
  res.status(404).end();
});



// ==========================================
// LANDING SITE, WEBAPP & ADMIN
// ==========================================

const siteDir = path.join(__dirname, '../site');
const frontendDist = path.join(__dirname, '../angelz-app/dist');
const adminDist = path.join(__dirname, '../angelz-admin/dist');

// Admin static files & React Router (/admin)
app.use('/admin', express.static(adminDist));

app.get('/admin', (req, res) => {
  res.sendFile(path.join(adminDist, 'index.html'));
});

app.get('/admin/{*splat}', (req, res) => {
  res.sendFile(path.join(adminDist, 'index.html'));
});

// Web app static files & React Router (/webapp)
app.use('/webapp', express.static(frontendDist));

app.get('/webapp', (req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'));
});

app.get('/webapp/{*splat}', (req, res) => {
  res.sendFile(path.join(frontendDist, 'index.html'));
});

// Root landing HTML site (/)
app.use(express.static(siteDir));

app.get('/', (req, res) => {
  res.sendFile(path.join(siteDir, 'index.html'));
});


// ==========================================
// ERROR HANDLER
// ==========================================

app.use(errorHandler);

// ==========================================
// HTTP SERVER
// ==========================================

const PORT = process.env.PORT || 5000;
const server = http.createServer(app);

// ==========================================
// SOCKET.IO
// ==========================================

const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
  }
});

io.on('connection', (socket) => {
  console.log('✅ A user connected');

  socket.on('disconnect', () => {
    console.log('❌ User disconnected');
  });
});

// ==========================================
// START SERVER
// ==========================================

// server.listen(PORT, () => {
//   console.log(`🚀 Server running on port ${PORT}`);
// });


server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);
});