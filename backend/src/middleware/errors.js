import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';

export function notFound(req, res) {
    res.status(404).json({ error: 'Endpoint not found' });
}

// Express 5 forwards errors from async handlers here automatically.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
    if (err instanceof HttpError) {
        return res.status(err.status).json({ error: err.message, ...err.extra });
    }
    // Errors raised by body parsing (e.g. a JSON body over the size limit).
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'Request body too large' });
    }
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON body' });
    }
    req.log?.error({ err }, 'unhandled error');
    res.status(500).json({
        error: 'Internal server error',
        ...(config.isProd ? {} : { message: err.message }),
    });
}
