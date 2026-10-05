const express = require('express');
const cors = require('cors');
const multer = require('multer');
const csv = require('csv-parser');
const axios = require('axios');
const stream = require('stream');

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage() });

// Format date to Jira format: YYYY-MM-DDThh:mm:ss.000+0000
function formatJiraDate(dateString) {
    try {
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

app.post('/api/upload-worklogs', upload.single('file'), async (req, res) => {
    try {
        const jiraUrl = req.headers['x-jira-url'];
        const jiraEmail = req.headers['x-jira-email'];
        const jiraToken = req.headers['x-jira-token'];

        if (!jiraUrl || !jiraToken) {
            return res.status(400).json({ error: 'Missing Jira URL or Token' });
        }
        if (!req.file) {
            return res.status(400).json({ error: 'Missing CSV file' });
        }

        // Setup Auth Header
        let authHeader = '';
        if (jiraEmail) {
            // Jira Cloud Basic Auth
            const encoded = Buffer.from(`${jiraEmail}:${jiraToken}`).toString('base64');
            authHeader = `Basic ${encoded}`;
        } else {
            // Jira Data Center / Server Personal Access Token
            authHeader = `Bearer ${jiraToken}`;
        }

        const results = [];
        const bufferStream = new stream.PassThrough();
        bufferStream.end(req.file.buffer);

        // Parse CSV
        bufferStream
            .pipe(csv())
            .on('data', (data) => results.push(data))
            .on('end', async () => {
                const logs = [];
                const errors = [];

                for (let i = 0; i < results.length; i++) {
                    const row = results[i];
                    // Expected CSV format: date,description,time_spent,issue_id
                    const date = row.date?.trim();
                    const description = row.description?.trim();
                    const time_spent = row.time_spent?.trim();
                    const issue_id = row.issue_id?.trim();

                    if (!issue_id || !time_spent) {
                        errors.push({ row: i + 1, issue_id, error: 'Missing issue_id or time_spent' });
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
                    }

                    try {
                        const baseUrl = jiraUrl.replace(/\/$/, ''); // remove trailing slash
                        // Use v2 API as it works across most Jira versions and accepts plain text comment
                        const url = `${baseUrl}/rest/api/2/issue/${issue_id}/worklog`;
                        
                        const response = await axios.post(url, payload, {
                            headers: {
                                'Authorization': authHeader,
                                'Content-Type': 'application/json',
                                'Accept': 'application/json'
                            }
                        });

                        logs.push({ row: i + 1, issue_id, status: 'Success', worklogId: response.data.id });
                    } catch (err) {
                        const errorMsg = err.response?.data?.errorMessages?.join(', ') || err.message;
                        errors.push({ row: i + 1, issue_id, error: errorMsg });
                    }
                }

                res.json({
                    message: 'Upload process completed',
                    totalProcessed: results.length,
                    successCount: logs.length,
                    errorCount: errors.length,
                    logs,
                    errors
                });
            });

    } catch (error) {
        console.error('Server error during upload', error);
        res.status(500).json({ error: 'An unexpected server error occurred' });
    }
});

if (require.main === module) {
    const PORT = process.env.PORT || 3001;
    app.listen(PORT, () => {
        console.log(`Backend server running on port ${PORT}`);
    });
}

module.exports = app;
