import React, { useState } from 'react';
import { 
  Server, 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Loader2, 
  ExternalLink, 
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import './ConnectionScreen.css';

export function ConnectionScreen({
  jiraUrl,
  setJiraUrl,
  jiraEmail,
  setJiraEmail,
  jiraToken,
  setJiraToken,
  rememberDetails,
  setRememberDetails,
  onConnect,
  isTesting,
  error
}) {
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    onConnect();
  };

  return (
    <div className="connection-container">
      <div className="connection-card">
        <div className="connection-header">
          <div className="connection-icon-badge">
            <ShieldCheck size={28} />
          </div>
          <h2>Connect to Jira</h2>
          <p>
            Authenticate your Atlassian Jira credentials to start bulk logging or entering manual worklogs.
          </p>
        </div>

        {error && (
          <div className="alert error" style={{ marginBottom: '1.5rem' }}>
            <AlertCircle size={20} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Jira Base URL */}
          <div className="form-group">
            <label htmlFor="jiraUrl">Jira Base URL</label>
            <div className="input-with-icon">
              <span className="input-prefix-icon">
                <Server size={18} />
              </span>
              <input 
                type="url" 
                id="jiraUrl" 
                className="form-control has-prefix" 
                placeholder="https://your-domain.atlassian.net"
                value={jiraUrl}
                onChange={(e) => setJiraUrl(e.target.value)}
                required
                autoComplete="url"
              />
            </div>
            <div className="field-hint">
              <span>Your Atlassian Jira Cloud or Server/Data Center instance URL</span>
            </div>
          </div>

          {/* Jira Email */}
          <div className="form-group">
            <label htmlFor="jiraEmail">
              Jira Email <span style={{ color: 'var(--text-secondary)', fontWeight: 'normal' }}>(Required for Jira Cloud)</span>
            </label>
            <div className="input-with-icon">
              <span className="input-prefix-icon">
                <Mail size={18} />
              </span>
              <input 
                type="email" 
                id="jiraEmail" 
                className="form-control has-prefix" 
                placeholder="your-email@company.com"
                value={jiraEmail}
                onChange={(e) => setJiraEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            <div className="field-hint">
              <span>The email address associated with your Atlassian account</span>
            </div>
          </div>

          {/* Jira API Token */}
          <div className="form-group">
            <label htmlFor="jiraToken">Jira API Token / Personal Access Token</label>
            <div className="input-with-icon">
              <span className="input-prefix-icon">
                <Lock size={18} />
              </span>
              <input 
                type={showPassword ? 'text' : 'password'} 
                id="jiraToken" 
                className="form-control has-prefix" 
                placeholder="Paste your Jira API token here..."
                value={jiraToken}
                onChange={(e) => setJiraToken(e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="input-suffix-btn"
                onClick={() => setShowPassword(!showPassword)}
                title={showPassword ? 'Hide token' : 'Show token'}
                aria-label={showPassword ? 'Hide token' : 'Show token'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <div className="field-hint">
              <span>For Jira Cloud, generate an API token in your Atlassian account</span>
              <a 
                href="https://id.atlassian.com/manage-profile/security/api-tokens" 
                target="_blank" 
                rel="noreferrer"
              >
                Create API Token <ExternalLink size={12} />
              </a>
            </div>
          </div>

          {/* Remember on PC Checkbox */}
          <div className="remember-checkbox-group">
            <input 
              type="checkbox" 
              id="rememberDetails"
              checked={rememberDetails}
              onChange={(e) => setRememberDetails(e.target.checked)}
            />
            <label htmlFor="rememberDetails">
              Remember these credentials securely in this PC's browser
            </label>
          </div>

          {/* Test & Connect Button */}
          <button 
            type="submit" 
            className="btn" 
            disabled={isTesting || !jiraUrl.trim() || !jiraToken.trim()}
          >
            {isTesting ? (
              <>
                <Loader2 className="spinner" size={20} />
                <span>Authenticating with Jira...</span>
              </>
            ) : (
              <>
                <ShieldCheck size={20} />
                <span>Test Connection & Continue ➔</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
