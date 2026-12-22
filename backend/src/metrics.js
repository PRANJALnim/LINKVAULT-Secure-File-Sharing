import client from 'prom-client';

export function createMetrics({ prefix = 'linkvault_' } = {}) {
    const registry = new client.Registry();
    client.collectDefaultMetrics({ register: registry, prefix });

    const httpDuration = new client.Histogram({
        name: `${prefix}http_request_duration_seconds`,
        help: 'HTTP request duration in seconds',
        labelNames: ['method', 'route', 'status'],
        buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
        registers: [registry],
    });

    const linksOpened = new client.Counter({
        name: `${prefix}links_opened_total`,
        help: 'Successful link opens',
        labelNames: ['type'],
        registers: [registry],
    });

    // Express middleware: time every request, labelled by route pattern (not raw URL,
    // which would create one time series per link ID).
    function httpMiddleware(req, res, next) {
        const end = httpDuration.startTimer();
        res.on('finish', () => {
            // req.baseUrl is reset once an error leaves a router, so use the mount
            // prefix recorded by tagRoute() instead.
            const route = req.route ? `${req.routePrefix ?? req.baseUrl}${req.route.path}` : 'unmatched';
            end({ method: req.method, route, status: res.statusCode });
        });
        next();
    }

    // Records which mount point a request went through, for the route label.
    const tagRoute = (prefix) => (req, res, next) => { req.routePrefix = prefix; next(); };

    return { registry, httpMiddleware, tagRoute, linksOpened };
}
