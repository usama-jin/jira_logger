import React from 'react';
import { 
  Plus, 
  Trash2, 
  Copy, 
  Download, 
  RotateCcw, 
  UploadCloud, 
  Loader2,
  Clock,
  Layers,
  Calendar,
  Check
} from 'lucide-react';
import { parseTimeToSeconds, formatSecondsToHuman, toLocalDateString } from '../utils/timeUtils.js';
import { DailyTimeSummary } from './DailyTimeSummary.jsx';
import './ManualLogger.css';

export function ManualLogger({ 
  manualRows, 
  setManualRows, 
  dailySummary, 
  selectedDate, 
  onSelectDate, 
  onSubmit, 
  isUploading,
  onExportCSV,
  isSubmitted,
  onResetSubmitted 
}) {
  const getTodayString = () => toLocalDateString();

  const handleAddRow = () => {
    if (isSubmitted && onResetSubmitted) onResetSubmitted();
    const lastRow = manualRows[manualRows.length - 1];
    const newDate = lastRow?.date || getTodayString();

    setManualRows([
      ...manualRows,
      {
        id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
        date: newDate,
        description: '',
        time_spent: '',
        issue_id: ''
      }
    ]);
  };

  const handleDuplicateRow = (index) => {
    if (isSubmitted && onResetSubmitted) onResetSubmitted();
    const target = manualRows[index];
    const newRow = {
      ...target,
      id: Date.now().toString() + Math.random().toString(36).substring(2, 6)
    };
    const updated = [...manualRows];
    updated.splice(index + 1, 0, newRow);
    setManualRows(updated);
  };

  const handleRemoveRow = (index) => {
    if (manualRows.length <= 1) return;
    if (isSubmitted && onResetSubmitted) onResetSubmitted();
    setManualRows(manualRows.filter((_, i) => i !== index));
  };

  const handleUpdateRow = (index, field, value) => {
    if (isSubmitted && onResetSubmitted) onResetSubmitted();
    const updated = [...manualRows];
    let sanitized = value;

    // Auto-uppercase Issue ID (e.g. hifdhpro-1031 -> HIFDHPRO-1031)
    if (field === 'issue_id') {
      sanitized = value.toUpperCase();
    }

    updated[index] = {
      ...updated[index],
      [field]: sanitized
    };
    setManualRows(updated);
  };

  const handleSetAllDatesToday = () => {
    if (isSubmitted && onResetSubmitted) onResetSubmitted();
    const today = getTodayString();
    setManualRows(manualRows.map((r) => ({ ...r, date: today })));
  };

  const handleClearAll = () => {
    const hasEnteredData = manualRows.some(
      (r) => (r.issue_id && r.issue_id.trim()) || 
             (r.description && r.description.trim()) || 
             ((r.time_spent && r.time_spent.trim()) && r.time_spent !== '1h' && r.time_spent !== '30m')
    );
    if (hasEnteredData) {
      const confirmReset = window.confirm('Clear all entered worklogs? This will reset your current draft.');
      if (!confirmReset) return;
    }
    setManualRows([
      {
        id: Date.now().toString(),
        date: getTodayString(),
        description: '',
        time_spent: '',
        issue_id: ''
      }
    ]);
    if (onSelectDate) onSelectDate(null);
    if (onResetSubmitted) onResetSubmitted();
  };

  // Filter rows if user clicked a day card in DailyTimeSummary
  const displayedIndices = manualRows
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => {
      if (!selectedDate) return true;
      return (row.date?.trim() || 'Unspecified Date') === selectedDate;
    });

  return (
    <div className="manual-container">
      {/* Action & Stats Header Toolbar */}
      <div className="manual-toolbar">
        <div className="manual-toolbar-left">
          <button
            type="button"
            className="btn-primary"
            onClick={handleAddRow}
          >
            <Plus size={14} />
            <span>Add Row</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={handleSetAllDatesToday}
            title="Set all rows to today's date"
          >
            <Calendar size={13} />
            <span>All Today</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={onExportCSV}
            title="Export these manual entries to a CSV file"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="btn-ghost"
            onClick={handleClearAll}
            title="Reset rows to 1 fresh entry"
          >
            <RotateCcw size={13} />
            <span>Clear</span>
          </button>
        </div>

        <div className="manual-toolbar-right">
          <div className="manual-summary-pill">
            <Layers size={13} color="var(--text-muted)" />
            <span>Rows: <strong>{manualRows.length}</strong></span>
          </div>

          <div className="manual-summary-pill">
            <Clock size={13} color="var(--text-muted)" />
            <span>Time: <strong>{dailySummary?.formattedGrandTotal || '0m'}</strong></span>
          </div>

          {isSubmitted ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span 
                className="btn-secondary" 
                style={{ 
                  color: 'var(--success-text)', 
                  borderColor: 'var(--success-border)', 
                  background: 'var(--success-subtle)', 
                  cursor: 'default', 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '5px' 
                }}
              >
                <Check size={14} />
                <span>Uploaded ✓</span>
              </span>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  handleClearAll();
                  if (onResetSubmitted) onResetSubmitted();
                }}
                title="Clear current rows and start a fresh batch"
              >
                <Plus size={13} />
                <span>New Batch</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={onSubmit}
              disabled={isUploading || manualRows.length === 0}
            >
              {isUploading ? (
                <>
                  <Loader2 size={14} className="spinner" />
                  <span>Uploading...</span>
                </>
              ) : (
                <>
                  <UploadCloud size={14} />
                  <span>Submit to Jira</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Daily Time Summary Strip */}
      {dailySummary?.byDate?.length > 0 && (
        <DailyTimeSummary
          dailySummary={dailySummary}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
        />
      )}

      {/* Manual Rows Spreadsheet Table */}
      <div className="manual-table-container">
        <table className="manual-table">
          <thead>
            <tr>
              <th style={{ width: '40px', textAlign: 'center' }}>#</th>
              <th style={{ width: '145px' }}>Date</th>
              <th style={{ width: '160px' }}>Issue Key</th>
              <th style={{ width: '170px' }}>Time Spent</th>
              <th>Work Description / Comment</th>
              <th style={{ width: '80px', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {displayedIndices.map(({ row, idx }) => {
              const parsedSeconds = parseTimeToSeconds(row.time_spent);
              const hasTime = (row.time_spent || '').trim().length > 0;
              const isInvalidTime = hasTime && parsedSeconds === 0;

              return (
                <tr key={row.id || idx} className={isInvalidTime ? 'has-error' : ''}>
                  <td>
                    <span className="row-index-label">{idx + 1}</span>
                  </td>

                  <td>
                    <input
                      type="date"
                      className="manual-cell-input"
                      value={row.date || ''}
                      onChange={(e) => handleUpdateRow(idx, 'date', e.target.value)}
                      required
                    />
                  </td>

                  <td>
                    <input
                      type="text"
                      className="manual-cell-input mono"
                      placeholder="e.g. HIFDHPRO-1031"
                      value={row.issue_id || ''}
                      onChange={(e) => handleUpdateRow(idx, 'issue_id', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const nextInput = e.target.closest('tr')?.querySelector('input[placeholder*="1h"]');
                          if (nextInput) nextInput.focus();
                        }
                      }}
                      required
                    />
                  </td>

                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <input
                        type="text"
                        className={`manual-cell-input mono ${isInvalidTime ? 'invalid' : ''}`}
                        placeholder="1h 30m, 45m"
                        value={row.time_spent || ''}
                        onChange={(e) => handleUpdateRow(idx, 'time_spent', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const descInput = e.target.closest('tr')?.querySelector('input[placeholder*="What did you work on"]');
                            if (descInput) descInput.focus();
                          }
                        }}
                        required
                        title={isInvalidTime ? 'Invalid format. Use 1h 30m, 45m, or 1.5h' : ''}
                      />
                      {hasTime && !isInvalidTime && (
                        <span className="time-tag" style={{ fontSize: 'var(--font-size-xs)', flexShrink: 0 }}>
                          {formatSecondsToHuman(parsedSeconds)}
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    <input
                      type="text"
                      className="manual-cell-input"
                      placeholder="What did you work on? (Press Enter for next row)"
                      value={row.description || ''}
                      onChange={(e) => handleUpdateRow(idx, 'description', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddRow();
                        }
                      }}
                    />
                  </td>

                  <td>
                    <div className="row-actions-group">
                      <button
                        type="button"
                        className="row-action-btn"
                        onClick={() => handleDuplicateRow(idx)}
                        title="Duplicate this row"
                      >
                        <Copy size={13} />
                      </button>

                      <button
                        type="button"
                        className="row-action-btn delete"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={manualRows.length <= 1}
                        title={manualRows.length <= 1 ? 'At least one row required' : 'Remove row'}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan="3">
                <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-sm)' }}>
                  Tip: Use standard Jira durations like <code>1h 30m</code>, <code>45m</code>, or <code>2h</code>.
                </span>
              </td>
              <td>
                <span className="time-tag">
                  {dailySummary?.formattedGrandTotal || '0m'}
                </span>
              </td>
              <td colSpan="2" style={{ textAlign: 'right' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--font-size-sm)' }}>
                  {manualRows.length} worklog {manualRows.length === 1 ? 'row' : 'rows'} ready
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Bottom Quick Row Action */}
      <div className="manual-bottom-bar">
        <button
          type="button"
          className="btn-ghost"
          onClick={handleAddRow}
        >
          <Plus size={13} />
          <span>Add another row</span>
        </button>

        {isSubmitted ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span 
              className="btn-secondary" 
              style={{ 
                color: 'var(--success-text)', 
                borderColor: 'var(--success-border)', 
                background: 'var(--success-subtle)', 
                cursor: 'default', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '5px' 
              }}
            >
              <Check size={14} />
              <span>All Logged to Jira ✓</span>
            </span>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                handleClearAll();
                if (onResetSubmitted) onResetSubmitted();
              }}
            >
              <Plus size={13} />
              <span>Start New Batch</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary"
            onClick={onSubmit}
            disabled={isUploading || manualRows.length === 0}
          >
            {isUploading ? (
              <>
                <Loader2 size={14} className="spinner" />
                <span>Uploading to Jira...</span>
              </>
            ) : (
              <>
                <UploadCloud size={14} />
                <span>Upload {manualRows.length} Worklogs to Jira</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
