import { 
  Plus, 
  Trash2, 
  Copy, 
  Download, 
  RotateCcw, 
  UploadCloud, 
  Loader2 
} from 'lucide-react';
import { DailyTimeSummary } from './DailyTimeSummary.jsx';
import { parseTimeToSeconds, formatSecondsToHuman } from '../utils/timeUtils.js';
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
    <div className="manual-logger-container">
      {/* Live Daily Total Time Summary Dashboard */}
      {manualRows.length > 0 && dailySummary.grandTotalSeconds > 0 && (
        <DailyTimeSummary
          dailySummary={dailySummary}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
        />
      )}

      {/* Action Toolbar */}
      <div className="manual-action-bar">
        <div className="manual-action-group">
          <button
            type="button"
            className="btn-sm btn-primary-sm"
            onClick={handleAddRow}
          >
            <Plus size={15} />
            <span>Add Worklog Row</span>
          </button>

          <button
            type="button"
            className="btn-sm"
            onClick={onExportCSV}
            title="Export these manual entries as a CSV file"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="manual-action-group">
          <button
            type="button"
            className="btn-sm"
            onClick={handleClearAll}
            title="Reset rows to 1 fresh entry"
          >
            <RotateCcw size={14} />
            <span>Clear Rows</span>
          </button>
        </div>
      </div>

      {/* Manual Rows Grid / List */}
      <div className="manual-rows-list">
        {displayedIndices.map(({ row, idx }) => {
          const parsedSeconds = parseTimeToSeconds(row.time_spent);
          const hasTime = row.time_spent?.trim().length > 0;
          const isInvalidTime = hasTime && parsedSeconds === 0;

          return (
            <div 
              key={row.id || idx} 
              className={`manual-row-card ${isInvalidTime ? 'has-error' : ''}`}
            >
              <div className="row-index-pill">{idx + 1}</div>

              {/* Date Input */}
              <div className="manual-input-wrapper">
                <span className="manual-input-label">Date</span>
                <input
                  type="date"
                  className="manual-control"
                  value={row.date}
                  onChange={(e) => handleUpdateRow(idx, 'date', e.target.value)}
                  required
                />
              </div>

              {/* Issue ID Input */}
              <div className="manual-input-wrapper">
                <span className="manual-input-label">Issue Key</span>
                <input
                  type="text"
                  className="manual-control"
                  placeholder="e.g. HIFDHPRO-1031"
                  value={row.issue_id}
                  onChange={(e) => handleUpdateRow(idx, 'issue_id', e.target.value)}
                  required
                />
              </div>

              {/* Time Spent Input */}
              <div className="manual-input-wrapper">
                <span className="manual-input-label">Time Spent</span>
                <input
                  type="text"
                  className="manual-control"
                  placeholder="1h 30m, 45m"
                  value={row.time_spent}
                  onChange={(e) => handleUpdateRow(idx, 'time_spent', e.target.value)}
                  required
                />
                {hasTime && (
                  <span className="time-parsed-hint" style={{ color: isInvalidTime ? '#f87171' : '#a5b4fc' }}>
                    {isInvalidTime ? '⚠️ Invalid duration' : `≈ ${formatSecondsToHuman(parsedSeconds)}`}
                  </span>
                )}
              </div>

              {/* Description Input */}
              <div className="manual-input-wrapper">
                <span className="manual-input-label">Work Description / Comment</span>
                <input
                  type="text"
                  className="manual-control"
                  placeholder="What work was performed on this issue?"
                  value={row.description}
                  onChange={(e) => handleUpdateRow(idx, 'description', e.target.value)}
                />
              </div>

              {/* Actions */}
              <div className="row-actions-group">
                <button
                  type="button"
                  className="row-icon-btn"
                  onClick={() => handleDuplicateRow(idx)}
                  title="Duplicate this row"
                >
                  <Copy size={15} />
                </button>

                <button
                  type="button"
                  className="row-icon-btn delete"
                  onClick={() => handleRemoveRow(idx)}
                  disabled={manualRows.length <= 1}
                  title={manualRows.length <= 1 ? 'Minimum 1 row required' : 'Delete this row'}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Submit Button */}
      <button 
        type="button" 
        className="btn" 
        onClick={onSubmit} 
        disabled={isUploading || manualRows.length === 0}
        style={{ marginTop: '1.25rem' }}
      >
        {isUploading ? (
          <>
            <Loader2 className="spinner" size={20} />
            <span>Uploading Manual Worklogs...</span>
          </>
        ) : (
          <>
            <UploadCloud size={20} />
            <span>
              Upload {manualRows.length} Worklog{manualRows.length === 1 ? '' : 's'} to Jira
              {dailySummary.grandTotalSeconds > 0 && ` (${dailySummary.formattedGrandTotal})`}
            </span>
          </>
        )}
      </button>
    </div>
  );
}
