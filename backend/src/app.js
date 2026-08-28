const express = require('express');
const errorHandler = require('./middlewares/error.middleware');
const authRoutes = require('./routes/auth.routes');
const urlRoutes = require('./routes/url.routes');
const authLimiter = require('./middlewares/rateLimit.middleware');

const cors = require('cors');
const helmet = require('helmet');

const app = express();

app.use(helmet());
app.use(cors());

app.use(express.json());
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/urls', urlRoutes);

app.use(errorHandler);

module.exports = app;
