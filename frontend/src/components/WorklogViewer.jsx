import React, { useState, useMemo } from 'react';
import { 
  Calendar, 
  Search, 
  Download, 
  RefreshCw, 
  ExternalLink, 
  User, 
  Filter, 
  X,
  CalendarDays,
  Tag,
  Layers
} from 'lucide-react';
import { DailyTimeSummary } from './DailyTimeSummary.jsx';
import { TicketTimeSummary } from './TicketTimeSummary.jsx';
import { 
  calculateDailyTotals,
  calculateTicketTotals, 
  formatSecondsToHuman, 
  formatSecondsToDecimalHours, 
  parseTimeToSeconds 
} from '../utils/timeUtils.js';
import './WorklogViewer.css';

// Match author against current user across accountId, email, name, and displayName
function isMatchingCurrentUser(author, user) {
  if (!user) return true;
  if (!author) return false;

  // 1. Jira Cloud: Match by accountId
  if (user.accountId && author.accountId) {
    return user.accountId === author.accountId;
  }

  // 2. Match by emailAddress
  if (user.emailAddress && author.emailAddress) {
    return user.emailAddress.toLowerCase() === author.emailAddress.toLowerCase();
  }

  // 3. Match by displayName
  if (user.displayName && author.displayName) {
    if (user.displayName.trim().toLowerCase() === author.displayName.trim().toLowerCase()) {
      return true;
    }
  }

  // 4. Match email prefix against author username
  if (user.emailAddress && author.name) {
    const prefix = user.emailAddress.split('@')[0].toLowerCase();
    if (author.name.toLowerCase() === prefix) return true;
  }

  return false;
}

export function WorklogViewer({
  jiraUrl,
  currentUser,
  onFetch,
  isFetching,
  fetchedWorklogs,
  dailySummary,
  selectedDate,
  onSelectDate,
  onExportCSV
}) {
  const getToday = () => new Date().toISOString().split('T')[0];

  const getDaysAgo = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().split('T')[0];
  };

  const getFirstDayOfMonth = () => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().split('T')[0];
  };

  const [startDate, setStartDate] = useState(() => getFirstDayOfMonth());
  const [endDate, setEndDate] = useState(() => getToday());
  const [issueKey, setIssueKey] = useState('');
  const [onlyMyLogs, setOnlyMyLogs] = useState(true);
  const [activePreset, setActivePreset] = useState('this_month');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected Ticket filter state
  const [selectedTicket, setSelectedTicket] = useState(null);

  // Breakdown View Mode: 'ticket', 'day', or 'both'
  const [breakdownMode, setBreakdownMode] = useState('ticket');

  // Filter fetched worklogs strictly to current user when onlyMyLogs is active
  const scopedWorklogs = useMemo(() => {
    if (!fetchedWorklogs) return [];
    if (!onlyMyLogs || !currentUser) return fetchedWorklogs;
    return fetchedWorklogs.filter((wl) => isMatchingCurrentUser(wl.author, currentUser));
  }, [fetchedWorklogs, onlyMyLogs, currentUser]);

  // Compute Ticket Totals Summary from scoped worklogs
  const ticketSummary = useMemo(() => {
    return calculateTicketTotals(scopedWorklogs);
  }, [scopedWorklogs]);

  // Compute Daily Summary from scoped worklogs
  const scopedDailySummary = useMemo(() => {
    if (!scopedWorklogs || scopedWorklogs.length === 0) {
      return { byDate: [], grandTotalSeconds: 0, formattedGrandTotal: '0m', decimalGrandTotal: '0.0 hrs', totalDays: 0, totalEntries: 0 };
    }
    const mappedRows = scopedWorklogs.map((wl) => ({
      date: wl.date,
      description: wl.comment,
      time_spent: wl.timeSpent,
      issue_id: wl.issueId
    }));
    return calculateDailyTotals(mappedRows);
  }, [scopedWorklogs]);

  // Handle preset clicks
  const applyPreset = (presetKey) => {
    setActivePreset(presetKey);
    const today = getToday();

    switch (presetKey) {
      case 'today':
        setStartDate(today);
        setEndDate(today);
        break;
      case 'yesterday': {
        const yesterday = getDaysAgo(1);
        setStartDate(yesterday);
        setEndDate(yesterday);
        break;
      }
      case 'last_7_days':
        setStartDate(getDaysAgo(7));
        setEndDate(today);
        break;
      case 'this_month':
        setStartDate(getFirstDayOfMonth());
        setEndDate(today);
        break;
      case 'last_30_days':
        setStartDate(getDaysAgo(30));
        setEndDate(today);
        break;
      default:
        break;
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    // Reset filters on fresh fetch
    setSelectedTicket(null);
    if (onSelectDate) onSelectDate(null);
    onFetch({
      startDate,
      endDate,
      issueKey: issueKey.trim(),
      onlyMyLogs
    });
  };

  // Filter results by date, ticket, and search query
  const filteredWorklogs = useMemo(() => {
    return (scopedWorklogs || []).filter((wl) => {
      if (selectedDate && (wl.date || '').trim() !== selectedDate) {
        return false;
      }
      if (selectedTicket && (wl.issueId || '').trim().toUpperCase() !== selectedTicket.trim().toUpperCase()) {
        return false;
      }
      if (!searchQuery.trim()) return true;

      const query = searchQuery.toLowerCase();
      const issueMatch = (wl.issueId || '').toLowerCase().includes(query);
      const summaryMatch = (wl.issueSummary || '').toLowerCase().includes(query);
      const commentMatch = (wl.comment || '').toLowerCase().includes(query);
      const authorMatch = (wl.author?.displayName || '').toLowerCase().includes(query);

      return issueMatch || summaryMatch || commentMatch || authorMatch;
    });
  }, [scopedWorklogs, selectedDate, selectedTicket, searchQuery]);

  // Calculate total seconds for the filtered slice
  const filteredTotalSeconds = useMemo(() => {
    return filteredWorklogs.reduce((acc, wl) => {
      const secs = (typeof wl.timeSpentSeconds === 'number' && wl.timeSpentSeconds >= 0)
        ? wl.timeSpentSeconds
        : parseTimeToSeconds(wl.timeSpent);
      return acc + secs;
    }, 0);
  }, [filteredWorklogs]);

  const baseUrl = (jiraUrl || '').replace(/\/+$/, '');

  const handleClearAllFilters = () => {
    setSelectedTicket(null);
    if (onSelectDate) onSelectDate(null);
    setSearchQuery('');
  };

  return (
    <div className="viewer-container">
      {/* Date Range Filter Form */}
      <form onSubmit={handleSubmit} className="viewer-filter-card">
        <div className="viewer-filter-grid">
          {/* Start Date */}
          <div className="filter-group">
            <label htmlFor="startDate">
              <Calendar size={14} />
              Start Date
            </label>
            <input
              type="date"
              id="startDate"
              className="filter-control"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActivePreset('custom');
              }}
              required
            />
          </div>

          {/* End Date */}
          <div className="filter-group">
            <label htmlFor="endDate">
              <Calendar size={14} />
              End Date
            </label>
            <input
              type="date"
              id="endDate"
              className="filter-control"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActivePreset('custom');
              }}
              required
            />
          </div>

          {/* Issue Key Filter (Optional) */}
          <div className="filter-group">
            <label htmlFor="issueKey">
              <Filter size={14} />
              Issue Key <span style={{ fontWeight: 'normal' }}>(Optional)</span>
            </label>
            <input
              type="text"
              id="issueKey"
              className="filter-control"
              placeholder="e.g. HIFDHPRO-1031"
              value={issueKey}
              onChange={(e) => setIssueKey(e.target.value.toUpperCase())}
            />
          </div>
        </div>

        {/* Quick Presets Row */}
        <div className="presets-row">
          <span className="presets-label">Quick Presets:</span>
          
          <button
            type="button"
            className={`preset-chip ${activePreset === 'today' ? 'active' : ''}`}
            onClick={() => applyPreset('today')}
          >
            Today
          </button>

          <button
            type="button"
            className={`preset-chip ${activePreset === 'yesterday' ? 'active' : ''}`}
            onClick={() => applyPreset('yesterday')}
          >
            Yesterday
          </button>

          <button
            type="button"
            className={`preset-chip ${activePreset === 'last_7_days' ? 'active' : ''}`}
            onClick={() => applyPreset('last_7_days')}
          >
            Last 7 Days
          </button>

          <button
            type="button"
            className={`preset-chip ${activePreset === 'this_month' ? 'active' : ''}`}
            onClick={() => applyPreset('this_month')}
          >
            This Month
          </button>

          <button
            type="button"
            className={`preset-chip ${activePreset === 'last_30_days' ? 'active' : ''}`}
            onClick={() => applyPreset('last_30_days')}
          >
            Last 30 Days
          </button>
        </div>

        {/* Bottom Options & Action Button */}
        <div className="filter-bottom-row">
          <label className="only-my-logs-toggle">
            <input
              type="checkbox"
              checked={onlyMyLogs}
              onChange={(e) => setOnlyMyLogs(e.target.checked)}
            />
            <span>Only fetch my worklogs (worklogAuthor = currentUser)</span>
          </label>

          <button
            type="submit"
            className="btn-sm btn-primary-sm"
            disabled={isFetching || !startDate || !endDate}
            style={{ padding: '0.65rem 1.25rem', fontSize: '0.9rem' }}
          >
            {isFetching ? (
              <>
                <RefreshCw size={15} className="spinner" />
                <span>Fetching Worklogs...</span>
              </>
            ) : (
              <>
                <Search size={15} />
                <span>Fetch Worklogs from Jira</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* When logs are fetched, show Breakdown Switcher and Summaries */}
      {fetchedWorklogs && fetchedWorklogs.length > 0 && (
        <>
          {/* Breakdown Mode Bar: Switch between By Ticket, By Day, or Both */}
          <div className="breakdown-mode-bar">
            <div className="breakdown-tabs">
              <button
                type="button"
                className={`breakdown-tab-btn ${breakdownMode === 'ticket' ? 'active' : ''}`}
                onClick={() => setBreakdownMode('ticket')}
              >
                <Tag size={15} />
                <span>By Ticket</span>
                <span className="tab-count-badge">{ticketSummary.totalTickets}</span>
              </button>

              <button
                type="button"
                className={`breakdown-tab-btn ${breakdownMode === 'day' ? 'active' : ''}`}
                onClick={() => setBreakdownMode('day')}
              >
                <Calendar size={15} />
                <span>By Day</span>
                <span className="tab-count-badge">{dailySummary.totalDays}</span>
              </button>

              <button
                type="button"
                className={`breakdown-tab-btn ${breakdownMode === 'both' ? 'active' : ''}`}
                onClick={() => setBreakdownMode('both')}
              >
                <Layers size={15} />
                <span>View Both</span>
              </button>
            </div>

            {/* Active Filters Indicators */}
            {(selectedTicket || selectedDate || searchQuery) && (
              <div className="active-filters-chips">
                <span className="active-filters-label">Active Filters:</span>

                {selectedTicket && (
                  <span className="active-filter-chip">
                    <Tag size={12} />
                    <span>Ticket: {selectedTicket}</span>
                    <button 
                      type="button" 
                      onClick={() => setSelectedTicket(null)}
                      title="Clear ticket filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}

                {selectedDate && (
                  <span className="active-filter-chip">
                    <Calendar size={12} />
                    <span>Date: {selectedDate}</span>
                    <button 
                      type="button" 
                      onClick={() => onSelectDate(null)}
                      title="Clear date filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}

                {searchQuery && (
                  <span className="active-filter-chip">
                    <Search size={12} />
                    <span>"{searchQuery}"</span>
                    <button 
                      type="button" 
                      onClick={() => setSearchQuery('')}
                      title="Clear search query"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}

                <button
                  type="button"
                  className="clear-all-filters-btn"
                  onClick={handleClearAllFilters}
                >
                  Clear All
                </button>
              </div>
            )}
          </div>

          {/* Ticket Time Summary (rendered in 'ticket' or 'both' mode) */}
          {(breakdownMode === 'ticket' || breakdownMode === 'both') && (
            <TicketTimeSummary
              ticketSummary={ticketSummary}
              selectedTicket={selectedTicket}
              onSelectTicket={setSelectedTicket}
              jiraUrl={jiraUrl}
              onlyMyLogs={onlyMyLogs}
            />
          )}

          {/* Daily Time Summary (rendered in 'day' or 'both' mode) */}
          {(breakdownMode === 'day' || breakdownMode === 'both') && (
            <DailyTimeSummary
              dailySummary={scopedDailySummary}
              selectedDate={selectedDate}
              onSelectDate={onSelectDate}
              selectedTicket={selectedTicket}
              onSelectTicket={setSelectedTicket}
            />
          )}

          {/* Results Table & Toolbar */}
          <div className="preview-section" style={{ marginTop: '0' }}>
            <div className="viewer-results-header">
              <h3 className="viewer-results-title">
                <CalendarDays size={20} color="var(--accent-primary)" />
                <span>
                  Worklog Entries ({filteredWorklogs.length} of {scopedWorklogs.length})
                </span>
                {selectedTicket && (
                  <span style={{ fontSize: '0.82rem', color: '#a5b4fc', fontWeight: 'normal' }}>
                    (Ticket: {selectedTicket})
                  </span>
                )}
                {selectedDate && (
                  <span style={{ fontSize: '0.82rem', color: '#818cf8', fontWeight: 'normal' }}>
                    (Date: {selectedDate})
                  </span>
                )}
              </h3>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="viewer-search-input"
                  placeholder="Search comment, ticket, author..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />

                {(selectedDate || selectedTicket) && (
                  <button
                    type="button"
                    className="filter-reset-btn"
                    onClick={handleClearAllFilters}
                  >
                    <X size={12} />
                    Reset Filters
                  </button>
                )}

                <button
                  type="button"
                  className="btn-sm"
                  onClick={onExportCSV}
                  title="Export these fetched worklogs to a CSV file"
                >
                  <Download size={13} />
                  <span>Export to CSV</span>
                </button>
              </div>
            </div>

            {/* Worklogs Table */}
            <table className="preview-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Issue Key & Summary</th>
                  <th>Time Spent</th>
                  <th>Author</th>
                  <th>Description / Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredWorklogs.map((wl, idx) => {
                  const isTicketSelected = selectedTicket === wl.issueId;

                  return (
                    <tr key={wl.id || idx}>
                      <td>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                          {wl.date || '—'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className={`interactive-issue-chip ${isTicketSelected ? 'active' : ''}`}
                            onClick={() => setSelectedTicket(isTicketSelected ? null : wl.issueId)}
                            title={`Click to ${isTicketSelected ? 'clear filter' : `filter to ${wl.issueId}`}`}
                          >
                            <Tag size={11} />
                            <span>{wl.issueId}</span>
                          </button>

                          {baseUrl && wl.issueId && wl.issueId !== 'UNASSIGNED' && (
                            <a
                              href={`${baseUrl}/browse/${encodeURIComponent(wl.issueId)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="issue-link"
                              title="Open issue in Jira"
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>

                        {wl.issueSummary && wl.issueSummary !== wl.issueId && (
                          <span className="issue-summary-text" title={wl.issueSummary}>
                            {wl.issueSummary}
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="daily-time-badge" style={{ fontSize: '0.82rem' }}>
                          {wl.timeSpent || '0m'}
                        </span>
                      </td>
                      <td>
                        <span className="author-badge">
                          <User size={13} color="#94a3b8" />
                          {wl.author?.displayName || wl.author?.emailAddress || 'User'}
                        </span>
                      </td>
                      <td>
                        <span style={{ color: '#cbd5e1', fontSize: '0.86rem' }}>
                          {wl.comment || <em style={{ color: '#64748b' }}>No comment</em>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan="2">
                    <strong>
                      Total ({selectedTicket && selectedDate 
                        ? `${selectedTicket} on ${selectedDate}` 
                        : selectedTicket 
                        ? `Ticket ${selectedTicket}` 
                        : selectedDate 
                        ? selectedDate 
                        : `All ${ticketSummary.totalTickets} Tickets`})
                    </strong>
                  </td>
                  <td>
                    <strong style={{ color: '#818cf8', fontSize: '0.98rem' }}>
                      {formatSecondsToHuman(filteredTotalSeconds)}
                    </strong>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginLeft: '6px' }}>
                      ({formatSecondsToDecimalHours(filteredTotalSeconds)})
                    </span>
                  </td>
                  <td colSpan="2">
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>
                      {filteredWorklogs.length} worklog{filteredWorklogs.length === 1 ? '' : 's'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {/* Empty State when fetch completed with 0 results */}
      {fetchedWorklogs && fetchedWorklogs.length === 0 && (
        <div className="empty-results-box">
          <Calendar size={36} color="var(--accent-primary)" style={{ margin: '0 auto' }} />
          <h4>No Worklogs Found</h4>
          <p>
            No worklogs were recorded between <strong>{startDate}</strong> and <strong>{endDate}</strong>
            {issueKey ? ` for issue ${issueKey}` : ''}.
          </p>
        </div>
      )}
    </div>
  );
}
