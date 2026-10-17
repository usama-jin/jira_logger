import React, { useState } from 'react';
import { 
  Clock, 
  Tag, 
  BarChart2, 
  X, 
  Layers, 
  ChevronDown, 
  ChevronUp, 
  ExternalLink, 
  User, 
  Calendar,
  Filter
} from 'lucide-react';
import './TicketTimeSummary.css';

export function TicketTimeSummary({ 
  ticketSummary, 
  selectedTicket, 
  onSelectTicket, 
  jiraUrl,
  onlyMyLogs = true
}) {
  const [expandedTickets, setExpandedTickets] = useState({});

  if (!ticketSummary || !ticketSummary.byTicket || ticketSummary.byTicket.length === 0) {
    return null;
  }

  const {
    byTicket,
    formattedGrandTotal,
    decimalGrandTotal,
    totalTickets,
    totalEntries,
    topTicket
  } = ticketSummary;

  const baseUrl = (jiraUrl || '').replace(/\/+$/, '');

  const toggleExpand = (issueKey, e) => {
    e.stopPropagation();
    setExpandedTickets((prev) => ({
      ...prev,
      [issueKey]: !prev[issueKey]
    }));
  };

  const handleCardClick = (issueKey) => {
    // If ticket is clicked, toggle both selection and expand state
    const willSelect = selectedTicket !== issueKey;
    onSelectTicket(willSelect ? issueKey : null);
    
    // Auto-expand when selecting
    if (willSelect) {
      setExpandedTickets((prev) => ({
        ...prev,
        [issueKey]: true
      }));
    }
  };

  return (
    <div className="ticket-summary-section">
      <div className="ticket-summary-header">
        <div>
          <h3>
            <Tag size={20} color="var(--accent-primary)" />
            Total Time by Ticket
          </h3>
          <span className="subtitle">
            {onlyMyLogs 
              ? 'Calculated breakdown of your hours logged per Jira issue for the selected period' 
              : 'Calculated breakdown of hours logged per Jira issue for the selected period'}
          </span>
        </div>

        {selectedTicket && (
          <button
            type="button"
            className="filter-reset-btn"
            onClick={() => onSelectTicket(null)}
            title="Show all tickets"
          >
            <X size={13} />
            <span>Filtered: {selectedTicket} (Clear Filter)</span>
          </button>
        )}
      </div>

      {/* KPI Stats Row */}
      <div className="kpi-grid">
        <div className="kpi-card highlight">
          <span className="kpi-label">
            <Clock size={13} />
            Total Tracked Time
          </span>
          <span className="kpi-value">{formattedGrandTotal}</span>
          <span className="kpi-subtext">{decimalGrandTotal}</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            <Tag size={13} />
            Active Tickets
          </span>
          <span className="kpi-value">{totalTickets}</span>
          <span className="kpi-subtext">{totalTickets === 1 ? '1 issue' : `${totalTickets} unique issues`}</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            <BarChart2 size={13} />
            Top Ticket
          </span>
          <span className="kpi-value" style={{ fontSize: '1.15rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={topTicket?.issueKey}>
            {topTicket ? topTicket.issueKey : '—'}
          </span>
          <span className="kpi-subtext">
            {topTicket ? `${topTicket.formattedTime} (${topTicket.decimalHours})` : 'No data'}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            <Layers size={13} />
            Total Worklogs
          </span>
          <span className="kpi-value">{totalEntries}</span>
          <span className="kpi-subtext">{totalEntries === 1 ? '1 log record' : `${totalEntries} log records`}</span>
        </div>
      </div>

      {/* Tickets Cards Grid */}
      <div className="ticket-cards-grid">
        {byTicket.map((ticket) => {
          const isSelected = selectedTicket === ticket.issueKey;
          const isExpanded = Boolean(expandedTickets[ticket.issueKey] || isSelected);

          return (
            <div
              key={ticket.issueKey}
              className={`ticket-card ${isSelected ? 'active' : ''} ${isExpanded ? 'expanded' : ''}`}
              onClick={() => handleCardClick(ticket.issueKey)}
            >
              <div className="ticket-card-top">
                <div className="ticket-key-wrapper">
                  <span className="ticket-key-badge">
                    {ticket.issueKey}
                  </span>

                  {baseUrl && ticket.issueKey !== 'UNASSIGNED' && (
                    <a
                      href={`${baseUrl}/browse/${encodeURIComponent(ticket.issueKey)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="ticket-jira-link"
                      title="Open ticket in Jira (opens new tab)"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>

                <div className="ticket-time-badge">
                  {ticket.formattedTime}
                </div>
              </div>

              {/* Issue Summary / Title */}
              {ticket.issueSummary && (
                <div className="ticket-summary-title" title={ticket.issueSummary}>
                  {ticket.issueSummary}
                </div>
              )}

              {/* Progress bar showing portion of total time */}
              <div className="ticket-progress-container">
                <div className="ticket-progress-bar">
                  <div
                    className="ticket-progress-fill"
                    style={{ width: `${Math.max(5, ticket.percentage)}%` }}
                  />
                </div>
                <span className="ticket-progress-label">
                  {ticket.decimalHours} ({ticket.percentage}%)
                </span>
              </div>

              {/* Metadata chips */}
              <div className="ticket-meta-row">
                <div className="ticket-meta-chips">
                  <span className="ticket-meta-chip">
                    <Layers size={11} />
                    {ticket.entriesCount} {ticket.entriesCount === 1 ? 'log' : 'logs'}
                  </span>

                  {ticket.dates.length > 0 && (
                    <span className="ticket-meta-chip" title={ticket.dates.join(', ')}>
                      <Calendar size={11} />
                      {ticket.dates.length === 1 ? ticket.dates[0] : `${ticket.dates.length} days`}
                    </span>
                  )}

                  {ticket.authors.length > 0 && (
                    <span className="ticket-meta-chip" title={ticket.authors.join(', ')}>
                      <User size={11} />
                      {onlyMyLogs ? 'My Logs' : (ticket.authors.length === 1 ? ticket.authors[0] : `${ticket.authors.length} authors`)}
                    </span>
                  )}
                </div>

                {/* Expand / Collapse Button */}
                <button
                  type="button"
                  className="ticket-expand-btn"
                  onClick={(e) => toggleExpand(ticket.issueKey, e)}
                  title={isExpanded ? 'Collapse logs' : 'Expand all logs for this ticket'}
                >
                  <span>{isExpanded ? 'Hide Logs' : 'View Logs'}</span>
                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>

              {/* Expanded Worklogs Accordion Panel: Shows only current user's logs when onlyMyLogs is active */}
              {isExpanded && (
                <div className="ticket-logs-panel" onClick={(e) => e.stopPropagation()}>
                  <div className="ticket-logs-header">
                    <span className="ticket-logs-title">
                      {onlyMyLogs ? 'My Logs for' : 'All Logs for'} {ticket.issueKey} ({ticket.logs.length})
                    </span>
                    <button
                      type="button"
                      className={`ticket-filter-btn ${isSelected ? 'active' : ''}`}
                      onClick={() => onSelectTicket(isSelected ? null : ticket.issueKey)}
                    >
                      <Filter size={11} />
                      <span>{isSelected ? 'Clear Filter' : 'Filter Main Table'}</span>
                    </button>
                  </div>

                  <div className="ticket-logs-list">
                    {ticket.logs.map((log, idx) => (
                      <div key={log.id || idx} className="ticket-log-item">
                        <div className="ticket-log-top">
                          <div className="ticket-log-date">
                            <Calendar size={12} color="#818cf8" />
                            <span>{log.date || 'Unspecified'}</span>
                          </div>

                          <div className="ticket-log-time">
                            {log.timeSpent}
                            <span className="ticket-log-time-sec">({log.decimalHours})</span>
                          </div>
                        </div>

                        {/* Author info */}
                        <div className="ticket-log-author">
                          <User size={11} color="#94a3b8" />
                          <span>{log.author?.displayName || log.author?.emailAddress || 'User'}</span>
                        </div>

                        {/* Comment */}
                        <div className="ticket-log-comment">
                          {log.comment ? (
                            <span>{log.comment}</span>
                          ) : (
                            <em style={{ color: '#64748b' }}>No description provided</em>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
