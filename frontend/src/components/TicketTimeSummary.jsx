import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Clock, 
  Tag, 
  BarChart2, 
  X, 
  Layers, 
  ExternalLink, 
  User, 
  Calendar,
  Eye,
  Check,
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
  // Modal state: holds the issueKey of the ticket currently viewed in the popup modal
  const [modalTicketKey, setModalTicketKey] = useState(null);

  // Lock body scroll and register Escape key to close modal
  useEffect(() => {
    if (!modalTicketKey) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setModalTicketKey(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [modalTicketKey]);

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
  const activeModalTicket = modalTicketKey 
    ? byTicket.find((t) => t.issueKey === modalTicketKey) 
    : null;

  const handleCardClick = (issueKey) => {
    setModalTicketKey(issueKey);
    onSelectTicket(issueKey);
  };

  const handleOpenModal = (issueKey, e) => {
    e.stopPropagation();
    setModalTicketKey(issueKey);
  };

  return (
    <div className="ticket-summary-section">
      <div className="ticket-summary-header">
        <div>
          <h3>
            <Tag size={20} color="var(--accent)" />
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
          <span className="kpi-value" style={{ fontSize: '1.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={topTicket?.issueKey}>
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

          return (
            <div
              key={ticket.issueKey}
              className={`ticket-card ${isSelected ? 'active' : ''}`}
              onClick={() => handleCardClick(ticket.issueKey)}
              title={`Click to ${isSelected ? 'clear filter' : 'filter table by ' + ticket.issueKey}`}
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

              {/* Metadata chips & View Logs popup button */}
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

                {/* View Logs Button -> Opens popup modal with background blur */}
                <button
                  type="button"
                  className="ticket-view-logs-btn"
                  onClick={(e) => handleOpenModal(ticket.issueKey, e)}
                  title={`View all logs for ${ticket.issueKey} in popup`}
                >
                  <Eye size={12} />
                  <span>View Logs</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Popup Modal with Frosted Glass Background Blur (rendered directly to body via portal) */}
      {activeModalTicket && typeof document !== 'undefined' && createPortal(
        <div 
          className="ticket-modal-backdrop" 
          onClick={() => setModalTicketKey(null)}
          role="presentation"
        >
          <div 
            className="ticket-modal-dialog" 
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-modal-title"
          >
            {/* Modal Header */}
            <div className="ticket-modal-header">
              <div className="ticket-modal-top-row">
                <div className="ticket-modal-badges">
                  <span className="ticket-key-badge">
                    {activeModalTicket.issueKey}
                  </span>

                  {baseUrl && activeModalTicket.issueKey !== 'UNASSIGNED' && (
                    <a
                      href={`${baseUrl}/browse/${encodeURIComponent(activeModalTicket.issueKey)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="ticket-jira-link"
                      title="Open ticket in Jira (opens new tab)"
                    >
                      <ExternalLink size={12} />
                      <span style={{ fontSize: 'var(--font-size-xs)', marginLeft: '0.2rem' }}>Jira</span>
                    </a>
                  )}

                  <span className="ticket-time-badge">
                    <Clock size={12} color="var(--accent)" style={{ marginRight: '0.25rem', verticalAlign: 'middle' }} />
                    {activeModalTicket.formattedTime} ({activeModalTicket.decimalHours})
                  </span>
                </div>

                <button
                  type="button"
                  className="ticket-modal-close-icon"
                  onClick={() => setModalTicketKey(null)}
                  title="Close (Esc)"
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              </div>

              {activeModalTicket.issueSummary && (
                <h4 id="ticket-modal-title" className="ticket-modal-title">
                  {activeModalTicket.issueSummary}
                </h4>
              )}

              <div className="ticket-modal-meta-strip">
                <div className="ticket-progress-container" style={{ flex: 1, maxWidth: '280px' }}>
                  <div className="ticket-progress-bar">
                    <div
                      className="ticket-progress-fill"
                      style={{ width: `${Math.max(5, activeModalTicket.percentage)}%` }}
                    />
                  </div>
                  <span className="ticket-progress-label">
                    {activeModalTicket.percentage}% of tracked time
                  </span>
                </div>

                <div className="ticket-meta-chips">
                  <span className="ticket-meta-chip">
                    <Layers size={11} />
                    {activeModalTicket.entriesCount} {activeModalTicket.entriesCount === 1 ? 'log' : 'logs'}
                  </span>
                  <span className="ticket-meta-chip">
                    <User size={11} />
                    {onlyMyLogs ? 'My Logs' : `${activeModalTicket.authors.length} authors`}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Body: Scrollable Worklogs List */}
            <div className="ticket-modal-body">
              <div className="ticket-modal-body-title">
                <span>
                  {onlyMyLogs ? 'My Logged Entries' : 'All Logged Entries'} ({activeModalTicket.logs.length})
                </span>
                <span style={{ textTransform: 'none', color: 'var(--text-muted)' }}>
                  Total: {activeModalTicket.formattedTime}
                </span>
              </div>

              <div className="ticket-modal-logs-list">
                {activeModalTicket.logs.map((log, idx) => (
                  <div key={log.id || idx} className="ticket-modal-log-item">
                    <div className="ticket-log-top">
                      <div className="ticket-log-date">
                        <Calendar size={13} color="var(--accent)" />
                        <strong>{log.date || 'Unspecified'}</strong>
                      </div>

                      <div className="ticket-log-time">
                        {log.timeSpent}
                        <span className="ticket-log-time-sec">({log.decimalHours})</span>
                      </div>
                    </div>

                    <div className="ticket-log-author">
                      <User size={12} color="var(--text-muted)" />
                      <span>{log.author?.displayName || log.author?.emailAddress || 'User'}</span>
                    </div>

                    <div className="ticket-log-comment">
                      {log.comment ? (
                        <span>{log.comment}</span>
                      ) : (
                        <em style={{ color: 'var(--text-muted)' }}>No description provided</em>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="ticket-modal-footer">
              <button
                type="button"
                className={`modal-filter-btn ${selectedTicket === activeModalTicket.issueKey ? 'active' : ''}`}
                onClick={() => {
                  onSelectTicket(selectedTicket === activeModalTicket.issueKey ? null : activeModalTicket.issueKey);
                }}
              >
                {selectedTicket === activeModalTicket.issueKey ? (
                  <>
                    <Check size={14} color="var(--accent)" />
                    <span>Filtering Table Below</span>
                  </>
                ) : (
                  <>
                    <Filter size={14} />
                    <span>Filter Table by this Ticket</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="modal-close-btn-secondary"
                onClick={() => setModalTicketKey(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
