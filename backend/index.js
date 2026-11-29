const express = require('express');
const cors = require('cors');
const multer = require('multer');
const csv = require('csv-parser');
const axios = require('axios');
const stream = require('stream');

const app = express();
// This server forwards Jira credentials, so only the local frontend may call it
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
app.use(cors({
    origin: (origin, cb) => cb(null, !origin || LOCAL_ORIGIN.test(origin))
}));
app.use(express.json({ limit: '2mb' }));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Run a Jira request, retrying when Jira rate-limits us (429) or is briefly unavailable (503)
async function withRetry(requestFn, { retries = 3, baseDelayMs = 1000 } = {}) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await requestFn();
        } catch (err) {
            const status = err.response?.status;
            if (attempt >= retries || (status !== 429 && status !== 503)) throw err;
            const retryAfter = Number(err.response?.headers?.['retry-after']);
            const delay = Number.isFinite(retryAfter) && retryAfter > 0
                ? Math.min(retryAfter * 1000, 30000)
                : baseDelayMs * 2 ** attempt;
            await sleep(delay);
        }
    }
}

// Run an async fn over items with at most `limit` in flight at once
async function mapWithConcurrency(items, limit, fn) {
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            await fn(items[index], index);
        }
    });
    await Promise.all(workers);
}

const SEARCH_ENDPOINTS = ['/rest/api/3/search/jql', '/rest/api/2/search/jql', '/rest/api/2/search'];
const MAX_SEARCH_ISSUES = 1000;

// Format date to Jira format: YYYY-MM-DDThh:mm:ss.000+0000
function formatJiraDate(dateString) {
    try {
        if (!dateString) return null;
        // A bare date is anchored at 12:00 UTC so the worklog stays on the same calendar
        // day for users anywhere from UTC-11 to UTC+11. Midnight UTC would push it to the
        // previous day for anyone west of Greenwich.
        if (DATE_ONLY.test(dateString)) {
            const [y, m, d] = dateString.split('-').map(Number);
            const check = new Date(Date.UTC(y, m - 1, d));
            if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
            return `${dateString}T12:00:00.000+0000`;
        }
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return null;
        
        // Jira requires this exact format with timezone offset
        const isoString = date.toISOString(); // e.g. "2026-08-01T00:00:00.000Z"
        return isoString.replace('Z', '+0000');
    } catch (err) {
        return null;
    }
}

// Convert "hh:mm:ss" or "hh:mm" to seconds for Jira
function timeToSeconds(timeStr) {
    if (!timeStr) return null;
    timeStr = timeStr.trim();

    // Check if it's a pure number (e.g., "78.26666667", "15") meaning total minutes
    if (!isNaN(Number(timeStr))) {
        const minutes = parseFloat(timeStr);
        return Math.floor(minutes * 60);
    }

    if (!timeStr.includes(':')) return null; // Let Jira handle standard formats like "1h 30m"

    const parts = timeStr.split(':');
    let seconds = 0;
    if (parts.length === 3) { // hh:mm:ss
        seconds = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseInt(parts[2], 10);
    } else if (parts.length === 2) { // hh:mm
        seconds = parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60;
    } else {
        return null;
    }
    return isNaN(seconds) ? null : Math.floor(seconds);
}

// Process an array of worklog rows against Jira API
async function processWorklogs(rows, { jiraUrl, jiraEmail, jiraToken }) {
    let authHeader = '';
    if (jiraEmail) {
        const encoded = Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64');
        authHeader = `Basic ${encoded}`;
    } else {
        authHeader = `Bearer ${jiraToken}`;
    }

    const logs = [];
    const errors = [];

    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        // Support common CSV header variations gracefully
        const date = (row.date || row.Date || row.work_date || row['work date'] || row['Work Date'] || '')?.trim();
        const description = (row.description || row.Description || row.comment || row.Comment || row.summary || row.Summary || '')?.trim();
        const time_spent = (row.time_spent || row['time_spent'] || row['time spent'] || row['Time Spent'] || row.timeSpent || row.duration || row.Duration || row.hours || row.Hours || '')?.trim();
        const issue_id = (row.issue_id || row['issue_id'] || row['issue key'] || row['Issue Key'] || row['issue_key'] || row['Issue ID'] || row['issue id'] || row.issueId || row.key || row.Key || '')?.trim();

        if (!issue_id || !time_spent) {
            errors.push({ row: i + 1, issue_id: issue_id || 'N/A', error: 'Missing issue_id or time_spent' });
            continue;
        }

        const payload = {
            comment: description || ''
        };

        const parsedSeconds = timeToSeconds(time_spent);
        if (parsedSeconds !== null) {
            payload.timeSpentSeconds = parsedSeconds;
        } else {
            payload.timeSpent = time_spent; // Use Jira default like "17m"
        }

        const startedDate = formatJiraDate(date);
        if (startedDate) {
            payload.started = startedDate;
        } else if (date) {
            // Without this, Jira would silently log the work against "now"
            errors.push({ row: i + 1, issue_id, error: `Invalid date '${date}' (expected YYYY-MM-DD)` });
            continue;
        }

        try {
            const baseUrl = jiraUrl.replace(/\/+$/, ''); // remove trailing slash
            // Use v2 API as it works across most Jira versions and accepts plain text comment
            const url = `${baseUrl}/rest/api/2/issue/${encodeURIComponent(issue_id)}/worklog`;

            const response = await withRetry(() => axios.post(url, payload, {
                headers: {
                    'Authorization': authHeader,
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                timeout: 20000
            }));

            logs.push({ row: i + 1, issue_id, status: 'Success', worklogId: response.data.id });
        } catch (err) {
            let errorMsg = '';
            if (err.response?.data?.errorMessages && err.response.data.errorMessages.length > 0) {
                errorMsg = err.response.data.errorMessages.join(', ');
            } else if (err.response?.data?.errors && Object.keys(err.response.data.errors).length > 0) {
                errorMsg = Object.entries(err.response.data.errors)
                    .map(([field, msg]) => `${field}: ${msg}`)
                    .join(', ');
            } else if (err.response?.data?.message) {
                errorMsg = err.response.data.message;
            } else if (err.response?.status === 401) {
                errorMsg = 'Authentication failed (401): Check your Jira email and API token';
            } else if (err.response?.status === 403) {
                errorMsg = 'Permission denied (403): You do not have permission to log work on this issue';
            } else if (err.response?.status === 404) {
                errorMsg = `Issue '${issue_id}' not found or Jira base URL is invalid (404)`;
            } else if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
                errorMsg = `Network connection failed: Cannot reach Jira at ${jiraUrl}`;
            } else {
                errorMsg = err.message || 'Unknown error logging worklog';
            }
            errors.push({ row: i + 1, issue_id, error: errorMsg });
        }
    }

    return {
        message: 'Upload process completed',
        totalProcessed: rows.length,
        successCount: logs.length,
        errorCount: errors.length,
        logs,
        errors
    };
}

// Upload CSV file endpoint
app.post('/api/upload-worklogs', upload.single('file'), async (req, res) => {
    try {
        const jiraUrl = (req.headers['x-jira-url'] || '').trim();
        const jiraEmail = (req.headers['x-jira-email'] || '').trim();
        const jiraToken = (req.headers['x-jira-token'] || '').trim();

        if (!jiraUrl || !jiraToken) {
            return res.status(400).json({ error: 'Missing Jira URL or Token' });
        }
        if (!req.file) {
            return res.status(400).json({ error: 'Missing CSV file' });
        }

        const results = [];
        const bufferStream = new stream.PassThrough();
        bufferStream.end(req.file.buffer);

        // Parse CSV
        bufferStream
            .pipe(csv())
            .on('error', (err) => {
                res.status(400).json({ error: `Failed to parse CSV file: ${err.message}` });
            })
            .on('data', (data) => results.push(data))
            .on('end', async () => {
                const outcome = await processWorklogs(results, { jiraUrl, jiraEmail, jiraToken });
                res.json(outcome);
            });

    } catch (error) {
        console.error('Server error during upload', error);
        res.status(500).json({ error: 'An unexpected server error occurred' });
    }
});

// Direct Manual worklog upload endpoint (no CSV required)
app.post('/api/manual-worklogs', async (req, res) => {
    try {
        const jiraUrl = (req.headers['x-jira-url'] || '').trim();
        const jiraEmail = (req.headers['x-jira-email'] || '').trim();
        const jiraToken = (req.headers['x-jira-token'] || '').trim();

        if (!jiraUrl || !jiraToken) {
            return res.status(400).json({ error: 'Missing Jira URL or Token' });
        }

        const worklogs = req.body?.worklogs;
        if (!worklogs || !Array.isArray(worklogs) || worklogs.length === 0) {
            return res.status(400).json({ error: 'Missing or empty worklogs list' });
        }

        const outcome = await processWorklogs(worklogs, { jiraUrl, jiraEmail, jiraToken });
        res.json(outcome);
    } catch (error) {
        console.error('Server error during manual upload', error);
        res.status(500).json({ error: 'An unexpected server error occurred' });
    }
});

// Verify and authenticate Jira credentials endpoint
app.post('/api/verify-credentials', async (req, res) => {
    try {
        const jiraUrl = (req.headers['x-jira-url'] || req.body?.jiraUrl || '').trim();
        const jiraEmail = (req.headers['x-jira-email'] || req.body?.jiraEmail || '').trim();
        const jiraToken = (req.headers['x-jira-token'] || req.body?.jiraToken || '').trim();

        if (!jiraUrl || !jiraToken) {
            return res.status(400).json({ error: 'Missing Jira URL or API Token' });
        }

        // Setup Auth Header
        let authHeader = '';
        if (jiraEmail) {
            const encoded = Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64');
            authHeader = `Basic ${encoded}`;
        } else {
            authHeader = `Bearer ${jiraToken}`;
        }

        const baseUrl = jiraUrl.replace(/\/+$/, '');
        const url = `${baseUrl}/rest/api/2/myself`;

        const response = await axios.get(url, {
            headers: {
                'Authorization': authHeader,
                'Accept': 'application/json'
            },
            timeout: 10000
        });

        const userData = response.data;
        res.json({
            valid: true,
            user: {
                displayName: userData.displayName || userData.name || jiraEmail || 'Jira User',
                emailAddress: userData.emailAddress || jiraEmail,
                accountId: userData.accountId || userData.key || null
            }
        });
    } catch (err) {
        if (err.response?.status === 401) {
            return res.status(401).json({
                error: 'Authentication failed (401 Unauthorized). Please check your Jira email and API token.'
            });
        }
        if (err.response?.status === 403) {
            return res.status(403).json({
                error: 'Access forbidden (403). Your account or token lacks permission to access Jira REST API.'
            });
        }
        if (err.response?.status === 404) {
            return res.status(404).json({
                error: `Jira URL not found (404). Check your Base URL (e.g. https://your-domain.atlassian.net).`
            });
        }
        if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND') {
            return res.status(502).json({
                error: `Could not reach Jira server. Please verify the URL and network connection.`
            });
        }
        return res.status(err.response?.status || 500).json({
            error: err.response?.data?.errorMessages?.join(', ') || err.message || 'Failed to authenticate with Jira.'
        });
    }
});

// Helper to extract clean text from Jira comment (supports plain string or Atlassian Document Format)
function extractCommentText(comment) {
    if (!comment) return '';
    if (typeof comment === 'string') return comment;
    if (typeof comment === 'object') {
        const extract = (node) => {
            if (!node) return '';
            if (node.text) return node.text;
            if (node.content && Array.isArray(node.content)) {
                return node.content.map(extract).join(' ');
            }
            return '';
        };
        return extract(comment).trim();
    }
    return '';
}

// Helper to determine if a worklog author matches the authenticated/current user
function isWorklogAuthorMatch(author, currentUser) {
    if (!currentUser) return true;
    if (!author) return false;

    // 1. Jira Cloud: Match by accountId
    if (currentUser.accountId && author.accountId) {
        if (currentUser.accountId === author.accountId) return true;
    }

    // 2. Jira Server / On-Premise: Match by emailAddress
    if (currentUser.emailAddress && author.emailAddress) {
        if (currentUser.emailAddress.toLowerCase() === author.emailAddress.toLowerCase()) return true;
    }

    // 3. Match by username or key
    if (currentUser.name && (author.name || author.key)) {
        const authName = (author.name || author.key || '').toLowerCase();
        if (currentUser.name.toLowerCase() === authName) return true;
    }

    // 4. Match by displayName
    if (currentUser.displayName && author.displayName) {
        if (currentUser.displayName.trim().toLowerCase() === author.displayName.trim().toLowerCase()) return true;
    }

    // 5. Match email prefix against author.name
    if (currentUser.emailAddress && author.name) {
        const emailPrefix = currentUser.emailAddress.split('@')[0].toLowerCase();
        if (author.name.toLowerCase() === emailPrefix) return true;
    }

    return false;
}

// Fetch worklogs within a specified date range
app.post('/api/fetch-worklogs', async (req, res) => {
    try {
        const jiraUrl = (req.headers['x-jira-url'] || req.body?.jiraUrl || '').trim();
        const jiraEmail = (req.headers['x-jira-email'] || req.body?.jiraEmail || '').trim();
        const jiraToken = (req.headers['x-jira-token'] || req.body?.jiraToken || '').trim();

        if (!jiraUrl || !jiraToken) {
            return res.status(400).json({ error: 'Missing Jira URL or API Token' });
        }

        const startDate = req.body?.startDate?.trim();
        const endDate = req.body?.endDate?.trim();
        const issueKey = req.body?.issueKey?.trim();
        const onlyMyLogs = req.body?.onlyMyLogs ?? true;

        if (!startDate || !endDate) {
            return res.status(400).json({ error: 'Both Start Date and End Date are required' });
        }
        // Dates are interpolated into JQL, so only accept strict YYYY-MM-DD
        if (!DATE_ONLY.test(startDate) || !DATE_ONLY.test(endDate)) {
            return res.status(400).json({ error: 'Dates must be in YYYY-MM-DD format' });
        }
        if (startDate > endDate) {
            return res.status(400).json({ error: 'Start Date must be on or before End Date' });
        }
        if (issueKey && !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(issueKey)) {
            return res.status(400).json({ error: `'${issueKey}' is not a valid Jira issue key (e.g. PROJ-123)` });
        }

        // Setup Auth Header
        let authHeader = '';
        if (jiraEmail) {
            const encoded = Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64');
            authHeader = `Basic ${encoded}`;
        } else {
            authHeader = `Bearer ${jiraToken}`;
        }

        const baseUrl = jiraUrl.replace(/\/+$/, '');
        const clientHeaders = {
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Accept': 'application/json'
        };

        // Resolve current user profile for strict worklog author filtering
        let currentAccount = {
            accountId: req.body?.currentUser?.accountId || req.headers['x-jira-account-id'] || null,
            displayName: req.body?.currentUser?.displayName || req.headers['x-jira-display-name'] || null,
            emailAddress: req.body?.currentUser?.emailAddress || jiraEmail || null,
            name: req.body?.currentUser?.name || null
        };

        // If onlyMyLogs is requested and accountId is not yet resolved, query myself endpoint
        if (onlyMyLogs && !currentAccount.accountId) {
            try {
                const myselfRes = await axios.get(`${baseUrl}/rest/api/2/myself`, {
                    headers: clientHeaders,
                    timeout: 6000
                });
                if (myselfRes.data) {
                    currentAccount.accountId = myselfRes.data.accountId || myselfRes.data.key || currentAccount.accountId;
                    currentAccount.displayName = myselfRes.data.displayName || myselfRes.data.name || currentAccount.displayName;
                    currentAccount.emailAddress = myselfRes.data.emailAddress || currentAccount.emailAddress;
                    currentAccount.name = myselfRes.data.name || currentAccount.name;
                }
            } catch (err) {
                // Proceed with existing currentAccount
            }
        }

        const matchingWorklogs = [];
        const warnings = [];

        if (issueKey) {
            // Fetch worklogs for a single specific issue
            let issueSummary = issueKey;
            try {
                const issueRes = await axios.get(`${baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}?fields=summary`, {
                    headers: clientHeaders,
                    timeout: 10000
                });
                issueSummary = issueRes.data?.fields?.summary || issueKey;
            } catch (e) {
                // Ignore summary failure, proceed with key
            }

            const worklogRes = await axios.get(`${baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}/worklog`, {
                headers: clientHeaders,
                timeout: 10000
            });

            const worklogItems = worklogRes.data?.worklogs || [];
            for (const wl of worklogItems) {
                const logDate = wl.started ? wl.started.split('T')[0] : '';
                if (logDate >= startDate && logDate <= endDate) {
                    if (onlyMyLogs && (currentAccount.accountId || currentAccount.emailAddress || currentAccount.displayName)) {
                        if (!isWorklogAuthorMatch(wl.author, currentAccount)) {
                            continue; // Skip logs from teammates
                        }
                    }
                    matchingWorklogs.push({
                        id: wl.id,
                        issueId: issueKey,
                        issueSummary,
                        date: logDate,
                        started: wl.started,
                        timeSpent: wl.timeSpent || '0m',
                        timeSpentSeconds: wl.timeSpentSeconds || 0,
                        comment: extractCommentText(wl.comment),
                        author: {
                            displayName: wl.author?.displayName || wl.author?.name || 'Unknown',
                            emailAddress: wl.author?.emailAddress || '',
                            accountId: wl.author?.accountId || ''
                        }
                    });
                }
            }
        } else {
            // General Date Range Search via JQL (Migrated to /rest/api/3/search/jql per CHANGE-2046)
            let jql = `worklogDate >= "${startDate}" AND worklogDate <= "${endDate}"`;
            if (onlyMyLogs) {
                jql += ' AND worklogAuthor = currentUser()';
            }
            jql += ' ORDER BY updated DESC';

            // Query /rest/api/3/search/jql with fallback for on-premise Jira Server/Data Center,
            // following pagination so date ranges touching many issues are not cut off
            async function executeJqlSearch(jqlQuery) {
                const searchPayload = {
                    jql: jqlQuery,
                    fields: ['summary', 'worklog', 'status', 'project'],
                    maxResults: 100
                };
                const post = (path, payload) => withRetry(() => axios.post(`${baseUrl}${path}`, payload, {
                    headers: clientHeaders,
                    timeout: 15000
                }));

                let endpoint;
                let page;
                for (const candidate of SEARCH_ENDPOINTS) {
                    try {
                        page = (await post(candidate, searchPayload)).data;
                        endpoint = candidate;
                        break;
                    } catch (err) {
                        if (err.response?.status !== 404 || candidate === SEARCH_ENDPOINTS.at(-1)) throw err;
                    }
                }

                // Enhanced search (/search/jql) pages by token; legacy /search pages by offset
                const usesToken = endpoint.endsWith('/search/jql');
                const found = [...(page?.issues || [])];
                while (found.length < MAX_SEARCH_ISSUES) {
                    let nextPayload;
                    if (usesToken) {
                        if (page?.isLast || !page?.nextPageToken) break;
                        nextPayload = { ...searchPayload, nextPageToken: page.nextPageToken };
                    } else {
                        if (!page?.issues?.length || found.length >= (page.total ?? 0)) break;
                        nextPayload = { ...searchPayload, startAt: found.length };
                    }
                    page = (await post(endpoint, nextPayload)).data;
                    found.push(...(page?.issues || []));
                }
                if (found.length >= MAX_SEARCH_ISSUES) {
                    warnings.push(`Only the first ${MAX_SEARCH_ISSUES} matching issues were scanned. Narrow the date range for complete results.`);
                }
                return found.slice(0, MAX_SEARCH_ISSUES);
            }

            let issues;
            try {
                issues = await executeJqlSearch(jql);
            } catch (searchErr) {
                // If currentUser() in JQL caused an error, retry without it
                if (onlyMyLogs) {
                    const fallbackJql = `worklogDate >= "${startDate}" AND worklogDate <= "${endDate}" ORDER BY updated DESC`;
                    issues = await executeJqlSearch(fallbackJql);
                } else {
                    throw searchErr;
                }
            }

            // Bounded concurrency avoids tripping Jira's rate limiter on large result sets
            await mapWithConcurrency(issues, 6, async (issue) => {
                    const issueKeyStr = issue.key;
                    const summary = issue.fields?.summary || issueKeyStr;
                    let worklogs = issue.fields?.worklog?.worklogs || [];

                    // Fetch worklogs if not returned in search results or if total exceeds page
                    if (!worklogs.length || (issue.fields?.worklog?.total && issue.fields.worklog.total > worklogs.length)) {
                        try {
                            const fullWorklogsRes = await withRetry(() => axios.get(
                                `${baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKeyStr)}/worklog`,
                                { headers: clientHeaders, timeout: 10000 }
                            ));
                            worklogs = fullWorklogsRes.data?.worklogs || worklogs;
                        } catch (e) {
                            // Fall back to existing worklogs, but tell the user totals may be low
                            warnings.push(`Could not load all worklogs for ${issueKeyStr}; its totals may be incomplete.`);
                        }
                    }

                    for (const wl of worklogs) {
                        const logDate = wl.started ? wl.started.split('T')[0] : '';
                        if (logDate >= startDate && logDate <= endDate) {
                            // Filter out worklogs from other authors on the issue
                            if (onlyMyLogs && (currentAccount.accountId || currentAccount.emailAddress || currentAccount.displayName)) {
                                if (!isWorklogAuthorMatch(wl.author, currentAccount)) {
                                    continue; // Skip other teammates' worklogs!
                                }
                            }

                            matchingWorklogs.push({
                                id: wl.id,
                                issueId: issueKeyStr,
                                issueSummary: summary,
                                date: logDate,
                                started: wl.started,
                                timeSpent: wl.timeSpent || '0m',
                                timeSpentSeconds: wl.timeSpentSeconds || 0,
                                comment: extractCommentText(wl.comment),
                                author: {
                                    displayName: wl.author?.displayName || wl.author?.name || 'Unknown',
                                    emailAddress: wl.author?.emailAddress || '',
                                    accountId: wl.author?.accountId || ''
                                }
                            });
                        }
                    }
            });
        }

        // Sort by date descending, then by issueId
        matchingWorklogs.sort((a, b) => {
            const dateCmp = (b.date || '').localeCompare(a.date || '');
            if (dateCmp !== 0) return dateCmp;
            return (a.issueId || '').localeCompare(b.issueId || '');
        });

        const totalSeconds = matchingWorklogs.reduce((acc, w) => acc + (w.timeSpentSeconds || 0), 0);

        res.json({
            worklogs: matchingWorklogs,
            totalCount: matchingWorklogs.length,
            totalSeconds,
            startDate,
            endDate,
            warnings
        });

    } catch (err) {
        console.error('Fetch worklogs error:', err);
        let errorMsg = err.response?.data?.errorMessages?.join(', ') || err.message || 'Failed to fetch worklogs from Jira';
        res.status(err.response?.status || 500).json({ error: errorMsg });
    }
});

if (require.main === module) {
    const PORT = process.env.PORT || 3001;
    // Bind to loopback by default so other machines on the network can't use this as a Jira proxy
    const HOST = process.env.HOST || '127.0.0.1';
    app.listen(PORT, HOST, () => {
        console.log(`Backend server running on http://${HOST}:${PORT}`);
    });
}

module.exports = app;
