const express = require('express');
const errorHandler = require('./middlewares/error.middleware');
const authRoutes = require('./routes/auth.routes');
const urlRoutes = require('./routes/url.routes');
const { authLimiter, apiLimiter } = require('./middlewares/rateLimit.middleware');

const cors = require('cors');
const helmet = require('helmet');

const app = express();

app.use(helmet());

// Restrict CORS origins (allow development localhosts and configured client domain)
const allowedOrigins = process.env.CLIENT_URL 
    ? process.env.CLIENT_URL.split(',').map(o => o.trim())
    : ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173'];

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV === 'test') {
            return callback(null, true);
        }
        return callback(new Error('Blocked by CORS policy'));
    },
    credentials: true,
}));

// Strict JSON body size limit prevents memory buffer exhaustion
app.use(express.json({ limit: '10kb' }));

// Cloud Healthcheck and Root Probes
app.get('/', (req, res) => {
    res.status(200).json({ status: 'ok', service: 'api-monitor-backend' });
});

app.get('/health', (req, res) => {
    res.status(200).json({ status: 'healthy' });
});

app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/urls', apiLimiter, urlRoutes);

app.use(errorHandler);

module.exports = app;
