import React, { useState, useRef } from 'react';
import axios from 'axios';
import { UploadCloud, Loader2, CheckCircle, AlertCircle, FileText, Check, X, Eye } from 'lucide-react';
import Papa from 'papaparse';
import './index.css';

function App() {
  const [jiraUrl, setJiraUrl] = useState('');
  const [jiraEmail, setJiraEmail] = useState('');
  const [jiraToken, setJiraToken] = useState('');
  const [file, setFile] = useState(null);
  
  const [isUploading, setIsUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);
  const [error, setError] = useState(null);
  const [previewData, setPreviewData] = useState([]);
  
  const fileInputRef = useRef(null);

  const parseAndPreviewCSV = (selectedFile) => {
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        setPreviewData(results.data); // Preview all rows
      },
      error: (err) => {
        console.error(err);
        setError('Failed to parse CSV file for preview.');
      }
    });
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (selected.type === 'text/csv' || selected.name.endsWith('.csv')) {
        setFile(selected);
        setError(null);
        parseAndPreviewCSV(selected);
      } else {
        setFile(null);
        setPreviewData([]);
        setError('Please select a valid CSV file.');
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const dropped = e.dataTransfer.files[0];
      if (dropped.type === 'text/csv' || dropped.name.endsWith('.csv')) {
        setFile(dropped);
        setError(null);
        parseAndPreviewCSV(dropped);
      } else {
        setFile(null);
        setPreviewData([]);
        setError('Please drop a valid CSV file.');
      }
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const validateForm = () => {
    if (!jiraUrl) return 'Jira URL is required';
    if (!jiraToken) return 'Jira Auth Token is required';
    if (!file) return 'A CSV file is required';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setUploadResult(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsUploading(true);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post('http://localhost:3001/api/upload-worklogs', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'x-jira-url': jiraUrl,
          'x-jira-email': jiraEmail, // optional, for Basic Auth
          'x-jira-token': jiraToken
        }
      });

      setUploadResult(response.data);
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.error || 'An error occurred during upload. Check network connection or API server.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="app-container">
      <div className="header">
        <h1>Jira Worklog Uploader</h1>
        <p>Bulk upload your time spent using a simple CSV</p>
      </div>

      <div className="glass-card">
        {error && (
          <div className="alert error">
            <AlertCircle size={20} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="jiraUrl">Jira Base URL</label>
            <input 
              type="url" 
              id="jiraUrl" 
              className="form-control" 
              placeholder="https://your-domain.atlassian.net"
              value={jiraUrl}
              onChange={(e) => setJiraUrl(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="jiraEmail">Jira Email (Optional for PAT)</label>
            <input 
              type="email" 
              id="jiraEmail" 
              className="form-control" 
              placeholder="your-email@company.com"
              value={jiraEmail}
              onChange={(e) => setJiraEmail(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="jiraToken">Jira API Token / Personal Access Token</label>
            <input 
              type="password" 
              id="jiraToken" 
              className="form-control" 
              placeholder="Paste your token here..."
              value={jiraToken}
              onChange={(e) => setJiraToken(e.target.value)}
              required
            />
          </div>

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

          {previewData.length > 0 && (
            <div className="preview-section">
              <h3><Eye size={20} /> Data Preview ({previewData.length} Rows)</h3>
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
                  {previewData.map((row, idx) => (
                    <tr key={idx}>
                      <td>{row.date}</td>
                      <td>{row.description}</td>
                      <td>{row.time_spent}</td>
                      <td>{row.issue_id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                Upload Worklogs
              </>
            )}
          </button>
        </form>
      </div>

      {uploadResult && (
        <div className="results-section glass-card">
          <h2 style={{marginTop: 0, marginBottom: '1.5rem'}}>Upload Summary</h2>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '2rem' }}>
            <div className="result-card success" style={{ marginBottom: 0 }}>
              <div className="result-card-header">
                <span>Successful</span>
                <CheckCircle size={20} color="var(--success)" />
              </div>
              <div className="result-card-body" style={{ fontSize: '1.5rem', color: 'var(--text-primary)' }}>
                {uploadResult.successCount}
              </div>
            </div>
            
            <div className="result-card error" style={{ marginBottom: 0 }}>
              <div className="result-card-header">
                <span>Errors</span>
                <AlertCircle size={20} color="var(--error)" />
              </div>
              <div className="result-card-body" style={{ fontSize: '1.5rem', color: 'var(--text-primary)' }}>
                {uploadResult.errorCount}
              </div>
            </div>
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
