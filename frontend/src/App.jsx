import React, { useState, useRef, useMemo, useEffect } from 'react';
import axios from 'axios';
import { 
  UploadCloud, 
  Loader2, 
  CheckCircle, 
  AlertCircle, 
  Check, 
  X, 
  Eye, 
  Clock, 
  FileSpreadsheet, 
  PenTool, 
  Search, 
  LogOut, 
  Download, 
  Trash2, 
  ExternalLink, 
  ArrowUpRight,
  Plus,
  Sun,
  Moon,
  Monitor,
  RotateCcw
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
  formatSecondsToHuman,
  toLocalDateString,
  isValidWorklogDate
} from './utils/timeUtils.js';
import './index.css';

const STORAGE_KEY = 'jira_saved_credentials';

// Keep these in sync with the pre-paint script in index.html
const THEME_STORAGE_KEY = 'jira_app_theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_ORDER = ['light', 'dark', 'system'];
const THEME_BROWSER_COLORS = { light: '#FFFFFF', dark: '#191c24' };

function getStoredThemePreference() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (THEME_ORDER.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return 'system';
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BROWSER_COLORS[theme]);
}
const getTodayString = () => toLocalDateString();

// Returns a short reason when a row can't be submitted, or null when it's ready
function getRowProblem(row) {
  if (!row.issue_id || !row.issue_id.trim()) return 'No Key';
  if (parseTimeToSeconds(row.time_spent) <= 0) return 'Bad Time';
  if (!isValidWorklogDate(row.date)) return 'Bad Date';
  return null;
}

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

  // Theme preference: 'light' (Elegent), 'dark' (Corona) or 'system' (follow the OS)
  const [themePreference, setThemePreference] = useState(getStoredThemePreference);
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => window.matchMedia?.(DARK_QUERY).matches ?? false
  );
  const theme = themePreference === 'system'
    ? (systemPrefersDark ? 'dark' : 'light')
    : themePreference;

  // Track OS light/dark changes live so 'system' mode follows them without a reload
  useEffect(() => {
    const mq = window.matchMedia?.(DARK_QUERY);
    if (!mq) return;
    const handleChange = (e) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Apply theme to the document (index.html already set it before first paint) & sync storage
  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themePreference);
    } catch {
      // ignore
    }
  }, [theme, themePreference]);

  // Crossfade colours only for user-initiated switches, never on initial load
  const themeSwitchTimer = useRef(null);
  const startThemeCrossfade = () => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    clearTimeout(themeSwitchTimer.current);
    themeSwitchTimer.current = setTimeout(() => root.classList.remove('theme-switching'), 350);
  };
  const changeThemePreference = (next) => {
    startThemeCrossfade();
    setThemePreference(next);
  };

  // CSV State
  const [file, setFile] = useState(null);
  const [previewData, setPreviewData] = useState([]);
  const [selectedFilterDate, setSelectedFilterDate] = useState(null);
  const [showOnlyInvalidCsv, setShowOnlyInvalidCsv] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCsvSubmitted, setIsCsvSubmitted] = useState(false);

  // Storage key for manual rows draft persistence
  const MANUAL_DRAFT_KEY = 'jira_logger_manual_rows_draft';

  // Manual Worklog State (auto-loads draft from localStorage if available)
  const [manualRows, setManualRows] = useState(() => {
    try {
      const savedDraft = localStorage.getItem(MANUAL_DRAFT_KEY);
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Failed to load manual rows draft', e);
    }
    return [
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
    ];
  });
  const [manualFilterDate, setManualFilterDate] = useState(null);
  const [isManualSubmitted, setIsManualSubmitted] = useState(false);

  // Auto-save manual rows draft to prevent accidental data loss
  useEffect(() => {
    try {
      localStorage.setItem(MANUAL_DRAFT_KEY, JSON.stringify(manualRows));
    } catch (e) {
      console.warn('Failed to save manual rows draft', e);
    }
  }, [manualRows]);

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

  // Displayed CSV rows with date and error filtering
  const displayedCsvRows = useMemo(() => {
    let rows = previewData;
    if (selectedFilterDate) {
      rows = rows.filter((r) => (r.date?.trim() || 'Unspecified Date') === selectedFilterDate);
    }
    if (showOnlyInvalidCsv) {
      rows = rows.filter((r) => getRowProblem(r) !== null);
    }
    return rows;
  }, [previewData, selectedFilterDate, showOnlyInvalidCsv]);

  // Total time successfully logged when upload completes
  const successfulLoggedSeconds = useMemo(() => {
    if (!uploadResult?.logs) return 0;
    const sourceRows = uploadMode === 'csv' ? previewData : manualRows;
    return uploadResult.logs.reduce((sum, log) => {
      const row = sourceRows[log.row - 1];
      return sum + (row ? parseTimeToSeconds(row.time_spent) : 0);
    }, 0);
  }, [uploadResult, uploadMode, previewData, manualRows]);

  // CSV Pre-flight Validation Stats
  const csvPreflightStats = useMemo(() => {
    if (!previewData || previewData.length === 0) {
      return { total: 0, validCount: 0, invalidCount: 0, allValid: true };
    }
    let validCount = 0;
    let invalidCount = 0;
    previewData.forEach((row) => {
      if (getRowProblem(row) === null) {
        validCount++;
      } else {
        invalidCount++;
      }
    });
    return {
      total: previewData.length,
      validCount,
      invalidCount,
      allValid: invalidCount === 0
    };
  }, [previewData]);

  // Alt+T cycles Elegent → Corona → System (works on the connection screen too)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT') {
        e.preventDefault();
        changeThemePreference(THEME_ORDER[(THEME_ORDER.indexOf(themePreference) + 1) % THEME_ORDER.length]);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [themePreference]);

  // Global Keyboard Shortcuts (Alt+1, Alt+2, Alt+3)
  useEffect(() => {
    if (!isAuthenticated) return;

    const handleKeyDown = (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setUploadMode('manual');
        } else if (e.key === '2') {
          e.preventDefault();
          setUploadMode('csv');
        } else if (e.key === '3') {
          e.preventDefault();
          setUploadMode('fetch');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAuthenticated]);

  // Authenticate and verify credentials on the connection screen
  const handleConnect = async () => {
    setAuthError(null);
    let trimmedUrl = jiraUrl.trim();
    const trimmedToken = jiraToken.trim();
    const trimmedEmail = jiraEmail.trim();

    if (!trimmedUrl) {
      const msg = 'Please enter your Jira Base URL.';
      setAuthError(msg);
      toast.error('Jira URL Required', msg, { category: 'Validation Error' });
      return;
    }

    // Usability improvement: Auto-prepend https:// if omitted by user
    if (!trimmedUrl.startsWith('http://') && !trimmedUrl.startsWith('https://')) {
      trimmedUrl = 'https://' + trimmedUrl;
      setJiraUrl(trimmedUrl);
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
      const response = await axios.post('/api/verify-credentials', {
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
        setIsCsvSubmitted(false);
        setUploadResult(null);
        if (!results.data || results.data.length === 0) {
          setPreviewData([]);
          setSelectedFilterDate(null);
          setShowOnlyInvalidCsv(false);
          setError('The selected CSV file contains no data rows.');
          toast.warning('Empty CSV File', 'The selected CSV file does not contain any data rows.', {
            category: 'CSV Validation',
            detail: 'Please check that your CSV is not empty and contains data rows below the header.'
          });
          return;
        }

        // Usability enhancement: Support natural column header aliases from various tools (Harvest, Toggl, Tempo, etc.)
        const normalizedData = results.data.map((row) => ({
          date: (row.date || row.Date || row.work_date || row['work date'] || row['Work Date'] || '').trim(),
          description: (row.description || row.Description || row.comment || row.Comment || row.summary || row.Summary || '').trim(),
          time_spent: (row.time_spent || row['time spent'] || row['Time Spent'] || row.timeSpent || row.duration || row.Duration || row.hours || row.Hours || '').trim(),
          issue_id: (row.issue_id || row['issue key'] || row['Issue Key'] || row['issue_key'] || row['Issue ID'] || row['issue id'] || row.issueId || row.key || row.Key || '').trim().toUpperCase()
        }));

        setPreviewData(normalizedData);
        setSelectedFilterDate(null);
        setShowOnlyInvalidCsv(false);

        // Check for required column headers: issue_id and time_spent
        const fields = results.meta?.fields || Object.keys(results.data[0] || {});
        const hasIssueId = normalizedData.some((r) => Boolean(r.issue_id));
        const hasTimeSpent = normalizedData.some((r) => Boolean(r.time_spent));

        if (!hasIssueId || !hasTimeSpent) {
          const missing = [];
          if (!hasIssueId) missing.push('"issue_id" (or "Issue Key")');
          if (!hasTimeSpent) missing.push('"time_spent" (or "Time Spent")');
          
          toast.warning(
            'Missing Required Column Data',
            `Upload may fail: Required column(s) ${missing.join(' and ')} were not detected.`,
            {
              category: 'CSV Format Warning',
              detail: `Found headers: [${fields.join(', ')}]. Expected columns: date, description, time_spent, issue_id`,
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
    setIsDragging(false);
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

  const handleDragEnter = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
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
      if (uploadMode === 'csv') {
        setIsCsvSubmitted(true);
      }
      if (uploadMode === 'manual' && data.errorCount === 0) {
        setIsManualSubmitted(true);
        try {
          localStorage.removeItem(MANUAL_DRAFT_KEY);
        } catch {
          // ignore
        }
      }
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

  // After a partial failure the successful rows are already in Jira; resubmitting the
  // whole batch would log them twice, so make the user confirm that explicitly
  const confirmResubmitAfterPartial = () => {
    if (!uploadResult || uploadResult.successCount === 0 || uploadResult.errorCount === 0) return true;
    return window.confirm(
      `${uploadResult.successCount} row(s) from the last upload were already logged to Jira. ` +
      'Submitting again will log them a second time.\n\n' +
      'Tip: use "Keep Only Failed Rows" in the Upload Summary instead.\n\nSubmit anyway?'
    );
  };

  // Drop the rows that succeeded so only the failed ones remain to fix and resubmit
  const handleKeepFailedRows = () => {
    if (!uploadResult?.errors?.length) return;
    const sourceRows = uploadMode === 'csv' ? previewData : manualRows;
    const failedRows = uploadResult.errors
      .map((err) => sourceRows[err.row - 1])
      .filter(Boolean);

    if (uploadMode === 'csv') {
      setPreviewData(failedRows);
      setSelectedFilterDate(null);
      setShowOnlyInvalidCsv(false);
    } else {
      setManualRows(failedRows.map((row, i) => ({ ...row, id: `${Date.now()}-${i}` })));
      setManualFilterDate(null);
      setIsManualSubmitted(false);
    }
    setUploadResult(null);
    setError(null);
    toast.info('Failed Rows Kept', `${failedRows.length} failed row(s) are ready to fix and resubmit. Successful rows were removed.`, {
      category: 'Retry'
    });
  };

  // Submit CSV file upload
  const handleCsvSubmit = async (e) => {
    e.preventDefault();

    if (isCsvSubmitted) {
      toast.info('Already Submitted', 'This CSV has already been logged to Jira. Choose a new file to submit another batch.', {
        category: 'Duplicate Prevention'
      });
      return;
    }
    if (!confirmResubmitAfterPartial()) return;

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

    try {
      // Send the parsed preview rows (not the raw file) so what's uploaded is exactly what
      // was validated, and so "keep only failed rows" can resubmit a subset
      const response = await axios.post('/api/manual-worklogs', {
        worklogs: previewData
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
    if (isManualSubmitted) {
      toast.info('Already Submitted', 'These worklogs have already been logged to Jira. Add a new row or edit entries to submit another batch.', {
        category: 'Duplicate Prevention'
      });
      return;
    }
    if (!confirmResubmitAfterPartial()) return;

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

      if (!isValidWorklogDate(row.date)) {
        const msg = `Row ${i + 1} has an invalid date: "${row.date}".`;
        setError(msg);
        toast.error('Invalid Date', msg, {
          category: 'Row Validation',
          detail: 'Use a real calendar date in YYYY-MM-DD format.'
        });
        return;
      }
    }

    setIsUploading(true);

    try {
      const response = await axios.post('/api/manual-worklogs', {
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
      const response = await axios.post('/api/fetch-worklogs', {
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

      if (data.warnings?.length) {
        toast.warning('Results May Be Incomplete', data.warnings[0], {
          category: 'Jira Fetch Warning',
          detail: data.warnings.length > 1 ? data.warnings.join(' • ') : undefined,
          duration: 9000
        });
      }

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

  // Download a formatted sample CSV template
  const handleDownloadTemplate = () => {
    const today = getTodayString();
    const sampleCsv = `date,description,time_spent,issue_id
${today},"Investigated backend API latency and optimized database queries",1h 30m,PROJ-101
${today},"Implemented UI redesign and refined component density",2h 15m,PROJ-102
${today},"Code review and team engineering sync",45m,PROJ-103`;

    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'jira_worklog_template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Template Downloaded', 'Sample CSV template saved to your downloads folder.', {
      category: 'CSV Template'
    });
  };

  // Helper to format file size in human-readable units
  const formatFileSize = (bytes) => {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="app-wrapper">
      {/* Linear Sticky Top Navigation Bar */}
      <header className="top-nav-bar">
        <div className="top-nav-left">
          <div className="app-brand">
            <div className="brand-icon-box">
              <Clock size={15} strokeWidth={2.4} />
            </div>
            <span className="brand-name">Jira Logger</span>
          </div>

          <div className="brand-divider" />

          {isAuthenticated ? (
            <nav className="nav-switcher" aria-label="Views">
              <button
                type="button"
                className={`nav-switcher-btn ${uploadMode === 'manual' ? 'active' : ''}`}
                onClick={() => setUploadMode('manual')}
                title="Manual Entry (Alt+1)"
              >
                <PenTool size={14} />
                <span>Manual Log</span>
                <span className="nav-badge">{manualRows.length}</span>
                <kbd className="nav-kbd">⌥1</kbd>
              </button>

              <button
                type="button"
                className={`nav-switcher-btn ${uploadMode === 'csv' ? 'active' : ''}`}
                onClick={() => setUploadMode('csv')}
                title="Bulk CSV Import (Alt+2)"
              >
                <FileSpreadsheet size={14} />
                <span>Bulk Import</span>
                {previewData.length > 0 && (
                  <span className="nav-badge">{previewData.length}</span>
                )}
                <kbd className="nav-kbd">⌥2</kbd>
              </button>

              <button
                type="button"
                className={`nav-switcher-btn ${uploadMode === 'fetch' ? 'active' : ''}`}
                onClick={() => setUploadMode('fetch')}
                title="View & Audit Logs (Alt+3)"
              >
                <Search size={14} />
                <span>View Logs</span>
                {fetchedWorklogs && (
                  <span className="nav-badge">{fetchedWorklogs.length}</span>
                )}
                <kbd className="nav-kbd">⌥3</kbd>
              </button>
            </nav>
          ) : (
            <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)' }}>
              Developer Productivity Tool
            </span>
          )}
        </div>

        <div className="top-nav-right">
          {/* Theme Switcher: Elegent Light / Corona Dark / follow the OS (Alt+T cycles) */}
          <div className="theme-switcher" role="radiogroup" aria-label="Theme">
            <button
              type="button"
              role="radio"
              aria-checked={themePreference === 'light'}
              className={`theme-switch-btn ${themePreference === 'light' ? 'active' : ''}`}
              onClick={() => changeThemePreference('light')}
              title="Elegent light theme (Alt+T to cycle)"
              aria-label="Elegent light theme"
            >
              <Sun size={13} />
              <span className="theme-switch-label">Elegent</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={themePreference === 'dark'}
              className={`theme-switch-btn ${themePreference === 'dark' ? 'active' : ''}`}
              onClick={() => changeThemePreference('dark')}
              title="Corona dark theme (Alt+T to cycle)"
              aria-label="Corona dark theme"
            >
              <Moon size={13} />
              <span className="theme-switch-label">Corona</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={themePreference === 'system'}
              className={`theme-switch-btn ${themePreference === 'system' ? 'active' : ''}`}
              onClick={() => changeThemePreference('system')}
              title={`Match your system setting (currently ${systemPrefersDark ? 'dark' : 'light'}) (Alt+T to cycle)`}
              aria-label="Match system theme"
            >
              <Monitor size={13} />
              <span className="theme-switch-label">System</span>
            </button>
          </div>

          {isAuthenticated ? (
            <>
              <a
                href={jiraUrl}
                target="_blank"
                rel="noreferrer"
                className="account-pill"
                title={`Connected to ${jiraUrl} (Click to open Jira in a new tab)`}
                style={{ textDecoration: 'none' }}
              >
                <div className="account-status-dot" />
                <span className="account-name">
                  {currentUser?.displayName || jiraEmail || 'Jira User'}
                </span>
                <span className="account-host">
                  {jiraUrl.replace(/^https?:\/\//, '').replace(/\/+$/, '')}
                </span>
                <ExternalLink size={11} style={{ opacity: 0.6, marginLeft: '2px' }} />
              </a>

              <button
                type="button"
                className="btn-icon-subtle"
                onClick={handleDisconnect}
                title="Switch Account / Disconnect"
                aria-label="Disconnect"
              >
                <LogOut size={15} />
              </button>
            </>
          ) : (
            <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
              Authentication Required
            </span>
          )}
        </div>
      </header>

      {/* Main Page Area */}
      <main className="app-content">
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
          <>
            {error && (
              <div className="status-banner error">
                <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{error}</span>
              </div>
            )}

            {/* SCREEN 1: MANUAL WORKLOG ENTRY */}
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
                isSubmitted={isManualSubmitted}
                onResetSubmitted={() => setIsManualSubmitted(false)}
              />
            )}

            {/* SCREEN 2: CSV BULK IMPORT */}
            {uploadMode === 'csv' && (
              <div className="bulk-upload-section">
                {/* Header Context Bar */}
                <div className="page-header-bar">
                  <div>
                    <h2 className="page-header-title">
                      <FileSpreadsheet size={18} />
                      Bulk CSV Import
                    </h2>
                    <p className="page-header-desc">
                      Upload and validate multiple Jira worklogs from a CSV file with automatic daily totals.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleDownloadTemplate}
                    title="Download a formatted sample CSV file"
                  >
                    <Download size={13} />
                    <span>Download CSV Template</span>
                  </button>
                </div>

                {/* Upload Zone / Selected File Strip */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".csv"
                  style={{ display: 'none' }}
                />

                {!file ? (
                  <div
                    className={`upload-dropzone ${isDragging ? 'dragging' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        fileInputRef.current?.click();
                      }
                    }}
                  >
                    <div className="dropzone-icon-box">
                      <UploadCloud size={18} />
                    </div>
                    <div>
                      <p className="dropzone-title">
                        {isDragging ? 'Release to drop CSV file' : 'Drop your CSV file here, or click to browse'}
                      </p>
                      <p className="dropzone-subtitle">Accepts standard comma-separated .csv files</p>
                    </div>
                    <div className="dropzone-format-pill">
                      <span>Expected columns:</span>
                      <code>date, description, time_spent, issue_id</code>
                    </div>
                  </div>
                ) : (
                  <div 
                    className={`selected-file-strip ${isDragging ? 'dragging' : ''}`}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragEnter={handleDragEnter}
                    onDragLeave={handleDragLeave}
                  >
                    <div className="selected-file-left">
                      <FileSpreadsheet size={18} className="selected-file-icon" />
                      <div className="selected-file-meta">
                        <span className="selected-file-name">{file.name}</span>
                        <span className="selected-file-stats">
                          {formatFileSize(file.size)} • {previewData.length} {previewData.length === 1 ? 'row' : 'rows'} parsed
                        </span>
                      </div>
                    </div>

                    <div className="selected-file-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Change File
                      </button>
                      <button
                        type="button"
                        className="btn-ghost danger"
                        onClick={() => {
                          setFile(null);
                          setPreviewData([]);
                          setSelectedFilterDate(null);
                          setError(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        title="Remove selected file"
                      >
                        <Trash2 size={14} />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Daily Total Summary & Preview Table */}
                {previewData.length > 0 && (
                  <div className="preview-container">
                    <DailyTimeSummary
                      dailySummary={csvDailySummary}
                      selectedDate={selectedFilterDate}
                      onSelectDate={setSelectedFilterDate}
                    />

                    <div className="preview-bar">
                      <div className="preview-bar-left">
                        <h3 className="preview-bar-title">
                          <Eye size={15} />
                          Data Preview
                          <span className="nav-badge">{displayedCsvRows.length}</span>
                        </h3>

                        {csvPreflightStats.allValid ? (
                          <span className="preflight-badge all-valid">
                            <Check size={11} /> All {previewData.length} records ready
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`preflight-badge has-warnings ${showOnlyInvalidCsv ? 'active-filter' : ''}`}
                            onClick={() => setShowOnlyInvalidCsv(!showOnlyInvalidCsv)}
                            style={{ 
                              cursor: 'pointer', 
                              border: showOnlyInvalidCsv ? '1px solid var(--warning-text)' : '1px solid var(--warning-border)',
                              background: showOnlyInvalidCsv ? 'rgb(var(--warning-rgb) / 0.25)' : undefined
                            }}
                            title={showOnlyInvalidCsv ? 'Click to show all rows' : 'Click to filter and show only invalid rows'}
                          >
                            <AlertCircle size={11} />
                            <span>{csvPreflightStats.invalidCount} invalid row(s)</span>
                            <span style={{ textDecoration: 'underline', marginLeft: '3px', fontSize: '11px', fontWeight: 600 }}>
                              {showOnlyInvalidCsv ? 'Show all' : 'Filter'}
                            </span>
                          </button>
                        )}

                        {showOnlyInvalidCsv && (
                          <div className="filter-active-pill" style={{ borderColor: 'var(--warning-border)', color: 'var(--warning-text)' }}>
                            <span>Filtered: Invalid Only ({csvPreflightStats.invalidCount})</span>
                            <button
                              type="button"
                              onClick={() => setShowOnlyInvalidCsv(false)}
                              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex' }}
                              title="Clear invalid filter"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}

                        {selectedFilterDate && (
                          <div className="filter-active-pill">
                            <span>Filtered: {selectedFilterDate}</span>
                            <button
                              type="button"
                              onClick={() => setSelectedFilterDate(null)}
                              style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex' }}
                              title="Clear date filter"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        )}
                      </div>

                      {selectedFilterDate && (
                        <button
                          type="button"
                          className="btn-ghost"
                          onClick={() => setSelectedFilterDate(null)}
                        >
                          <X size={12} />
                          Show All Days
                        </button>
                      )}
                    </div>

                    <div className="table-wrapper">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th style={{ width: '115px' }}>Date</th>
                            <th style={{ width: '150px' }}>Issue Key</th>
                            <th style={{ width: '110px' }}>Time Spent</th>
                            <th style={{ width: '100px' }}>Pre-flight</th>
                            <th>Description</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedCsvRows.map((row, idx) => {
                            const hasKey = Boolean(row.issue_id && row.issue_id.trim());
                            const hasTime = parseTimeToSeconds(row.time_spent) > 0;
                            const problem = getRowProblem(row);
                            const isValid = problem === null;

                            return (
                              <tr key={idx} style={{ backgroundColor: !isValid ? 'rgb(var(--error-rgb) / 0.06)' : undefined }}>
                                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-base)', color: problem === 'Bad Date' ? 'var(--error-text)' : 'var(--text-secondary)' }}>
                                  {row.date || '—'}
                                </td>
                                <td>
                                  {hasKey ? (
                                    jiraUrl ? (
                                      <a
                                        href={`${jiraUrl.replace(/\/+$/, '')}/browse/${encodeURIComponent(row.issue_id.trim())}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="issue-key-tag"
                                        title={`Open ${row.issue_id} in Jira`}
                                      >
                                        {row.issue_id.trim()}
                                        <ArrowUpRight size={11} style={{ opacity: 0.7 }} />
                                      </a>
                                    ) : (
                                      <span className="issue-key-tag">{row.issue_id.trim()}</span>
                                    )
                                  ) : (
                                    <span style={{ color: 'var(--error-text)', fontSize: 'var(--font-size-sm)' }}>Missing Key</span>
                                  )}
                                </td>
                                <td>
                                  <span className={`time-tag ${!hasTime ? 'invalid' : ''}`} style={!hasTime ? { borderColor: 'var(--error-border)', color: 'var(--error-text)' } : {}}>
                                    {row.time_spent || '0m'}
                                  </span>
                                </td>
                                <td>
                                  {isValid ? (
                                    <span className="row-status-pill valid">
                                      <Check size={12} />
                                      Ready
                                    </span>
                                  ) : (
                                    <span className="row-status-pill invalid">
                                      <AlertCircle size={12} />
                                      {problem}
                                    </span>
                                  )}
                                </td>
                                <td style={{ color: row.description ? 'var(--text-primary)' : 'var(--text-dim)' }}>
                                  {row.description || '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td colSpan="2" style={{ color: 'var(--text-secondary)' }}>
                              Total Time ({selectedFilterDate || `All ${csvDailySummary.totalDays} Days`})
                            </td>
                            <td colSpan="2">
                              <strong style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)' }}>
                                {selectedFilterDate 
                                  ? (csvDailySummary.byDate.find(d => d.rawDate === selectedFilterDate)?.formattedTime || '—') 
                                  : csvDailySummary.formattedGrandTotal}
                              </strong>
                            </td>
                            <td style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
                              {displayedCsvRows.length} {displayedCsvRows.length === 1 ? 'row' : 'rows'}
                              {selectedFilterDate 
                                ? ` (${csvDailySummary.byDate.find(d => d.rawDate === selectedFilterDate)?.decimalHours || ''})` 
                                : ` (${csvDailySummary.decimalGrandTotal})`}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Bulk Upload Action Bar */}
                    <div className="bulk-upload-footer">
                      <div className="bulk-summary-info">
                        <div className="bulk-summary-stat">
                          <span>Total records:</span>
                          <strong>{previewData.length}</strong>
                        </div>
                        <div className="bulk-summary-stat">
                          <span>Total duration:</span>
                          <strong>{csvDailySummary.formattedGrandTotal}</strong>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn-primary"
                        onClick={handleCsvSubmit}
                        disabled={isUploading || isCsvSubmitted || !file || previewData.length === 0}
                      >
                        {isUploading ? (
                          <>
                            <Loader2 className="spinner" size={14} />
                            <span>Uploading to Jira...</span>
                          </>
                        ) : isCsvSubmitted ? (
                          <>
                            <Check size={14} />
                            <span>Imported to Jira</span>
                          </>
                        ) : (
                          <>
                            <UploadCloud size={14} />
                            <span>Import {previewData.length} Worklogs to Jira</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* SCREEN 3: FETCH WORKLOGS BY SPECIFIED DATES */}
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

            {/* Upload Results & Diagnostics Panel (For CSV and Manual upload modes) */}
            {uploadResult && uploadMode !== 'fetch' && (
              <div className="results-panel">
                <div className="results-header">
                  <h3 className="results-header-title">
                    <CheckCircle size={16} style={{ color: uploadResult.errorCount === 0 ? 'var(--success)' : 'var(--warning)' }} />
                    Upload Summary
                  </h3>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setUploadResult(null)}
                  >
                    Dismiss
                  </button>
                </div>

                <div className="metrics-grid">
                  <div className={`metric-card ${uploadResult.successCount > 0 ? 'success' : ''}`}>
                    <div className="metric-card-label">
                      <span>Successful Logs</span>
                      <CheckCircle size={14} style={{ color: 'var(--success-text)' }} />
                    </div>
                    <div className="metric-card-value">{uploadResult.successCount}</div>
                  </div>

                  <div className={`metric-card ${uploadResult.errorCount > 0 ? 'error' : ''}`}>
                    <div className="metric-card-label">
                      <span>Failed Rows</span>
                      <AlertCircle size={14} style={{ color: uploadResult.errorCount > 0 ? 'var(--error-text)' : 'var(--text-muted)' }} />
                    </div>
                    <div className="metric-card-value">{uploadResult.errorCount}</div>
                  </div>

                  {uploadResult.successCount > 0 && (
                    <div className="metric-card">
                      <div className="metric-card-label">
                        <span>Total Time Logged</span>
                        <Clock size={14} style={{ color: 'var(--accent)' }} />
                      </div>
                      <div className="metric-card-value">{formatSecondsToHuman(successfulLoggedSeconds)}</div>
                    </div>
                  )}
                </div>

                {/* Workflow Follow-up Action Bar */}
                <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.85rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      setUploadMode('fetch');
                      setUploadResult(null);
                    }}
                    title="Navigate to View Logs to audit your recent worklogs"
                  >
                    <Search size={14} />
                    <span>View in Worklog History</span>
                  </button>

                  {uploadResult.errorCount > 0 && uploadResult.successCount > 0 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleKeepFailedRows}
                      title="Remove the rows that were logged successfully so you can fix and resubmit only the failures"
                    >
                      <RotateCcw size={14} />
                      <span>Keep Only Failed Rows ({uploadResult.errorCount})</span>
                    </button>
                  )}

                  {uploadMode === 'manual' ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setManualRows([
                          {
                            id: Date.now().toString(),
                            date: getTodayString(),
                            description: '',
                            time_spent: '',
                            issue_id: ''
                          }
                        ]);
                        setIsManualSubmitted(false);
                        setUploadResult(null);
                      }}
                    >
                      <Plus size={14} />
                      <span>Log Another Batch</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setFile(null);
                        setPreviewData([]);
                        setSelectedFilterDate(null);
                        setShowOnlyInvalidCsv(false);
                        setUploadResult(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                    >
                      <UploadCloud size={14} />
                      <span>Upload Another CSV</span>
                    </button>
                  )}
                </div>

                {/* Diagnostics for Rejected / Failed Rows */}
                {uploadResult.errors?.length > 0 && (
                  <div className="diagnostic-section">
                    <h4 className="diagnostic-section-title">
                      <AlertCircle size={14} />
                      Diagnostic Details ({uploadResult.errors.length} failed)
                    </h4>

                    {uploadResult.errors.map((err, i) => (
                      <div key={i} className="diagnostic-item">
                        <div className="diagnostic-item-top">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span className="diagnostic-item-badge">Row {err.row}</span>
                            {err.issue_id && (
                              <span className="issue-key-tag">{err.issue_id}</span>
                            )}
                          </div>

                          {jiraUrl && err.issue_id && (
                            <a
                              href={`${jiraUrl.replace(/\/+$/, '')}/browse/${encodeURIComponent(err.issue_id)}`}
                              target="_blank"
                              rel="noreferrer"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: 'var(--font-size-sm)', color: 'var(--accent)', fontWeight: 500 }}
                            >
                              Verify Issue in Jira <ExternalLink size={12} />
                            </a>
                          )}
                        </div>

                        <div className="diagnostic-item-msg">
                          {err.error}
                        </div>

                        {err.error?.toLowerCase().includes('does not exist or you do not have permission') && (
                          <div className="diagnostic-item-help">
                            <strong>Possible Causes & Solutions:</strong>
                            <ol style={{ margin: '0.35rem 0 0 1.25rem', padding: 0 }}>
                              <li>Issue key <code>{err.issue_id}</code> may be mistyped or deleted in Jira.</li>
                              <li>Your user account may lack <strong>"Browse Projects"</strong> or <strong>"Work on Issues"</strong> permissions.</li>
                              {!jiraEmail && jiraUrl.includes('atlassian.net') && (
                                <li style={{ color: 'var(--warning-text)', fontWeight: 600 }}>
                                  You are connected to Jira Cloud without entering Jira Email. Cloud Basic Auth requires your email address.
                                </li>
                              )}
                            </ol>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Successful rows list */}
                {uploadResult.logs?.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.5rem' }}>
                    <span style={{ fontSize: 'var(--font-size-base)', fontWeight: 600, color: 'var(--success-text)' }}>
                      Successfully Logged Records ({uploadResult.logs.length})
                    </span>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                      {uploadResult.logs.slice(0, 10).map((log, i) => (
                        <span key={i} className="issue-key-tag" style={{ background: 'var(--success-subtle)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>
                          <Check size={11} />
                          {log.issue_id} (Row {log.row})
                        </span>
                      ))}
                      {uploadResult.logs.length > 10 && (
                        <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-muted)', alignSelf: 'center' }}>
                          +{uploadResult.logs.length - 10} more
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
