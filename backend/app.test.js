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
});
