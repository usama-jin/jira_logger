import React, { useState } from 'react';
import { 
  Server, 
  Mail, 
  KeyRound, 
  Eye, 
  EyeOff, 
  Loader2, 
  ExternalLink, 
  Layers,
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
  const [showToken, setShowToken] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    onConnect();
  };

  return (
    <div className="connection-wrapper">
      <div className="connection-panel">
        <div className="connection-panel-header">
          <div className="connection-logo-row">
            <div className="connection-logo-badge">
              <Layers size={18} />
            </div>
            <div>
              <h2 className="connection-panel-title">Connect Atlassian Jira</h2>
            </div>
          </div>
          <p className="connection-panel-desc">
            Authenticate your Jira workspace to enable worklog sync, manual logging, and history browsing.
          </p>
        </div>

        <div className="connection-panel-body">
          {error && (
            <div className="status-banner error" style={{ marginBottom: '1rem' }}>
              <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            {/* Jira Base URL */}
            <div className="form-group">
              <label className="form-label" htmlFor="jiraUrl">
                Jira Instance URL
              </label>
              <div className="input-group-wrapper">
                <span className="input-icon-prefix">
                  <Server size={14} />
                </span>
                <input 
                  type="url" 
                  id="jiraUrl" 
                  className="form-control with-prefix mono" 
                  placeholder="https://your-domain.atlassian.net"
                  value={jiraUrl}
                  onChange={(e) => setJiraUrl(e.target.value)}
                  required
                  autoComplete="url"
                  autoFocus
                />
              </div>
              <div className="form-field-hint">
                <span>Cloud or on-premise Jira host URL</span>
              </div>
            </div>

            {/* Jira Email */}
            <div className="form-group">
              <label className="form-label" htmlFor="jiraEmail">
                Account Email <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(Required for Cloud)</span>
              </label>
              <div className="input-group-wrapper">
                <span className="input-icon-prefix">
                  <Mail size={14} />
                </span>
                <input 
                  type="email" 
                  id="jiraEmail" 
                  className="form-control with-prefix" 
                  placeholder="name@company.com"
                  value={jiraEmail}
                  onChange={(e) => setJiraEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
              <div className="form-field-hint">
                <span>The email address associated with your Atlassian account</span>
              </div>
            </div>

            {/* Jira API Token */}
            <div className="form-group">
              <label className="form-label" htmlFor="jiraToken">
                API Token / Personal Access Token
              </label>
              <div className="input-group-wrapper">
                <span className="input-icon-prefix">
                  <KeyRound size={14} />
                </span>
                <input 
                  type={showToken ? 'text' : 'password'} 
                  id="jiraToken" 
                  className="form-control with-prefix with-suffix mono" 
                  placeholder="Paste your API token"
                  value={jiraToken}
                  onChange={(e) => setJiraToken(e.target.value)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="input-suffix-toggle"
                  onClick={() => setShowToken(!showToken)}
                  title={showToken ? 'Hide token' : 'Show token'}
                  aria-label={showToken ? 'Hide token' : 'Show token'}
                >
                  {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <div className="form-field-hint">
                <span>Atlassian API token</span>
                <a 
                  href="https://id.atlassian.com/manage-profile/security/api-tokens" 
                  target="_blank" 
                  rel="noreferrer"
                >
                  Create API Token <ExternalLink size={10} />
                </a>
              </div>
            </div>

            {/* Remember Checkbox */}
            <div className="remember-row">
              <input 
                type="checkbox" 
                id="rememberDetails"
                checked={rememberDetails}
                onChange={(e) => setRememberDetails(e.target.checked)}
              />
              <label htmlFor="rememberDetails">
                Save credentials locally in this browser
              </label>
            </div>

            <button 
              type="submit" 
              className="btn-primary" 
              style={{ width: '100%' }}
              disabled={isTesting || !jiraUrl.trim() || !jiraToken.trim()}
            >
              {isTesting ? (
                <>
                  <Loader2 size={15} className="spinner" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <span>Connect & Continue</span>
              )}
            </button>
          </form>
        </div>

        <div className="connection-panel-footer">
          Your credentials remain securely on this machine and communicate directly with your Jira host.
        </div>
      </div>
    </div>
  );
}
