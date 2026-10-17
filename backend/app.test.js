const request = require('supertest');
const app = require('./index');
const axios = require('axios');
const MockAdapter = require('axios-mock-adapter');

const mockAxios = new MockAdapter(axios);

describe('POST /api/upload-worklogs', () => {
    beforeEach(() => {
        mockAxios.reset();
    });

    it('should return 400 if missing jira URL or Token', async () => {
        const res = await request(app)
            .post('/api/upload-worklogs')
            .attach('file', Buffer.from('date,description,time_spent,issue_id\n8/1/2026,Testing,17m,HIFDHPRO-1132'), 'test.csv');
        
        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing Jira URL or Token/);
    });

    it('should return 400 if missing file', async () => {
        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token');
        
        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing CSV file/);
    });

    it('should successfully upload worklogs', async () => {
        // Mock success response from Jira API
        mockAxios.onPost(/worklog/).reply(201, { id: '1001' });

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing of single device login,17m,HIFDHPRO-1132\n8/1/2026,Another test,25m,HIFDHPRO-1142';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(2);
        expect(res.body.errorCount).toEqual(0);
        expect(res.body.logs[0].worklogId).toEqual('1001');

        // Verify request payload redaction/security logic is sound
        // (Ensure no tokens are reflected in the response)
        expect(JSON.stringify(res.body)).not.toMatch(/my-token/);
    });

    it('should handle Jira API permission failures (403)', async () => {
        mockAxios.onPost(/worklog/).reply(403, { errorMessages: ['You do not have permission to log work'] });

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,17m,HIFDHPRO-1132';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200); // the request parsed the file successfully
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/permission/);
    });

    it('should handle missing issue_id or time_spent in CSV', async () => {
        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,,HIFDHPRO-1132'; // Missing time_spent

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/Missing issue_id or time_spent/);
    });

    it('should handle network timeouts/failures', async () => {
        mockAxios.onPost(/worklog/).networkError();

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,17m,HIFDHPRO-1132';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/Network Error/);
    });

    it('should handle Jira field validation errors (400)', async () => {
        mockAxios.onPost(/worklog/).reply(400, { errors: { timeSpent: 'You must enter a valid time duration' } });

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,invalid_time,HIFDHPRO-1132';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/timeSpent: You must enter a valid time duration/);
    });

    it('should handle Jira 401 authentication failures with clear message', async () => {
        mockAxios.onPost(/worklog/).reply(401, {});

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,17m,HIFDHPRO-1132';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'invalid-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/Authentication failed \(401\)/);
    });

    it('should handle Jira 404 issue not found with clear message', async () => {
        mockAxios.onPost(/worklog/).reply(404, {});

        const csvData = 'date,description,time_spent,issue_id\n8/1/2026,Testing,17m,NONEXISTENT-999';

        const res = await request(app)
            .post('/api/upload-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .attach('file', Buffer.from(csvData), 'test.csv');
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.successCount).toEqual(0);
        expect(res.body.errorCount).toEqual(1);
        expect(res.body.errors[0].error).toMatch(/NONEXISTENT-999.*not found/);
    });
});

describe('POST /api/manual-worklogs', () => {
    beforeEach(() => {
        mockAxios.reset();
    });

    it('should return 400 if missing Jira URL or Token', async () => {
        const res = await request(app)
            .post('/api/manual-worklogs')
            .send({ worklogs: [{ date: '2026-08-01', description: 'Testing', time_spent: '1h', issue_id: 'TEST-1' }] });

        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing Jira URL or Token/);
    });

    it('should return 400 if worklogs array is missing or empty', async () => {
        const res = await request(app)
            .post('/api/manual-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({ worklogs: [] });

        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing or empty worklogs list/);
    });

    it('should successfully upload manual worklogs directly without a CSV file', async () => {
        mockAxios.onPost(/worklog/).reply(201, { id: '2001' });

        const worklogs = [
            { date: '2026-08-01', description: 'Code review', time_spent: '1h 30m', issue_id: 'HIFDHPRO-1031' },
            { date: '2026-08-01', description: 'Bug fixing', time_spent: '45m', issue_id: 'HIFDHPRO-1032' }
        ];

        const res = await request(app)
            .post('/api/manual-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({ worklogs });

        expect(res.statusCode).toEqual(200);
        expect(res.body.totalProcessed).toEqual(2);
        expect(res.body.successCount).toEqual(2);
        expect(res.body.errorCount).toEqual(0);
        expect(res.body.logs[0].worklogId).toEqual('2001');
    });
});

describe('POST /api/verify-credentials', () => {
    beforeEach(() => {
        mockAxios.reset();
    });

    it('should return 400 if missing Jira URL or Token', async () => {
        const res = await request(app)
            .post('/api/verify-credentials')
            .send({ jiraUrl: 'https://test.atlassian.net' });

        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing Jira URL or API Token/);
    });

    it('should return 200 and user info on valid Jira credentials', async () => {
        mockAxios.onGet(/myself/).reply(200, {
            displayName: 'John Jira',
            emailAddress: 'john@example.com',
            accountId: 'acc-12345'
        });

        const res = await request(app)
            .post('/api/verify-credentials')
            .send({
                jiraUrl: 'https://test.atlassian.net',
                jiraEmail: 'john@example.com',
                jiraToken: 'valid-token'
            });

        expect(res.statusCode).toEqual(200);
        expect(res.body.valid).toBe(true);
        expect(res.body.user.displayName).toEqual('John Jira');
        expect(res.body.user.emailAddress).toEqual('john@example.com');
    });

    it('should return 401 on invalid token or authentication failure', async () => {
        mockAxios.onGet(/myself/).reply(401, {
            errorMessages: ['Unauthorized']
        });

        const res = await request(app)
            .post('/api/verify-credentials')
            .send({
                jiraUrl: 'https://test.atlassian.net',
                jiraEmail: 'john@example.com',
                jiraToken: 'bad-token'
            });

        expect(res.statusCode).toEqual(401);
        expect(res.body.error).toMatch(/Authentication failed \(401 Unauthorized\)/);
    });

    it('should return 404 if Jira URL does not exist', async () => {
        mockAxios.onGet(/myself/).reply(404, {});

        const res = await request(app)
            .post('/api/verify-credentials')
            .send({
                jiraUrl: 'https://nonexistent.atlassian.net',
                jiraToken: 'some-token'
            });

        expect(res.statusCode).toEqual(404);
        expect(res.body.error).toMatch(/Jira URL not found \(404\)/);
    });
});

describe('POST /api/fetch-worklogs', () => {
    beforeEach(() => {
        mockAxios.reset();
    });

    it('should return 400 if missing Jira URL or Token', async () => {
        const res = await request(app)
            .post('/api/fetch-worklogs')
            .send({ startDate: '2026-08-01', endDate: '2026-08-31' });

        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Missing Jira URL or API Token/);
    });

    it('should return 400 if missing startDate or endDate', async () => {
        const res = await request(app)
            .post('/api/fetch-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({});

        expect(res.statusCode).toEqual(400);
        expect(res.body.error).toMatch(/Both Start Date and End Date are required/);
    });

    it('should fetch worklogs for a specific issueKey filtered by date', async () => {
        mockAxios.onGet(/\/issue\/HIFDHPRO-1031\?fields=summary/).reply(200, {
            fields: { summary: 'Implement authentication' }
        });

        mockAxios.onGet(/\/issue\/HIFDHPRO-1031\/worklog/).reply(200, {
            worklogs: [
                {
                    id: '101',
                    started: '2026-08-05T09:00:00.000+0000',
                    timeSpent: '2h',
                    timeSpentSeconds: 7200,
                    comment: 'Code implementation',
                    author: { displayName: 'Alice Dev', emailAddress: 'alice@company.com' }
                },
                {
                    id: '102',
                    started: '2026-07-01T09:00:00.000+0000', // out of range
                    timeSpent: '1h',
                    timeSpentSeconds: 3600,
                    comment: 'Old work',
                    author: { displayName: 'Alice Dev', emailAddress: 'alice@company.com' }
                }
            ]
        });

        const res = await request(app)
            .post('/api/fetch-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({
                startDate: '2026-08-01',
                endDate: '2026-08-31',
                issueKey: 'HIFDHPRO-1031',
                onlyMyLogs: false
            });

        expect(res.statusCode).toEqual(200);
        expect(res.body.totalCount).toEqual(1);
        expect(res.body.worklogs[0].id).toEqual('101');
        expect(res.body.worklogs[0].issueSummary).toEqual('Implement authentication');
        expect(res.body.worklogs[0].timeSpent).toEqual('2h');
        expect(res.body.totalSeconds).toEqual(7200);
    });

    it('should search and fetch worklogs across issues via JQL', async () => {
        mockAxios.onPost(/search/).reply(200, {
            issues: [
                {
                    key: 'HIFDHPRO-1032',
                    fields: {
                        summary: 'Bug fixing',
                        worklog: {
                            total: 1,
                            worklogs: [
                                {
                                    id: '201',
                                    started: '2026-08-10T14:30:00.000+0000',
                                    timeSpent: '1h 30m',
                                    timeSpentSeconds: 5400,
                                    comment: 'Investigated null pointer',
                                    author: { displayName: 'Bob Tester', emailAddress: 'bob@company.com' }
                                }
                            ]
                        }
                    }
                }
            ]
        });

        const res = await request(app)
            .post('/api/fetch-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({
                startDate: '2026-08-01',
                endDate: '2026-08-31',
                onlyMyLogs: false
            });

        expect(res.statusCode).toEqual(200);
        expect(res.body.totalCount).toEqual(1);
        expect(res.body.worklogs[0].issueId).toEqual('HIFDHPRO-1032');
        expect(res.body.worklogs[0].timeSpent).toEqual('1h 30m');
        expect(res.body.totalSeconds).toEqual(5400);
    });

    it('should strictly filter out teammates worklogs when onlyMyLogs is true using accountId', async () => {
        mockAxios.onPost(/search/).reply(200, {
            issues: [
                {
                    key: 'HIFDHPRO-1033',
                    fields: {
                        summary: 'Collaboration task',
                        worklog: {
                            total: 2,
                            worklogs: [
                                {
                                    id: '301',
                                    started: '2026-08-12T10:00:00.000+0000',
                                    timeSpent: '2h',
                                    timeSpentSeconds: 7200,
                                    comment: 'My work on this ticket',
                                    author: { accountId: 'acc-me', displayName: 'Current User' }
                                },
                                {
                                    id: '302',
                                    started: '2026-08-12T11:00:00.000+0000',
                                    timeSpent: '4h',
                                    timeSpentSeconds: 14400,
                                    comment: 'Teammates work on this ticket',
                                    author: { accountId: 'acc-other-teammate', displayName: 'Other Person' }
                                }
                            ]
                        }
                    }
                }
            ]
        });

        const res = await request(app)
            .post('/api/fetch-worklogs')
            .set('x-jira-url', 'https://test.atlassian.net')
            .set('x-jira-token', 'my-token')
            .send({
                startDate: '2026-08-01',
                endDate: '2026-08-31',
                onlyMyLogs: true,
                currentUser: {
                    accountId: 'acc-me',
                    displayName: 'Current User'
                }
            });

        expect(res.statusCode).toEqual(200);
        expect(res.body.totalCount).toEqual(1);
        expect(res.body.worklogs.length).toEqual(1);
        expect(res.body.worklogs[0].id).toEqual('301');
        expect(res.body.worklogs[0].comment).toEqual('My work on this ticket');
        expect(res.body.totalSeconds).toEqual(7200);
    });
});





