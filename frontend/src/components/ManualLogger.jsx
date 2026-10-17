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
  Layers
} from 'lucide-react';
import { parseTimeToSeconds } from '../utils/timeUtils.js';
import './ManualLogger.css';

export function ManualLogger({ 
  manualRows, 
  setManualRows, 
  dailySummary, 
  selectedDate, 
  onSelectDate, 
  onSubmit, 
  isUploading,
  onExportCSV 
}) {
  const getTodayString = () => new Date().toISOString().split('T')[0];

  const handleAddRow = () => {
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
    setManualRows(manualRows.filter((_, i) => i !== index));
  };

  const handleUpdateRow = (index, field, value) => {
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

  const handleClearAll = () => {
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
      {/* Linear-style Action & Stats Header Toolbar */}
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
        </div>
      </div>

      {/* Manual Rows Spreadsheet Table */}
      <div className="manual-table-container">
        <table className="manual-table">
          <thead>
            <tr>
              <th style={{ width: '40px', textAlign: 'center' }}>#</th>
              <th style={{ width: '150px' }}>Date</th>
              <th style={{ width: '170px' }}>Issue Key</th>
              <th style={{ width: '130px' }}>Time Spent</th>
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
                      required
                    />
                  </td>

                  <td>
                    <input
                      type="text"
                      className={`manual-cell-input mono ${isInvalidTime ? 'invalid' : ''}`}
                      placeholder="1h 30m, 45m"
                      value={row.time_spent || ''}
                      onChange={(e) => handleUpdateRow(idx, 'time_spent', e.target.value)}
                      required
                      title={isInvalidTime ? 'Invalid format. Use 1h 30m, 45m, or 1.5h' : ''}
                    />
                  </td>

                  <td>
                    <input
                      type="text"
                      className="manual-cell-input"
                      placeholder="What did you work on? (Optional)"
                      value={row.description || ''}
                      onChange={(e) => handleUpdateRow(idx, 'description', e.target.value)}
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
                        <Copy size={12} />
                      </button>

                      <button
                        type="button"
                        className="row-action-btn delete"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={manualRows.length <= 1}
                        title={manualRows.length <= 1 ? 'At least one row required' : 'Remove row'}
                      >
                        <Trash2 size={12} />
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
                <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                  Tip: Use standard Jira durations like <code>1h 30m</code>, <code>45m</code>, or <code>2h</code>.
                </span>
              </td>
              <td>
                <span className="time-tag">
                  {dailySummary?.formattedGrandTotal || '0m'}
                </span>
              </td>
              <td colSpan="2" style={{ textAlign: 'right' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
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
      </div>
    </div>
  );
}
