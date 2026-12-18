require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const therapistRoutes = require('../routes/therapistRoutes');
const publicRoutes = require('../routes/publicRoutes');

const app = express();

app.set('trust proxy', 1);

// 1. Security HTTP Headers
app.use(helmet());

// 2. CORS Configuration
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:5173',
  'https://soulcheck.ng',
  'https://www.soulcheck.ng',
  'https://soulcheck-ng.vercel.app'
];

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

// 3. Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later.' },
});
app.use('/api', apiLimiter);

// 4. Body Parsers
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// 5. NoSQL Injection Sanitizer
const sanitizeObject = (obj) => {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete obj[key];
    } else if (typeof obj[key] === 'object') {
      sanitizeObject(obj[key]);
    }
  }
};

app.use((req, res, next) => {
  sanitizeObject(req.body);
  sanitizeObject(req.query);
  sanitizeObject(req.params);
  next();
});

// 6. CMD Response Logger (Prints every Insomnia/API response directly in your CMD terminal)
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    console.log('\n==================================================');
    console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.originalUrl} -> Status: ${res.statusCode}`);
    console.log('Response Body:', JSON.stringify(body, null, 2));
    console.log('==================================================\n');
    return originalJson(body);
  };
  next();
});

// 7. Public Website Routes
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'SoulCheck.ng Public API' });
});

app.use('/api/therapists', therapistRoutes);
app.use('/api', publicRoutes);

// 8. 404 & Global Error Handlers
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found.' });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err.message);
  res.status(err.status || 500).json({
    message: err.message || 'An unexpected server error occurred.',
  });
});

// 9. Connect to MongoDB & Start Server
const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('Connected to MongoDB');
    app.listen(PORT, () => {
      console.log(`SoulCheck Backend running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  });