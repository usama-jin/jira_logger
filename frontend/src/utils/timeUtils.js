/**
 * Utilities for parsing and formatting worklog times and calculating daily totals.
 */

/**
 * Formats a Date as YYYY-MM-DD in the user's local timezone.
 * (toISOString() uses UTC, which gives yesterday's date in the early hours east of UTC.)
 *
 * @param {Date} [date]
 * @returns {string}
 */
export function toLocalDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * True when the value is empty (Jira will use "now") or a date the backend can submit.
 * Mirrors the backend: YYYY-MM-DD must be a real calendar date; other formats must parse.
 *
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isValidWorklogDate(dateStr) {
  const trimmed = (dateStr || '').trim();
  if (!trimmed) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return !isNaN(new Date(trimmed).getTime());
  const [y, m, d] = trimmed.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

/**
 * Parses various time representations into total seconds.
 * Supported formats:
 * - Jira format: "1d 2h 30m 15s", "1h 30m", "45m", "2h", "1.5h"
 * - Digital/colon format: "01:30:00", "01:30", "8:00" (hh:mm or hh:mm:ss)
 * - Decimal/integer minutes: "78.2666", "90", "15" (treated as minutes per Jira logger convention)
 * - Seconds: "3600s"
 * 
 * @param {string|number} timeStr 
 * @returns {number} seconds
 */
export function parseTimeToSeconds(timeStr) {
  if (timeStr === null || timeStr === undefined) return 0;
  const str = String(timeStr).trim().toLowerCase();
  if (!str) return 0;

  // Pure numeric value (e.g. "90", "78.25") -> treated as minutes (standard in CSV exports)
  if (!isNaN(Number(str))) {
    const minutes = parseFloat(str);
    return Math.max(0, Math.round(minutes * 60));
  }

  // Digital colon format: "hh:mm:ss" or "hh:mm"
  if (str.includes(':')) {
    const parts = str.split(':').map((p) => parseFloat(p.trim()) || 0);
    if (parts.length === 3) {
      const secs = parts[0] * 3600 + parts[1] * 60 + parts[2];
      return Math.max(0, Math.round(secs));
    }
    if (parts.length === 2) {
      const secs = parts[0] * 3600 + parts[1] * 60;
      return Math.max(0, Math.round(secs));
    }
  }

  // Jira standard syntax: e.g. "1d 4h 30m 15s"
  let totalSeconds = 0;
  let matched = false;

  // 1 Jira working day = 8 hours
  const dayMatch = str.match(/([\d.]+)\s*d/);
  if (dayMatch) {
    totalSeconds += parseFloat(dayMatch[1]) * 8 * 3600;
    matched = true;
  }

  const hourMatch = str.match(/([\d.]+)\s*h/);
  if (hourMatch) {
    totalSeconds += parseFloat(hourMatch[1]) * 3600;
    matched = true;
  }

  const minMatch = str.match(/([\d.]+)\s*m/);
  if (minMatch) {
    totalSeconds += parseFloat(minMatch[1]) * 60;
    matched = true;
  }

  const secMatch = str.match(/([\d.]+)\s*s/);
  if (secMatch) {
    totalSeconds += parseFloat(secMatch[1]);
    matched = true;
  }

  if (matched) {
    return Math.max(0, Math.round(totalSeconds));
  }

  return 0;
}

/**
 * Formats seconds into human-readable Jira duration, e.g. "2h 30m", "45m", "8h".
 * 
 * @param {number} totalSeconds 
 * @returns {string}
 */
export function formatSecondsToHuman(totalSeconds) {
  if (!totalSeconds || totalSeconds <= 0) return '0m';

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0 && seconds > 0) parts.push(`${seconds}s`);

  return parts.join(' ') || '0m';
}

/**
 * Formats seconds into decimal hours, e.g. "2.5 hrs", "8 hrs".
 * 
 * @param {number} totalSeconds 
 * @returns {string}
 */
export function formatSecondsToDecimalHours(totalSeconds) {
  if (!totalSeconds || totalSeconds <= 0) return '0.0 hrs';
  const hrs = totalSeconds / 3600;
  return `${hrs.toFixed(2).replace(/\.?0+$/, '')} hrs`;
}

/**
 * Normalizes date for clean display while preserving original value.
 * 
 * @param {string} dateStr 
 * @returns {string}
 */
export function formatDisplayDate(dateStr) {
  if (!dateStr || !dateStr.trim()) return 'No Date';
  const trimmed = dateStr.trim();
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime()) && trimmed.length >= 8) {
    // Format as "Mon, Jan 15, 2026"
    return parsed.toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }
  return trimmed;
}

/**
 * Computes daily totals from an array of CSV row objects.
 * 
 * @param {Array<Object>} rows 
 * @returns {Object}
 */
export function calculateDailyTotals(rows) {
  if (!rows || rows.length === 0) {
    return {
      byDate: [],
      grandTotalSeconds: 0,
      formattedGrandTotal: '0m',
      decimalGrandTotal: '0.0 hrs',
      totalDays: 0,
      totalEntries: 0
    };
  }

  const dateMap = new Map();
  let grandTotalSeconds = 0;

  rows.forEach((row, index) => {
    const rawDate = row.date?.trim() || 'Unspecified Date';
    const timeStr = row.time_spent?.trim() || '';
    const seconds = parseTimeToSeconds(timeStr);
    grandTotalSeconds += seconds;

    if (!dateMap.has(rawDate)) {
      dateMap.set(rawDate, {
        rawDate,
        displayDate: formatDisplayDate(rawDate),
        totalSeconds: 0,
        entriesCount: 0,
        issues: new Set(),
        rows: []
      });
    }

    const group = dateMap.get(rawDate);
    group.totalSeconds += seconds;
    group.entriesCount += 1;
    if (row.issue_id?.trim()) {
      group.issues.add(row.issue_id.trim());
    }
    group.rows.push({
      ...row,
      rowIndex: index + 1,
      parsedSeconds: seconds,
      formattedTime: formatSecondsToHuman(seconds)
    });
  });

  const byDate = Array.from(dateMap.values()).map((group) => {
    const percentage = grandTotalSeconds > 0 
      ? Math.round((group.totalSeconds / grandTotalSeconds) * 100) 
      : 0;

    return {
      rawDate: group.rawDate,
      displayDate: group.displayDate,
      totalSeconds: group.totalSeconds,
      formattedTime: formatSecondsToHuman(group.totalSeconds),
      decimalHours: formatSecondsToDecimalHours(group.totalSeconds),
      entriesCount: group.entriesCount,
      issues: Array.from(group.issues),
      percentage,
      rows: group.rows
    };
  });

  return {
    byDate,
    grandTotalSeconds,
    formattedGrandTotal: formatSecondsToHuman(grandTotalSeconds),
    decimalGrandTotal: formatSecondsToDecimalHours(grandTotalSeconds),
    totalDays: byDate.length,
    totalEntries: rows.length
  };
}

/**
 * Computes ticket/issue totals and groups all worklogs per ticket.
 *
 * @param {Array<Object>} rowsOrLogs 
 * @returns {Object}
 */
export function calculateTicketTotals(rowsOrLogs) {
  if (!rowsOrLogs || rowsOrLogs.length === 0) {
    return {
      byTicket: [],
      grandTotalSeconds: 0,
      formattedGrandTotal: '0m',
      decimalGrandTotal: '0.0 hrs',
      totalTickets: 0,
      totalEntries: 0,
      topTicket: null
    };
  }

  const ticketMap = new Map();
  let grandTotalSeconds = 0;

  rowsOrLogs.forEach((item, index) => {
    const rawKey = (item.issueId || item.issue_id || 'Unassigned').trim();
    const issueKey = rawKey.toUpperCase();
    const issueSummary = item.issueSummary || '';
    const timeStr = item.timeSpent || item.time_spent || '';
    const seconds = (typeof item.timeSpentSeconds === 'number' && item.timeSpentSeconds >= 0)
      ? item.timeSpentSeconds
      : parseTimeToSeconds(timeStr);
    
    grandTotalSeconds += seconds;

    const rawDate = (item.date || '').trim();
    const comment = item.comment || item.description || '';
    const author = item.author || null;

    if (!ticketMap.has(issueKey)) {
      ticketMap.set(issueKey, {
        issueKey,
        issueSummary: issueSummary || issueKey,
        totalSeconds: 0,
        entriesCount: 0,
        dates: new Set(),
        authors: new Set(),
        logs: []
      });
    }

    const group = ticketMap.get(issueKey);
    if ((group.issueSummary === issueKey || !group.issueSummary) && issueSummary) {
      group.issueSummary = issueSummary;
    }
    group.totalSeconds += seconds;
    group.entriesCount += 1;
    if (rawDate) group.dates.add(rawDate);
    
    if (author?.displayName) {
      group.authors.add(author.displayName);
    } else if (typeof author === 'string' && author.trim()) {
      group.authors.add(author.trim());
    }

    group.logs.push({
      id: item.id || `log-${index + 1}`,
      rowIndex: index + 1,
      date: rawDate,
      displayDate: formatDisplayDate(rawDate),
      timeSpent: item.timeSpent || item.time_spent || formatSecondsToHuman(seconds),
      timeSpentSeconds: seconds,
      decimalHours: formatSecondsToDecimalHours(seconds),
      comment,
      author: author || { displayName: 'User' },
      issueKey,
      issueSummary: group.issueSummary
    });
  });

  const byTicket = Array.from(ticketMap.values())
    .map((group) => {
      const percentage = grandTotalSeconds > 0
        ? Math.round((group.totalSeconds / grandTotalSeconds) * 100)
        : 0;

      return {
        issueKey: group.issueKey,
        issueSummary: group.issueSummary,
        totalSeconds: group.totalSeconds,
        formattedTime: formatSecondsToHuman(group.totalSeconds),
        decimalHours: formatSecondsToDecimalHours(group.totalSeconds),
        entriesCount: group.entriesCount,
        dates: Array.from(group.dates).sort(),
        authors: Array.from(group.authors),
        percentage,
        logs: group.logs
      };
    })
    .sort((a, b) => b.totalSeconds - a.totalSeconds);

  return {
    byTicket,
    grandTotalSeconds,
    formattedGrandTotal: formatSecondsToHuman(grandTotalSeconds),
    decimalGrandTotal: formatSecondsToDecimalHours(grandTotalSeconds),
    totalTickets: byTicket.length,
    totalEntries: rowsOrLogs.length,
    topTicket: byTicket.length > 0 ? byTicket[0] : null
  };
}

