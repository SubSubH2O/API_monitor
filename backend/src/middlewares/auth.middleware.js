const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');

function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return next(new AppError('Authorization header missing or malformed', 401));
    }
    const token = authHeader.split(' ')[1];
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
        if (err) {
            return next(new AppError('Invalid or expired token', 401));
        }
        req.user = user;
        next();
    })
}

module.exports = authenticateToken;