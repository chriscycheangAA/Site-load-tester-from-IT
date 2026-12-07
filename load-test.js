import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

/*
|--------------------------------------------------------------------------
| URLs
|--------------------------------------------------------------------------
*/

const SITE_URL =
    'https://sites.google.com/view/aahk-family-fun-day-2026/home';

const RESULT_URL =
    'https://raw.githubusercontent.com/LTree0703/data-store-contents/main/result.json';

/*
|--------------------------------------------------------------------------
| Custom metrics
|--------------------------------------------------------------------------
| These counters help identify the response status returned by Google Sites
| and result.json.
*/

const googleSiteStatus200 =
    new Counter('google_site_status_200');

const googleSiteStatus403 =
    new Counter('google_site_status_403');

const googleSiteStatus429 =
    new Counter('google_site_status_429');

const googleSiteStatusOther =
    new Counter('google_site_status_other');

const resultJsonStatus200 =
    new Counter('result_json_status_200');

const resultJsonStatus403 =
    new Counter('result_json_status_403');

const resultJsonStatus429 =
    new Counter('result_json_status_429');

const resultJsonStatusOther =
    new Counter('result_json_status_other');

/*
|--------------------------------------------------------------------------
| Test configuration
|--------------------------------------------------------------------------
*/

export const options = {
    scenarios: {
        /*
        |--------------------------------------------------------------------------
        | Scenario 1: Initial Google Site opening
        |--------------------------------------------------------------------------
        |
        | This scenario simulates participants opening the Google Site once.
        |
        | It does NOT make each participant reload the full Google Site every
        | two seconds.
        |
        | Estimated page openings:
        |
        | Stage 1: about 225
        | Stage 2: about 525
        | Stage 3: about 1,125
        | Stage 4: about 1,875
        | Stage 5: about 2,250
        |
        | Approximate total: 6,000 initial page-opening attempts.
        |
        */

        initial_page_open: {
            executor: 'ramping-arrival-rate',

            exec: 'openSite',

            startRate: 10,

            timeUnit: '1s',

            preAllocatedVUs: 500,

            maxVUs: 2500,

            stages: [
                // Normal initial traffic
                {
                    duration: '15s',
                    target: 20,
                },

                // Result announcement begins
                {
                    duration: '15s',
                    target: 50,
                },

                // Traffic increases
                {
                    duration: '15s',
                    target: 100,
                },

                // Peak arrival rate
                {
                    duration: '15s',
                    target: 150,
                },

                // New page openings gradually decrease
                {
                    duration: '30s',
                    target: 0,
                },
            ],

            gracefulStop: '30s',
        },

        /*
        |--------------------------------------------------------------------------
        | Scenario 2: result.json polling
        |--------------------------------------------------------------------------
        |
        | This scenario simulates participants who have already opened the
        | website.
        |
        | Each virtual user retrieves result.json, waits two seconds, and then
        | retrieves it again.
        |
        | Change sleep(2) inside pollResult() if the real website uses a
        | different polling interval.
        |
        */

        result_polling: {
            executor: 'ramping-vus',

            exec: 'pollResult',

            // Start polling shortly after initial page openings begin
            startTime: '10s',

            startVUs: 0,

            stages: [
                // People begin waiting/checking
                {
                    duration: '15s',
                    target: 100,
                },

                // Result announcement begins
                {
                    duration: '15s',
                    target: 500,
                },

                // Large traffic increase
                {
                    duration: '15s',
                    target: 1500,
                },

                // Peak
                {
                    duration: '15s',
                    target: 2500,
                },

                // Expected sustained usage
                {
                    duration: '2m',
                    target: 2300,
                },

                // Participants begin leaving
                {
                    duration: '30s',
                    target: 500,
                },

                // End of test
                {
                    duration: '30s',
                    target: 0,
                },
            ],

            gracefulRampDown: '10s',
        },
    },

    /*
    |--------------------------------------------------------------------------
    | Thresholds
    |--------------------------------------------------------------------------
    |
    | The Google Site and result.json are measured separately.
    |
    | The test fails when:
    |
    | - More than 1% of requests fail
    | - The p95 response time exceeds two seconds
    | - Too many page-opening iterations are dropped
    |
    */

    thresholds: {
        'http_req_failed{name:Google Site}': [
            'rate<0.01',
        ],

        'http_req_duration{name:Google Site}': [
            'p(95)<2000',
        ],

        'http_req_failed{name:result.json}': [
            'rate<0.01',
        ],

        'http_req_duration{name:result.json}': [
            'p(95)<2000',
        ],

        'dropped_iterations{scenario:initial_page_open}': [
            'count<10',
        ],
    },

    /*
    |--------------------------------------------------------------------------
    | Summary statistics
    |--------------------------------------------------------------------------
    */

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

/*
|--------------------------------------------------------------------------
| Scenario 1 function: open Google Site
|--------------------------------------------------------------------------
*/

export function openSite() {
    const response = http.get(SITE_URL, {
        tags: {
            name: 'Google Site',
        },

        // Follow normal redirects from Google Sites
        redirects: 10,

        timeout: '10s',
    });

    /*
    |--------------------------------------------------------------------------
    | Record final response status
    |--------------------------------------------------------------------------
    */

    if (response.status === 200) {
        googleSiteStatus200.add(1);
    } else if (response.status === 403) {
        googleSiteStatus403.add(1);
    } else if (response.status === 429) {
        googleSiteStatus429.add(1);
    } else {
        googleSiteStatusOther.add(1);
    }

    /*
    |--------------------------------------------------------------------------
    | Validate response
    |--------------------------------------------------------------------------
    */

    check(response, {
        'Google Site status is 200': (r) =>
            r.status === 200,

        'Google Site responds within 2 seconds': (r) =>
            r.timings.duration < 2000,
    });
}

/*
|--------------------------------------------------------------------------
| Scenario 2 function: poll result.json
|--------------------------------------------------------------------------
*/

export function pollResult() {
    const response = http.get(RESULT_URL, {
        tags: {
            name: 'result.json',
        },

        redirects: 10,

        timeout: '10s',

        /*
        |--------------------------------------------------------------------------
        | Request headers
        |--------------------------------------------------------------------------
        |
        | These headers request fresh data. The URL remains constant, avoiding
        | high-cardinality metrics caused by unique timestamp query strings.
        |
        */

        headers: {
            Accept: 'application/json',
            'Cache-Control': 'no-cache',
            Pragma: 'no-cache',
        },
    });

    /*
    |--------------------------------------------------------------------------
    | Record response status
    |--------------------------------------------------------------------------
    */

    if (response.status === 200) {
        resultJsonStatus200.add(1);
    } else if (response.status === 403) {
        resultJsonStatus403.add(1);
    } else if (response.status === 429) {
        resultJsonStatus429.add(1);
    } else {
        resultJsonStatusOther.add(1);
    }

    /*
    |--------------------------------------------------------------------------
    | Validate response
    |--------------------------------------------------------------------------
    */

    check(response, {
        'result.json status is 200': (r) =>
            r.status === 200,

        'result.json responds within 2 seconds': (r) =>
            r.timings.duration < 2000,

        'result.json is not empty': (r) =>
            r.body !== null &&
            r.body !== undefined &&
            r.body.length > 0,

        'result.json contains valid JSON': (r) => {
            try {
                JSON.parse(r.body);
                return true;
            } catch (error) {
                return false;
            }
        },
    });

    /*
    |--------------------------------------------------------------------------
    | Polling interval
    |--------------------------------------------------------------------------
    |
    | Each active user waits two seconds before checking result.json again.
    |
    */

    sleep(2);
}