import React, { useState, useMemo } from 'react';
import { 
  Calendar, 
  Search, 
  Download, 
  RefreshCw, 
  ExternalLink, 
  User, 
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
      {/* Linear-style Filter Strip Form */}
      <form onSubmit={handleSubmit} className="viewer-filter-strip">
        <div className="viewer-filter-inputs">
          {/* Start Date */}
          <div className="filter-input-col">
            <label htmlFor="startDate">
              <Calendar size={12} />
              Start Date
            </label>
            <input
              type="date"
              id="startDate"
              className="filter-control-compact"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setActivePreset('custom');
              }}
              required
            />
          </div>

          {/* End Date */}
          <div className="filter-input-col">
            <label htmlFor="endDate">
              <Calendar size={12} />
              End Date
            </label>
            <input
              type="date"
              id="endDate"
              className="filter-control-compact"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setActivePreset('custom');
              }}
              required
            />
          </div>

          {/* Issue Key Filter (Optional) */}
          <div className="filter-input-col">
            <label htmlFor="issueKey">
              <Tag size={12} />
              Issue Key (Opt)
            </label>
            <input
              type="text"
              id="issueKey"
              className="filter-control-compact mono"
              placeholder="e.g. HIFDHPRO-1031"
              value={issueKey}
              onChange={(e) => setIssueKey(e.target.value.toUpperCase())}
            />
          </div>

          <div className="filter-input-col" style={{ display: 'none' }} />

          {/* Submit Action */}
          <button
            type="submit"
            className="btn-primary"
            disabled={isFetching || !startDate || !endDate}
          >
            {isFetching ? (
              <>
                <RefreshCw size={13} className="spinner" />
                <span>Fetching...</span>
              </>
            ) : (
              <>
                <Search size={13} />
                <span>Fetch Logs</span>
              </>
            )}
          </button>
        </div>

        {/* Secondary Row: Quick Presets & Only My Logs Toggle */}
        <div className="filter-secondary-row">
          <div className="presets-group">
            <span className="presets-label">Presets:</span>
            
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

          <label className="my-logs-toggle">
            <input
              type="checkbox"
              checked={onlyMyLogs}
              onChange={(e) => setOnlyMyLogs(e.target.checked)}
            />
            <span>
              Only my worklogs ({currentUser?.displayName || currentUser?.name || currentUser?.emailAddress || 'Current User'})
            </span>
          </label>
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
          <div className="table-wrapper">
            <div className="viewer-table-toolbar">
              <h3 className="viewer-table-title">
                <CalendarDays size={15} color="var(--accent)" />
                <span>
                  Worklog Entries ({filteredWorklogs.length} of {scopedWorklogs.length})
                </span>
                {selectedTicket && (
                  <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--accent-text)', fontWeight: 'normal' }}>
                    · Ticket: {selectedTicket}
                  </span>
                )}
                {selectedDate && (
                  <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--accent-text)', fontWeight: 'normal' }}>
                    · Date: {selectedDate}
                  </span>
                )}
              </h3>

              <div className="viewer-table-actions">
                <input
                  type="text"
                  className="viewer-search-input"
                  placeholder="Filter comment, ticket, user..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />

                {(selectedDate || selectedTicket || searchQuery) && (
                  <button
                    type="button"
                    className="filter-reset-btn"
                    onClick={handleClearAllFilters}
                  >
                    <X size={12} />
                    Reset
                  </button>
                )}

                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: '34px', padding: '0 0.85rem', fontSize: 'var(--font-size-base)' }}
                  onClick={onExportCSV}
                  title="Export these fetched worklogs to a CSV file"
                >
                  <Download size={14} />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Worklogs Table */}
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '120px' }}>Date</th>
                  <th style={{ width: '260px' }}>Issue Key & Summary</th>
                  <th style={{ width: '110px' }}>Time Spent</th>
                  <th style={{ width: '160px' }}>Author</th>
                  <th>Description / Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredWorklogs.map((wl, idx) => {
                  const isTicketSelected = selectedTicket === wl.issueId;

                  return (
                    <tr key={wl.id || idx}>
                      <td>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', fontSize: 'var(--font-size-base)' }}>
                          {wl.date || '—'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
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
                              className="ticket-jira-link"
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
                        <span className="time-tag">
                          {wl.timeSpent || '0m'}
                        </span>
                      </td>
                      <td>
                        <div className="author-cell">
                          <User size={13} color="var(--text-muted)" />
                          <span>{wl.author?.displayName || wl.author?.emailAddress || 'User'}</span>
                        </div>
                      </td>
                      <td>
                        <span style={{ color: 'var(--text-primary)', fontSize: 'var(--font-size-base)' }}>
                          {wl.comment || <em style={{ color: 'var(--text-muted)' }}>No description</em>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan="2">
                    <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                      Total ({selectedTicket && selectedDate 
                        ? `${selectedTicket} on ${selectedDate}` 
                        : selectedTicket 
                        ? `Ticket ${selectedTicket}` 
                        : selectedDate 
                        ? selectedDate 
                        : `All ${ticketSummary.totalTickets} Tickets`})
                    </span>
                  </td>
                  <td>
                    <span className="time-tag" style={{ color: 'var(--accent-text)', borderColor: 'var(--accent-border)' }}>
                      {formatSecondsToHuman(filteredTotalSeconds)}
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)', marginLeft: '6px' }}>
                      ({formatSecondsToDecimalHours(filteredTotalSeconds)})
                    </span>
                  </td>
                  <td colSpan="2" style={{ textAlign: 'right' }}>
                    <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--font-size-sm)' }}>
                      {filteredWorklogs.length} worklog {filteredWorklogs.length === 1 ? 'entry' : 'entries'}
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
          <Calendar size={36} color="var(--accent)" style={{ margin: '0 auto' }} />
          <h4>No Worklogs Found</h4>
          <p>
            No worklogs were recorded between <strong>{startDate}</strong> and <strong>{endDate}</strong>
            {issueKey ? ` for issue ${issueKey}` : ''}.
          </p>
        </div>
      )}

      {/* Initial Guidance State before any fetch is initiated */}
      {!fetchedWorklogs && !isFetching && (
        <div className="empty-results-box" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <div style={{ 
            width: '48px', 
            height: '48px', 
            borderRadius: '50%', 
            background: 'var(--bg-elevated)', 
            border: '1px solid var(--border-subtle)', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            margin: '0 auto 1rem auto',
            color: 'var(--accent)'
          }}>
            <CalendarDays size={24} />
          </div>
          <h4 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 0.5rem 0' }}>
            Ready to Inspect Worklogs
          </h4>
          <p style={{ maxWidth: '420px', margin: '0 auto 1.25rem auto', color: 'var(--text-muted)', fontSize: 'var(--font-size-base)', lineHeight: 1.5 }}>
            Pick a date preset or custom range above and click <strong>Fetch Logs</strong> to browse, audit, and analyze your Jira worklogs by day or ticket.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={handleSubmit}
            style={{ margin: '0 auto' }}
          >
            <Search size={14} />
            <span>Fetch Logs for {activePreset === 'this_month' ? 'This Month' : 'Selected Range'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
