const express = require('express');
const errorHandler = require('./middlewares/error.middleware');
const authRoutes = require('./routes/auth.routes');
const urlRoutes = require('./routes/url.routes');

const app = express();

app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/urls', urlRoutes);

app.use(errorHandler);

module.exports = app;
