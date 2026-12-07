import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

// =====================================================
// WEBSITE CONFIGURATION
// =====================================================

const SITE_URL = 'YOUR_WEBSITE_URL_HERE';

// =====================================================
// CUSTOM METRICS
// =====================================================

const status200 = new Counter('status_200');
const status403 = new Counter('status_403');
const status404 = new Counter('status_404');
const status429 = new Counter('status_429');
const status500 = new Counter('status_500');
const statusOther = new Counter('status_other');

// =====================================================
// LOAD TEST CONFIGURATION
// =====================================================

export const options = {

    scenarios: {

        website_load: {

            executor: 'ramping-vus',

            startVUs: 0,

            stages: [

                // Initial traffic
                {
                    duration: '15s',
                    target: 10,
                },

                // Increasing traffic
                {
                    duration: '15s',
                    target: 30,
                },

                // High traffic
                {
                    duration: '15s',
                    target: 60,
                },

                // Reach 1,000 concurrent users
                {
                    duration: '15s',
                    target: 100,
                },

                // Maintain 1,000 users for 2 minutes
                {
                    duration: '2m',
                    target: 100,
                },

                // Gradually reduce traffic
                {
                    duration: '30s',
                    target: 0,
                },
            ],

            gracefulRampDown: '10s',
        },
    },

    // =================================================
    // PASS / FAIL THRESHOLDS
    // =====================================================

    thresholds: {

        // Less than 1% HTTP failures
        http_req_failed: [
            'rate<0.01',
        ],

        // 95% of responses within 2 seconds
        http_req_duration: [
            'p(95)<2000',
        ],
    },

    summaryTrendStats: [
        'avg',
        'min',
        'med',
        'max',
        'p(90)',
        'p(95)',
        'p(99)',
    ],
};

// =====================================================
// WEBSITE TEST FUNCTION
// =====================================================

export default function () {

    const response = http.get(SITE_URL, {

        tags: {
            name: 'Website',
        },

        redirects: 10,

        timeout: '10s',
    });

    // Record HTTP status codes

    if (response.status === 200) {
        status200.add(1);
    }
    else if (response.status === 403) {
        status403.add(1);
    }
    else if (response.status === 404) {
        status404.add(1);
    }
    else if (response.status === 429) {
        status429.add(1);
    }
    else if (response.status === 500) {
        status500.add(1);
    }
    else {
        statusOther.add(1);
    }

    // Validate website response

    check(response, {

        'Website status is 200': (r) =>
            r.status === 200,

        'Website responds within 2 seconds': (r) =>
            r.timings.duration < 2000,

        'Website response is not empty': (r) =>
            r.body !== null &&
            r.body !== undefined &&
            r.body.length > 0,
    });

    // Simulate a visitor spending time on the website
    sleep(300);
}
