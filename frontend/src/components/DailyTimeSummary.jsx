import React from 'react';
import { 
  Clock, 
  Calendar, 
  BarChart2, 
  X, 
  Layers 
} from 'lucide-react';
import './DailyTimeSummary.css';

export function DailyTimeSummary({ 
  dailySummary, 
  selectedDate, 
  onSelectDate, 
  selectedTicket, 
  onSelectTicket 
}) {
  if (!dailySummary || !dailySummary.byDate || dailySummary.byDate.length === 0) {
    return null;
  }

  const {
    byDate,
    formattedGrandTotal,
    decimalGrandTotal,
    totalDays,
    totalEntries
  } = dailySummary;

  // Average time per active day
  const avgSeconds = totalDays > 0 ? Math.round(dailySummary.grandTotalSeconds / totalDays) : 0;
  const avgHours = (avgSeconds / 3600).toFixed(1);

  return (
    <div className="daily-summary-section">
      <div className="daily-summary-header">
        <div>
          <h3>
            <Clock size={20} color="var(--accent)" />
            Total Time for Each Day
          </h3>
          <span className="subtitle">
            Calculated breakdown of hours logged per calendar date
          </span>
        </div>

        {selectedDate && (
          <button
            type="button"
            className="filter-reset-btn"
            onClick={() => onSelectDate(null)}
            title="Show all days"
          >
            <X size={13} />
            <span>Showing: {selectedDate} (Clear Filter)</span>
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
            <Calendar size={13} />
            Active Days
          </span>
          <span className="kpi-value">{totalDays}</span>
          <span className="kpi-subtext">{totalDays === 1 ? '1 day logged' : `${totalDays} days logged`}</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            <BarChart2 size={13} />
            Daily Average
          </span>
          <span className="kpi-value">{avgHours}h</span>
          <span className="kpi-subtext">per active day</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            <Layers size={13} />
            Worklogs
          </span>
          <span className="kpi-value">{totalEntries}</span>
          <span className="kpi-subtext">total log records</span>
        </div>
      </div>

      {/* Daily Cards Grid */}
      <div className="daily-cards-grid">
        {byDate.map((day) => {
          const isSelected = selectedDate === day.rawDate;
          const workdaySeconds = 8 * 3600;
          const workdayPercent = Math.min(100, Math.round(((day.totalSeconds || 0) / workdaySeconds) * 100));
          const isWorkdayMet = (day.totalSeconds || 0) >= workdaySeconds;

          return (
            <div
              key={day.rawDate}
              className={`daily-card ${isSelected ? 'active' : ''}`}
              onClick={() => onSelectDate(isSelected ? null : day.rawDate)}
              title={`Click to ${isSelected ? 'clear filter' : 'filter table to this day'}`}
            >
              <div className="daily-card-top">
                <div className="daily-date-info">
                  <span className="daily-display-date">
                    <Calendar size={14} color="var(--accent)" />
                    {day.displayDate}
                  </span>
                  {day.displayDate !== day.rawDate && (
                    <span className="daily-raw-date">Date: {day.rawDate}</span>
                  )}
                </div>

                <div className="daily-time-badge">
                  {day.formattedTime}
                </div>
              </div>

              {/* Progress bar showing portion of standard 8h workday target */}
              <div className="daily-progress-container">
                <div className="daily-progress-bar">
                  <div
                    className="daily-progress-fill"
                    style={{ 
                      width: `${Math.max(4, workdayPercent)}%`,
                      backgroundColor: isWorkdayMet ? 'var(--success)' : 'var(--accent)'
                    }}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
                  <span>{day.decimalHours}</span>
                  <span className={`workday-badge ${isWorkdayMet ? 'met' : ''}`}>
                    {isWorkdayMet ? '✓ 8h Met' : `${workdayPercent}% of 8h`}
                  </span>
                </div>
              </div>

              {/* Footer info: entries and issues */}
              <div className="daily-card-footer">
                <span>{day.entriesCount} {day.entriesCount === 1 ? 'entry' : 'entries'}</span>
                
                {day.issues.length > 0 && (
                  <div className="daily-issues-chips">
                    {day.issues.slice(0, 3).map((issueKey) => {
                      const isTicketActive = selectedTicket === issueKey;
                      return (
                        <span 
                          key={issueKey} 
                          className={`daily-issue-chip ${onSelectTicket ? 'interactive' : ''} ${isTicketActive ? 'active' : ''}`}
                          onClick={(e) => {
                            if (onSelectTicket) {
                              e.stopPropagation();
                              onSelectTicket(isTicketActive ? null : issueKey);
                            }
                          }}
                          title={onSelectTicket ? `Click to filter by ticket ${issueKey}` : issueKey}
                        >
                          {issueKey}
                        </span>
                      );
                    })}
                    {day.issues.length > 3 && (
                      <span className="daily-issue-chip">
                        +{day.issues.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
