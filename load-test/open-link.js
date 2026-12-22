// k6 load test: many users opening the same unlimited text link.
// This exercises the hot path: Nginx -> API replica -> Postgres atomic update.
//
// Run against the Docker Compose setup:
//   k6 run load-test/open-link.js
//   k6 run -e BASE_URL=http://localhost:8080 -e VUS=100 -e DURATION=1m load-test/open-link.js
//
// The API allows 30 opens per minute per IP, and all k6 traffic comes from one IP.
// For the test only, raise the limit in .env and restart the API:
//   RATE_LIMIT_OPENS_PER_MINUTE=1000000
// Put it back afterwards.
import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';

export const options = {
    vus: Number(__ENV.VUS || 50),
    duration: __ENV.DURATION || '30s',
    thresholds: {
        http_req_failed: ['rate<0.01'],
        http_req_duration: ['p(95)<200'],
    },
};

export function setup() {
    const res = http.post(`${BASE_URL}/api/upload`, JSON.stringify({ type: 'text', content: 'load test payload' }), {
        headers: { 'Content-Type': 'application/json' },
    });
    check(res, { 'link created': (r) => r.status === 201 });
    return { id: res.json('uniqueId') };
}

export default function (data) {
    const res = http.post(`${BASE_URL}/api/content/${data.id}/open`, '{}', {
        headers: { 'Content-Type': 'application/json' },
    });
    check(res, { 'opened': (r) => r.status === 200 });
}
