import React, { useState, useRef, useMemo } from 'react';
import axios from 'axios';
import { 
  UploadCloud, 
  Loader2, 
  CheckCircle, 
  AlertCircle, 
  FileText, 
  Check, 
  X, 
  Eye,
  Clock,
  FileSpreadsheet,
  PenTool,
  Search,
  LogOut
} from 'lucide-react';
import Papa from 'papaparse';
import { useToast } from './components/ToastContext.jsx';
import { DailyTimeSummary } from './components/DailyTimeSummary.jsx';
import { ManualLogger } from './components/ManualLogger.jsx';
import { ConnectionScreen } from './components/ConnectionScreen.jsx';
import { WorklogViewer } from './components/WorklogViewer.jsx';
import { 
  calculateDailyTotals, 
  parseTimeToSeconds, 
  formatSecondsToHuman 
} from './utils/timeUtils.js';
import './index.css';

const STORAGE_KEY = 'jira_saved_credentials';
const getTodayString = () => new Date().toISOString().split('T')[0];

function getStoredCredentials() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.jiraUrl && parsed.jiraToken) {
        return {
          jiraUrl: parsed.jiraUrl || '',
          jiraEmail: parsed.jiraEmail || '',
          jiraToken: parsed.jiraToken || '',
          user: parsed.user || null,
          rememberDetails: parsed.rememberDetails ?? true,
          isAuthenticated: Boolean(parsed.user) // Auto-connect if verified user profile exists
        };
      }
    }
  } catch (err) {
    console.warn('Failed to parse saved credentials from localStorage:', err);
  }
  return {
    jiraUrl: '',
    jiraEmail: '',
    jiraToken: '',
    user: null,
    rememberDetails: true,
    isAuthenticated: false
  };
}

function App() {
  const toast = useToast();
  const initialCreds = useMemo(() => getStoredCredentials(), []);
  
  // Jira Credentials State
  const [jiraUrl, setJiraUrl] = useState(initialCreds.jiraUrl);
  const [jiraEmail, setJiraEmail] = useState(initialCreds.jiraEmail);
  const [jiraToken, setJiraToken] = useState(initialCreds.jiraToken);
  const [rememberDetails, setRememberDetails] = useState(initialCreds.rememberDetails);
  const [currentUser, setCurrentUser] = useState(initialCreds.user);
  const [isAuthenticated, setIsAuthenticated] = useState(initialCreds.isAuthenticated);
  const [isTestingCredentials, setIsTestingCredentials] = useState(false);
  const [authError, setAuthError] = useState(null);

  // Active Screen: 'csv', 'manual', or 'fetch'
  const [uploadMode, setUploadMode] = useState('csv');

  // CSV State
  const [file, setFile] = useState(null);
  const [previewData, setPreviewData] = useState([]);
  const [selectedFilterDate, setSelectedFilterDate] = useState(null);
  
  // Manual Worklog State
  const [manualRows, setManualRows] = useState([
    {
      id: '1',
      date: getTodayString(),
      description: '',
      time_spent: '1h',
      issue_id: ''
    },
    {
      id: '2',
      date: getTodayString(),
      description: '',
      time_spent: '30m',
      issue_id: ''
    }
  ]);
  const [manualFilterDate, setManualFilterDate] = useState(null);

  // Fetch Worklogs State
  const [fetchedWorklogs, setFetchedWorklogs] = useState(null);
  const [isFetchingLogs, setIsFetchingLogs] = useState(false);
  const [fetchedFilterDate, setFetchedFilterDate] = useState(null);

  // Upload status & results
  const [isUploading, setIsUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [error, setError] = useState(null);
  
  const fileInputRef = useRef(null);

  // Compute daily totals for CSV mode
  const csvDailySummary = useMemo(() => calculateDailyTotals(previewData), [previewData]);

  // Compute daily totals for Manual mode
  const manualDailySummary = useMemo(() => calculateDailyTotals(manualRows), [manualRows]);

  // Compute daily totals for Fetched Jira worklogs
  const fetchedDailySummary = useMemo(() => {
    if (!fetchedWorklogs || fetchedWorklogs.length === 0) {
      return { byDate: [], grandTotalSeconds: 0, formattedGrandTotal: '0m', decimalGrandTotal: '0.0 hrs', totalDays: 0, totalEntries: 0 };
    }
    const mappedRows = fetchedWorklogs.map((wl) => ({
      date: wl.date,
      description: wl.comment,
      time_spent: wl.timeSpent,
      issue_id: wl.issueId
    }));
    return calculateDailyTotals(mappedRows);
  }, [fetchedWorklogs]);

  // Displayed CSV rows with date filtering
  const displayedCsvRows = useMemo(() => {
    if (!selectedFilterDate) return previewData;
    return previewData.filter((r) => (r.date?.trim() || 'Unspecified Date') === selectedFilterDate);
  }, [previewData, selectedFilterDate]);

  // Total time successfully logged when upload completes
  const successfulLoggedSeconds = useMemo(() => {
    if (!uploadResult?.logs) return 0;
    const sourceRows = uploadMode === 'csv' ? previewData : manualRows;
    return uploadResult.logs.reduce((sum, log) => {
      const row = sourceRows[log.row - 1];
      return sum + (row ? parseTimeToSeconds(row.time_spent) : 0);
    }, 0);
  }, [uploadResult, uploadMode, previewData, manualRows]);

  // Authenticate and verify credentials on the connection screen
  const handleConnect = async () => {
    setAuthError(null);
    const trimmedUrl = jiraUrl.trim();
    const trimmedToken = jiraToken.trim();
    const trimmedEmail = jiraEmail.trim();

    if (!trimmedUrl) {
      const msg = 'Please enter your Jira Base URL.';
      setAuthError(msg);
      toast.error('Jira URL Required', msg, { category: 'Validation Error' });
      return;
    }

    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
      const msg = 'Jira URL must begin with "http://" or "https://".';
      setAuthError(msg);
      toast.error('Invalid URL Format', msg, { category: 'Validation Error' });
      return;
    }

    if (trimmedUrl.includes('atlassian.net') && !trimmedEmail) {
      const msg = 'Jira Cloud (*.atlassian.net) requires your Atlassian account email to authenticate.';
      setAuthError(msg);
      toast.error('Jira Email Required', msg, {
        category: 'Validation Error',
        detail: 'Please fill in the Jira Email field with your Atlassian account email address.'
      });
      return;
    }

    if (!trimmedToken) {
      const msg = 'Please enter your Jira API Token or Personal Access Token.';
      setAuthError(msg);
      toast.error('API Token Required', msg, { category: 'Validation Error' });
      return;
    }

    setIsTestingCredentials(true);

    try {
      const response = await axios.post('http://localhost:3001/api/verify-credentials', {
        jiraUrl: trimmedUrl,
        jiraEmail: trimmedEmail,
        jiraToken: trimmedToken
      });

      const user = response.data.user;
      setCurrentUser(user);
      setIsAuthenticated(true);

      // Save credentials in PC localStorage if requested
      if (rememberDetails) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          jiraUrl: trimmedUrl,
          jiraEmail: trimmedEmail,
          jiraToken: trimmedToken,
          user,
          rememberDetails: true
        }));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }

      toast.success(
        'Connection Verified!',
        `Authenticated as ${user.displayName || trimmedEmail || 'Jira User'}.`,
        { category: 'Jira Connected', duration: 4000 }
      );
    } catch (err) {
      console.error('Credential verification error:', err);
      let errMsg = 'Failed to authenticate with Jira.';
      let errTitle = 'Authentication Failed';

      if (err.code === 'ERR_NETWORK' || !err.response) {
        errTitle = 'Backend Server Unreachable';
        errMsg = 'Unable to reach backend server at http://localhost:3001. Please make sure the backend is running.';
      } else if (err.response?.status === 401) {
        errTitle = 'Authentication Failed (401)';
        errMsg = 'Jira rejected your credentials. Please double-check your Jira Email and API Token.';
      } else if (err.response?.status === 404) {
        errTitle = 'Jira URL Not Found (404)';
        errMsg = `Could not find Jira API at ${trimmedUrl}. Please verify the base URL.`;
      } else if (err.response?.data?.error) {
        errMsg = err.response.data.error;
      }

      setAuthError(errMsg);
      toast.error(errTitle, errMsg, {
        category: 'Connection Error',
        detail: `Status: ${err.response?.status || 'Network Error'} - ${err.message}`
      });
    } finally {
      setIsTestingCredentials(false);
    }
  };

  // Disconnect or switch credentials
  const handleDisconnect = () => {
    setIsAuthenticated(false);
    setUploadResult(null);
    setFetchedWorklogs(null);
    setError(null);
    localStorage.removeItem(STORAGE_KEY);
    toast.info('Disconnected', 'You can now enter or update your Jira credentials.');
  };

  // Handle CSV file selection and preview
  const parseAndPreviewCSV = (selectedFile) => {
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        if (!results.data || results.data.length === 0) {
          setPreviewData([]);
          setSelectedFilterDate(null);
          setError('The selected CSV file contains no data rows.');
          toast.warning('Empty CSV File', 'The selected CSV file does not contain any data rows.', {
            category: 'CSV Validation',
            detail: 'Please check that your CSV is not empty and contains data rows below the header.'
          });
          return;
        }

        setPreviewData(results.data);
        setSelectedFilterDate(null);

        // Check for required column headers: issue_id and time_spent
        const fields = results.meta?.fields || Object.keys(results.data[0] || {});
        const normalizedFields = fields.map(f => f.trim().toLowerCase());
        const hasIssueId = normalizedFields.includes('issue_id');
        const hasTimeSpent = normalizedFields.includes('time_spent');

        if (!hasIssueId || !hasTimeSpent) {
          const missing = [];
          if (!hasIssueId) missing.push('"issue_id"');
          if (!hasTimeSpent) missing.push('"time_spent"');
          
          toast.warning(
            'Missing Required Column Headers',
            `Upload may fail: Required column(s) ${missing.join(' and ')} were not detected.`,
            {
              category: 'CSV Format Warning',
              detail: `Found headers: [${fields.join(', ')}]. Expected format: date, description, time_spent, issue_id`,
              duration: 8000
            }
          );
        }
      },
      error: (err) => {
        console.error(err);
        const errorDetail = err?.message || 'Malformed CSV format or invalid encoding';
        setError(`Failed to parse CSV file: ${errorDetail}`);
        toast.error('CSV Parsing Error', 'Unable to parse the selected CSV file.', {
          category: 'CSV Parser Error',
          detail: errorDetail
        });
      }
    });
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (selected.type === 'text/csv' || selected.name.toLowerCase().endsWith('.csv')) {
        setFile(selected);
        setError(null);
        setSelectedFilterDate(null);
        parseAndPreviewCSV(selected);
      } else {
        setFile(null);
        setPreviewData([]);
        setSelectedFilterDate(null);
        const errorMsg = `"${selected.name}" is not a valid CSV file. Only .csv files are supported.`;
        setError(errorMsg);
        toast.error('Invalid File Type', errorMsg, {
          category: 'File Selection Error',
          detail: 'Please upload a comma-separated values (.csv) file.'
        });
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const dropped = e.dataTransfer.files[0];
      if (dropped.type === 'text/csv' || dropped.name.toLowerCase().endsWith('.csv')) {
        setFile(dropped);
        setError(null);
        setSelectedFilterDate(null);
        parseAndPreviewCSV(dropped);
      } else {
        setFile(null);
        setPreviewData([]);
        setSelectedFilterDate(null);
        const errorMsg = `"${dropped.name}" is not a valid CSV file. Only .csv files are supported.`;
        setError(errorMsg);
        toast.error('Invalid File Dropped', errorMsg, {
          category: 'File Drop Error',
          detail: 'Please drop a .csv file containing worklog records.'
        });
      }
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  // Process and display upload result outcome
  const handleUploadOutcome = (data, totalWorklogsCount, timeDurationFormatted) => {
    setUploadResult(data);

    if (data.errorCount > 0 && data.successCount === 0) {
      // All rows failed
      const firstErr = data.errors[0];
      const primaryReason = firstErr?.error || 'Jira rejected worklog requests';
      const failureTitle = `Upload Failed: All ${data.errorCount} Row(s) Rejected`;
      const failureMsg = `Unable to log work to Jira: ${primaryReason}`;
      
      let detailMsg = `First failure on Row ${firstErr?.row || 1} (Issue: ${firstErr?.issue_id || 'N/A'}): "${primaryReason}"`;
      if (primaryReason.toLowerCase().includes('does not exist or you do not have permission')) {
        detailMsg += ` [Check: 1. Does issue key ${firstErr?.issue_id} exist? 2. Does your user have "Browse Projects" & "Work on Issues" permissions? 3. For Jira Cloud, is Jira Email entered?]`;
      }
      if (data.errors.length > 1) {
        detailMsg += ` — plus ${data.errors.length - 1} more failed row(s). Check the summary table below.`;
      }

      setError(failureMsg);
      toast.error(failureTitle, failureMsg, {
        category: 'Jira Rejection Error',
        detail: detailMsg,
        duration: 10000
      });
    } else if (data.errorCount > 0 && data.successCount > 0) {
      // Partial failure
      const firstErr = data.errors[0];
      const warnTitle = `Partial Upload: ${data.errorCount} Row(s) Failed`;
      const warnMsg = `${data.successCount} worklog(s) uploaded, but ${data.errorCount} row(s) failed.`;
      const detailMsg = `First failed row is Row ${firstErr?.row || 1} (${firstErr?.issue_id || 'N/A'}): "${firstErr?.error || 'Unknown error'}"`;

      toast.warning(warnTitle, warnMsg, {
        category: 'Partial Upload Warning',
        detail: detailMsg,
        duration: 8000
      });
    } else if (data.successCount > 0) {
      // Complete success
      toast.success(
        'Upload Successful!',
        `Successfully uploaded all ${data.successCount} worklog(s) to Jira (${timeDurationFormatted}).`,
        {
          category: 'Upload Complete',
          duration: 5000
        }
      );
    } else {
      toast.warning(
        'No Worklogs Uploaded',
        'The server processed the request but zero worklogs were uploaded.',
        {
          category: 'Empty Result'
        }
      );
    }
  };

  // Handle generic network or HTTP errors during upload
  const handleUploadError = (err) => {
    console.error('Upload request error:', err);

    let errTitle = 'Upload Failed';
    let errCategory = 'Connection / Request Error';
    let errMsg = 'An error occurred during upload.';
    let errDetail = '';

    if (err.code === 'ERR_NETWORK' || !err.response) {
      errTitle = 'Backend Server Unreachable';
      errCategory = 'Network Connection Error';
      errMsg = 'Unable to connect to the backend server at http://localhost:3001.';
      errDetail = `Cannot reach backend. Please ensure the backend server is running (check terminal with npm start / node index.js). [${err.message || 'ERR_NETWORK'}]`;
    } else if (err.response?.status === 400) {
      errTitle = 'Upload Rejected (400 Bad Request)';
      errCategory = 'Invalid Parameters';
      errMsg = err.response.data?.error || 'The server rejected the request parameters or data.';
      errDetail = `Server response: ${err.response.data?.error || 'Bad request'}`;
    } else if (err.response?.status === 401) {
      errTitle = 'Authentication Failed (401 Unauthorized)';
      errCategory = 'Jira Credentials Error';
      errMsg = 'Jira rejected authentication. Please check your Jira email and API token.';
      errDetail = err.response.data?.error || 'HTTP 401: Invalid API token or user credentials.';
    } else if (err.response?.status === 403) {
      errTitle = 'Access Denied (403 Forbidden)';
      errCategory = 'Jira Permission Error';
      errMsg = 'Permission denied: Your Jira account does not have access to log work on this instance.';
      errDetail = err.response.data?.error || 'HTTP 403: Forbidden';
    } else if (err.response?.status === 404) {
      errTitle = 'Endpoint or Jira URL Not Found (404)';
      errCategory = 'URL / Route Error';
      errMsg = 'The requested endpoint or Jira URL could not be resolved.';
      errDetail = `Please verify Jira Base URL: ${jiraUrl}`;
    } else if (err.response?.status >= 500) {
      errTitle = `Server Internal Error (${err.response.status})`;
      errCategory = 'Server Processing Error';
      errMsg = err.response.data?.error || 'The backend encountered an internal error processing the worklogs.';
      errDetail = `HTTP ${err.response.status}: ${err.response.statusText || 'Internal Server Error'}`;
    } else {
      errMsg = err.response?.data?.error || err.message || errMsg;
      errDetail = err.message || '';
    }

    setError(errMsg);
    toast.error(errTitle, errMsg, {
      category: errCategory,
      detail: errDetail,
      duration: 9000
    });
  };

  // Submit CSV file upload
  const handleCsvSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setUploadResult(null);

    if (!file) {
      const msg = 'Cannot upload: No CSV file selected.';
      setError(msg);
      toast.error('CSV File Required', msg, {
        category: 'Validation Block',
        detail: 'Please select or drag-and-drop a CSV file containing worklogs.'
      });
      return;
    }

    if (previewData.length === 0) {
      const msg = 'Cannot upload: The selected CSV contains no records to process.';
      setError(msg);
      toast.error('No Worklog Data', msg, {
        category: 'Validation Block',
        detail: 'Please provide a CSV with valid rows under headers date, description, time_spent, issue_id.'
      });
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post('http://localhost:3001/api/upload-worklogs', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'x-jira-url': jiraUrl.trim(),
          'x-jira-email': jiraEmail.trim(),
          'x-jira-token': jiraToken.trim()
        }
      });

      handleUploadOutcome(
        response.data, 
        previewData.length, 
        `${csvDailySummary.formattedGrandTotal} across ${csvDailySummary.totalDays} day(s)`
      );
    } catch (err) {
      handleUploadError(err);
    } finally {
      setIsUploading(false);
    }
  };

  // Submit Manual worklog rows directly (No CSV needed!)
  const handleManualSubmit = async () => {
    setError(null);
    setUploadResult(null);

    if (!manualRows || manualRows.length === 0) {
      const msg = 'Please add at least one worklog row to upload.';
      setError(msg);
      toast.error('No Rows to Upload', msg, { category: 'Manual Validation' });
      return;
    }

    // Validate each manual row has issue_id and time_spent
    for (let i = 0; i < manualRows.length; i++) {
      const row = manualRows[i];
      if (!row.issue_id || !row.issue_id.trim()) {
        const msg = `Row ${i + 1} is missing an Issue Key (e.g. HIFDHPRO-1031).`;
        setError(msg);
        toast.error('Missing Issue Key', msg, {
          category: 'Row Validation',
          detail: `Please fill in the Issue Key field for Row ${i + 1}.`
        });
        return;
      }

      if (!row.time_spent || !row.time_spent.trim()) {
        const msg = `Row ${i + 1} (${row.issue_id}) is missing Time Spent (e.g. 1h 30m, 45m).`;
        setError(msg);
        toast.error('Missing Time Spent', msg, {
          category: 'Row Validation',
          detail: `Please provide a duration like "1h", "45m", or "2h 30m" for Row ${i + 1}.`
        });
        return;
      }

      const parsedSecs = parseTimeToSeconds(row.time_spent);
      if (parsedSecs === 0) {
        const msg = `Row ${i + 1} has an unrecognized time format: "${row.time_spent}".`;
        setError(msg);
        toast.error('Invalid Time Format', msg, {
          category: 'Time Parsing Error',
          detail: 'Accepted formats: "1h 30m", "45m", "2h", "01:30", or numbers (minutes).'
        });
        return;
      }
    }

    setIsUploading(true);

    try {
      const response = await axios.post('http://localhost:3001/api/manual-worklogs', {
        worklogs: manualRows
      }, {
        headers: {
          'Content-Type': 'application/json',
          'x-jira-url': jiraUrl.trim(),
          'x-jira-email': jiraEmail.trim(),
          'x-jira-token': jiraToken.trim()
        }
      });

      handleUploadOutcome(
        response.data, 
        manualRows.length, 
        `${manualDailySummary.formattedGrandTotal} across ${manualDailySummary.totalDays} day(s)`
      );
    } catch (err) {
      handleUploadError(err);
    } finally {
      setIsUploading(false);
    }
  };

  // Fetch worklogs from Jira within a specified date range
  const handleFetchWorklogs = async ({ startDate, endDate, issueKey, onlyMyLogs }) => {
    setIsFetchingLogs(true);
    setFetchedFilterDate(null);
    setError(null);

    try {
      const response = await axios.post('http://localhost:3001/api/fetch-worklogs', {
        startDate,
        endDate,
        issueKey,
        onlyMyLogs,
        currentUser: {
          accountId: currentUser?.accountId,
          displayName: currentUser?.displayName,
          emailAddress: currentUser?.emailAddress || jiraEmail
        }
      }, {
        headers: {
          'Content-Type': 'application/json',
          'x-jira-url': jiraUrl.trim(),
          'x-jira-email': jiraEmail.trim(),
          'x-jira-token': jiraToken.trim(),
          'x-jira-account-id': currentUser?.accountId || '',
          'x-jira-display-name': currentUser?.displayName || ''
        }
      });

      const data = response.data;
      const logs = data.worklogs || [];
      setFetchedWorklogs(logs);

      if (logs.length > 0) {
        toast.success(
          'Worklogs Fetched!',
          `Retrieved ${logs.length} worklog(s) between ${startDate} and ${endDate}.`,
          { category: 'Jira Fetch Complete', duration: 4000 }
        );
      } else {
        toast.info(
          'No Worklogs Found',
          `No worklogs found between ${startDate} and ${endDate}.`,
          { category: 'Search Complete' }
        );
      }
    } catch (err) {
      console.error('Fetch worklogs error:', err);
      const errMsg = err.response?.data?.error || err.message || 'Failed to fetch worklogs from Jira';
      setError(errMsg);
      toast.error('Fetch Failed', errMsg, {
        category: 'Jira Query Error',
        detail: `Status: ${err.response?.status || 'Network Error'} - ${err.message}`
      });
    } finally {
      setIsFetchingLogs(false);
    }
  };

  // Export manual rows as CSV file
  const handleExportManualCSV = () => {
    if (!manualRows || manualRows.length === 0) {
      toast.warning('No Rows', 'No manual worklog rows to export.');
      return;
    }

    const headers = ['date', 'description', 'time_spent', 'issue_id'];
    const lines = [headers.join(',')];

    manualRows.forEach((r) => {
      const escapedDesc = `"${(r.description || '').replace(/"/g, '""')}"`;
      lines.push([r.date || '', escapedDesc, r.time_spent || '', r.issue_id || ''].join(','));
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = getTodayString();
    link.setAttribute('href', url);
    link.setAttribute('download', `jira_worklogs_manual_${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success('CSV Exported', `Saved ${manualRows.length} worklog(s) to CSV file.`, {
      category: 'Export Complete'
    });
  };

  // Export fetched Jira worklogs to CSV file
  const handleExportFetchedCSV = () => {
    if (!fetchedWorklogs || fetchedWorklogs.length === 0) {
      toast.warning('No Worklogs', 'No fetched worklogs to export.');
      return;
    }

    const headers = ['date', 'description', 'time_spent', 'issue_id', 'author'];
    const lines = [headers.join(',')];

    fetchedWorklogs.forEach((wl) => {
      const escapedDesc = `"${(wl.comment || '').replace(/"/g, '""')}"`;
      const escapedAuthor = `"${(wl.author?.displayName || wl.author?.emailAddress || '').replace(/"/g, '""')}"`;
      lines.push([wl.date || '', escapedDesc, wl.timeSpent || '', wl.issueId || '', escapedAuthor].join(','));
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = getTodayString();
    link.setAttribute('href', url);
    link.setAttribute('download', `jira_worklogs_fetched_${dateStamp}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success('CSV Exported', `Exported ${fetchedWorklogs.length} fetched worklog(s) to CSV file.`, {
      category: 'Export Complete'
    });
  };

  return (
    <div className="app-container">
      <div className="header">
        <h1>Jira Worklog Uploader</h1>
        <p>
          {isAuthenticated 
            ? 'Bulk upload your time spent using a simple CSV, enter logs manually, or fetch Jira logs' 
            : 'Authenticate your Atlassian Jira credentials to begin'}
        </p>
      </div>

      {/* SCREEN 1: SEPARATE CREDENTIALS SETUP & AUTHENTICATION SCREEN */}
      {!isAuthenticated ? (
        <ConnectionScreen
          jiraUrl={jiraUrl}
          setJiraUrl={setJiraUrl}
          jiraEmail={jiraEmail}
          setJiraEmail={setJiraEmail}
          jiraToken={jiraToken}
          setJiraToken={setJiraToken}
          rememberDetails={rememberDetails}
          setRememberDetails={setRememberDetails}
          onConnect={handleConnect}
          isTesting={isTestingCredentials}
          error={authError}
        />
      ) : (
        /* SCREEN 2: WORKLOG LOGGER & VIEWER SCREENS */
        <div className="glass-card">
          {error && (
            <div className="alert error">
              <AlertCircle size={20} />
              <span>{error}</span>
            </div>
          )}

          {/* Connected User Account Bar */}
          <div className="connected-bar">
            <div className="connected-info">
              <div className="connected-pulse-dot" />
              <div className="connected-text">
                <div>
                  Connected as <strong>{currentUser?.displayName || jiraEmail || 'Jira User'}</strong>
                </div>
                <div className="connected-domain">
                  {jiraUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="disconnect-btn"
              onClick={handleDisconnect}
              title="Change Jira URL, email, or API token"
            >
              <LogOut size={14} />
              <span>Switch Account / Disconnect</span>
            </button>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="mode-tabs-container">
            <button
              type="button"
              className={`mode-tab-btn ${uploadMode === 'csv' ? 'active' : ''}`}
              onClick={() => setUploadMode('csv')}
            >
              <FileSpreadsheet size={18} />
              <span>CSV Bulk Upload</span>
              {previewData.length > 0 && (
                <span className="mode-tab-badge">{previewData.length}</span>
              )}
            </button>

            <button
              type="button"
              className={`mode-tab-btn ${uploadMode === 'manual' ? 'active' : ''}`}
              onClick={() => setUploadMode('manual')}
            >
              <PenTool size={18} />
              <span>Manual Entry Screen</span>
              <span className="mode-tab-badge">{manualRows.length}</span>
            </button>

            <button
              type="button"
              className={`mode-tab-btn ${uploadMode === 'fetch' ? 'active' : ''}`}
              onClick={() => setUploadMode('fetch')}
            >
              <Search size={18} />
              <span>Fetch Logs by Date</span>
              {fetchedWorklogs && (
                <span className="mode-tab-badge">{fetchedWorklogs.length}</span>
              )}
            </button>
          </div>

          {/* SUB-SCREEN A: CSV BULK UPLOAD */}
          {uploadMode === 'csv' && (
            <form onSubmit={handleCsvSubmit}>
              <div className="form-group">
                <label>Upload CSV File</label>
                <div 
                  className="file-drop-zone"
                  onClick={() => fileInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={handleDragOver}
                >
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileChange} 
                    accept=".csv" 
                    className="hidden" 
                  />
                  {file ? (
                    <>
                      <FileText className="icon" style={{ margin: '0 auto' }} />
                      <p><strong>{file.name}</strong> selected</p>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="icon" style={{ margin: '0 auto' }} />
                      <p>Click to browse or drag & drop your CSV file here</p>
                    </>
                  )}
                </div>
              </div>

              {/* Daily Total Time Summary Breakdown */}
              {previewData.length > 0 && (
                <>
                  <DailyTimeSummary
                    dailySummary={csvDailySummary}
                    selectedDate={selectedFilterDate}
                    onSelectDate={setSelectedFilterDate}
                  />

                  <div className="preview-section">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Eye size={20} /> 
                        Data Preview ({displayedCsvRows.length} {displayedCsvRows.length === 1 ? 'Row' : 'Rows'})
                        {selectedFilterDate && (
                          <span style={{ fontSize: '0.82rem', color: 'var(--accent-primary)', fontWeight: 'normal' }}>
                            (Filtered by: {selectedFilterDate})
                          </span>
                        )}
                      </h3>

                      {selectedFilterDate && (
                        <button
                          type="button"
                          className="filter-reset-btn"
                          onClick={() => setSelectedFilterDate(null)}
                        >
                          <X size={12} />
                          Show All Days
                        </button>
                      )}
                    </div>

                    <table className="preview-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Time Spent</th>
                          <th>Issue ID</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedCsvRows.map((row, idx) => (
                          <tr key={idx}>
                            <td>{row.date || '—'}</td>
                            <td>{row.description || '—'}</td>
                            <td>
                              <span style={{ fontWeight: 600, color: '#e0e7ff' }}>{row.time_spent || '—'}</span>
                            </td>
                            <td>
                              <span className="daily-issue-chip">{row.issue_id || '—'}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan="2">
                            <strong>Total Time ({selectedFilterDate ? selectedFilterDate : `All ${csvDailySummary.totalDays} Days`})</strong>
                          </td>
                          <td>
                            <strong style={{ color: '#818cf8', fontSize: '1rem' }}>
                              {selectedFilterDate 
                                ? (csvDailySummary.byDate.find(d => d.rawDate === selectedFilterDate)?.formattedTime || '—') 
                                : csvDailySummary.formattedGrandTotal}
                            </strong>
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginLeft: '6px' }}>
                              ({selectedFilterDate 
                                ? (csvDailySummary.byDate.find(d => d.rawDate === selectedFilterDate)?.decimalHours || '') 
                                : csvDailySummary.decimalGrandTotal})
                            </span>
                          </td>
                          <td>
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                              {displayedCsvRows.length} {displayedCsvRows.length === 1 ? 'row' : 'rows'}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </>
              )}

              <button type="submit" className="btn" disabled={isUploading || !file} style={{marginTop: '1.5rem'}}>
                {isUploading ? (
                  <>
                    <Loader2 className="spinner" size={20} />
                    Processing Upload...
                  </>
                ) : (
                  <>
                    <UploadCloud size={20} />
                    Upload Worklogs from CSV
                  </>
                )}
              </button>
            </form>
          )}

          {/* SUB-SCREEN B: MANUAL WORKLOG ENTRY (NO CSV NEEDED) */}
          {uploadMode === 'manual' && (
            <ManualLogger
              manualRows={manualRows}
              setManualRows={setManualRows}
              dailySummary={manualDailySummary}
              selectedDate={manualFilterDate}
              onSelectDate={setManualFilterDate}
              onSubmit={handleManualSubmit}
              isUploading={isUploading}
              onExportCSV={handleExportManualCSV}
            />
          )}

          {/* SUB-SCREEN C: FETCH WORKLOGS BY SPECIFIED DATES */}
          {uploadMode === 'fetch' && (
            <WorklogViewer
              jiraUrl={jiraUrl}
              currentUser={currentUser}
              onFetch={handleFetchWorklogs}
              isFetching={isFetchingLogs}
              fetchedWorklogs={fetchedWorklogs}
              dailySummary={fetchedDailySummary}
              selectedDate={fetchedFilterDate}
              onSelectDate={setFetchedFilterDate}
              onExportCSV={handleExportFetchedCSV}
            />
          )}
        </div>
      )}

      {/* Upload Results Section (For CSV and Manual upload modes) */}
      {uploadResult && uploadMode !== 'fetch' && (
        <div className="results-section glass-card">
          <h2 style={{marginTop: 0, marginBottom: '1.5rem'}}>Upload Summary</h2>
          
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
            <div className="result-card success" style={{ marginBottom: 0 }}>
              <div className="result-card-header">
                <span>Successful Logs</span>
                <CheckCircle size={20} color="var(--success)" />
              </div>
              <div className="result-card-body" style={{ fontSize: '1.5rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                {uploadResult.successCount}
              </div>
            </div>
            
            <div className="result-card error" style={{ marginBottom: 0 }}>
              <div className="result-card-header">
                <span>Errors</span>
                <AlertCircle size={20} color="var(--error)" />
              </div>
              <div className="result-card-body" style={{ fontSize: '1.5rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                {uploadResult.errorCount}
              </div>
            </div>

            {uploadResult.successCount > 0 && (
              <div className="result-card success" style={{ marginBottom: 0 }}>
                <div className="result-card-header">
                  <span>Total Time Uploaded</span>
                  <Clock size={20} color="var(--success)" />
                </div>
                <div className="result-card-body" style={{ fontSize: '1.5rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                  {formatSecondsToHuman(successfulLoggedSeconds)}
                </div>
              </div>
            )}
          </div>

          {uploadResult.errors?.length > 0 && (
            <div>
              <h3 style={{color: 'var(--error)'}}>Failed Rows</h3>
              {uploadResult.errors.map((err, i) => (
                <div key={i} className="result-card error">
                  <div className="result-card-header">
                    <span>Row {err.row}: {err.issue_id || 'Unknown Issue'}</span>
                    <X size={16} color="var(--error)" />
                  </div>
                  <div className="result-card-body">{err.error}</div>
                  {err.error?.toLowerCase().includes('does not exist or you do not have permission') && (
                    <div className="troubleshoot-hint">
                      <strong>Troubleshooting:</strong> Jira returned 404 because issue <code>{err.issue_id}</code> was not found or your user account lacks permission.
                      <div style={{ marginTop: '0.35rem' }}>
                        1. {jiraUrl ? (
                          <a 
                            href={`${jiraUrl.replace(/\/+$/, '')}/browse/${encodeURIComponent(err.issue_id)}`} 
                            target="_blank" 
                            rel="noreferrer"
                          >
                            Click to verify issue {err.issue_id} in your browser ↗
                          </a>
                        ) : (
                          <span>Verify that issue key <code>{err.issue_id}</code> exists.</span>
                        )}
                      </div>
                      <div style={{ marginTop: '0.2rem' }}>
                        2. Verify your Jira account has <strong>"Browse Projects"</strong> and <strong>"Work On Issues"</strong> permissions.
                      </div>
                      {!jiraEmail && jiraUrl.includes('atlassian.net') && (
                        <div style={{ marginTop: '0.25rem', color: '#fde68a' }}>
                          ⚠️ You are using Jira Cloud without entering Jira Email. Jira Cloud requires both Email and API Token.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {uploadResult.logs?.length > 0 && (
            <div style={{ marginTop: '2rem' }}>
              <h3 style={{color: 'var(--success)'}}>Successful Rows</h3>
              {uploadResult.logs.slice(0, 5).map((log, i) => (
                <div key={i} className="result-card success">
                  <div className="result-card-header">
                    <span>Row {log.row}: {log.issue_id}</span>
                    <Check size={16} color="var(--success)" />
                  </div>
                  <div className="result-card-body">Worklog ID: {log.worklogId}</div>
                </div>
              ))}
              {uploadResult.logs.length > 5 && (
                <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
                  ... and {uploadResult.logs.length - 5} more successful logs.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
