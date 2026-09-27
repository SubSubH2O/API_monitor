function errorHandler(err, req, res, next) {
    if (err.statusCode && err.statusCode < 500) {
        return res.status(err.statusCode).json({ error: err.message });
    }

    // Log the full unexpected error for server-side debugging, but mask from clients
    console.error('[Internal Error]', err);
    return res.status(500).json({ error: 'Internal Server Error' });
}

module.exports = errorHandler;