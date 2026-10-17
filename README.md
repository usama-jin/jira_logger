# Jira Logger ⏱️

A developer-focused Jira worklog management platform designed for rapid work logging, CSV bulk imports, and visual time tracking with dual theme support (**Elegent Light** & **Corona Dark**).

---

## ✨ Features

### 1. ✍️ Manual Worklog Entry
- **Spreadsheet-style Table:** Rapidly log work across multiple Jira issues with keyboard navigation.
- **Auto-Saving Drafts:** Row changes are continuously synchronized to local storage to prevent accidental data loss.
- **Smart Time Parser:** Accepts human-friendly time formats (`1h 30m`, `45m`, `2h`, `01:30`, or decimal hours).
- **One-Click Batch Submit:** Direct upload to Jira API without generating intermediary CSV files.
- **CSV Export:** Export manual drafts to formatted CSV at any time.

### 2. 📂 Bulk CSV Import
- **Drag-and-Drop Uploader:** Upload multiple worklog records via CSV file.
- **Pre-Flight Validation:** Inspects rows for valid date format, recognised issue keys, and parsable time spent before submission.
- **Template Download:** One-click download of a formatted sample CSV file.
- **Daily Time Calculation:** Automatically computes aggregated hours across all logged days.

### 3. 🔍 View & Audit Logs
- **Date Range Querying:** Search and retrieve logged entries directly from Jira using JQL.
- **Breakdown Modes:** Switch between **Ticket Summary**, **Daily Summary**, or **Both**.
- **Interactive Ticket Cards:** Symmetrical cards showing percentage of total tracked time, issue summaries, and direct links to Jira.
- **Popup Modal with Frosted Glass Blur:** Click any ticket chip or "View Logs" to inspect detailed itemized entries inside a focused modal without disrupting grid layout.
- **Standard 8h Workday Progress:** Daily cards highlight whether standard 8-hour workday targets have been met.
- **CSV Audit Export:** Export retrieved Jira logs for reporting.

### 4. 🎨 Dual Design System & Theme Switcher
- **☀️ Elegent (Light Theme):** Warm cream canvas (`#FFF9F5`), amber accents (`#FF8E29`), and refined typography (`IBM Plex Sans` + `Poppins`).
- **🌙 Corona (Dark Theme):** True deep black canvas (`#000000`), slate cards (`#191c24`), vibrant electric blue (`#0090e7`), and `Rubik` typography.
- **🖥️ System Mode (default):** Follows your OS light/dark setting and switches live when it changes.
- **Instant Switcher:** Elegent / Corona / System segmented switch in the top navigation bar, or press **Alt+T** to cycle. The preference is saved in `localStorage`.
- **No flash on load:** The saved theme is applied before the first paint, so dark-mode users never see a white flash.
- **Fully themed:** All tints, glows and focus rings come from theme tokens (e.g. `rgb(var(--accent-rgb) / 0.2)`), so nothing stays orange in Corona. Muted text meets WCAG AA contrast in both themes.

### Reliability & Safety
- **Calendar-day safe dates:** A bare date like `2026-10-16` is logged at 12:00 UTC, so it lands on the same day in Jira for any timezone from UTC-11 to UTC+11. Invalid dates are rejected instead of being logged as "now".
- **No duplicate logging:** A fully imported CSV can't be resubmitted by accident. After a partial failure, **Keep Only Failed Rows** removes the rows that succeeded so you can fix and retry just the failures.
- **Complete log history:** View Logs follows Jira search pagination (up to 1,000 issues) and warns you if results may be incomplete.
- **Rate-limit aware:** Requests that hit Jira's rate limit (HTTP 429/503) are retried, honouring `Retry-After`.
- **Local-only backend:** The API listens on `127.0.0.1` and only accepts browser requests from localhost. Set `HOST` / `PORT` to override. The frontend calls relative `/api` URLs through the Vite dev proxy (`BACKEND_PORT` if you change the port).

---

## 🚀 Quick Start

### Prerequisites
- **Node.js:** v18.0.0 or later (tested on Node v24)
- **npm:** v9.0.0 or later

### One-Click Launch (Windows)
Double-click the **`start.bat`** file in the root directory. It automatically verifies dependencies and launches both servers in a unified terminal.

### Command Line Launch
1. **Clone the repository:**
   ```bash
   git clone <repo-url>
   cd jira_logger
   ```

2. **Install all dependencies (Root, Backend & Frontend):**
   ```bash
   npm run install:all
   ```

3. **Start both Backend and Frontend concurrently:**
   ```bash
   npm run dev
   ```

- **Frontend:** [http://localhost:5173/](http://localhost:5173/) *(or available port displayed in terminal)*
- **Backend API:** [http://localhost:3001/](http://localhost:3001/)

---

## 🔑 Jira Authentication

The application securely communicates directly with your Jira instance via Jira REST API:

1. **Jira Base URL:** Your organization's Jira domain (e.g. `https://your-company.atlassian.net`).
2. **Jira Account Email:** Your Atlassian account email address.
3. **API Token:** An Atlassian API token created from [Atlassian Account Security](https://id.atlassian.com/manage-profile/security/api-tokens).

> **Privacy Note:** Your API token and credentials remain strictly in your browser session or local storage and are forwarded only as headers to Jira's official API endpoints.

---

## 📑 CSV File Format

For bulk imports, your CSV file should contain the following standard headers:

```csv
date,description,time_spent,issue_id
2026-10-16,"Implemented Country option on the home screen",1h 16m,PROJ-101
2026-10-16,"Backend query optimization and indexing",2h 30m,PROJ-102
2026-10-16,"Team daily sync and code reviews",45m,PROJ-103
```

### Supported Column Formats
| Column | Format | Example |
| :--- | :--- | :--- |
| `date` | `YYYY-MM-DD` | `2026-10-16` |
| `description` | String (quoted if containing commas) | `"Refactored API controllers"` |
| `time_spent` | Text duration, clock, or minutes | `1h 30m`, `45m`, `2h`, `01:30` |
| `issue_id` | Standard Jira Issue Key | `HIFDHPRO-1262`, `PROJ-101` |

---

## 🛠️ Project Structure

```text
jira_logger/
├── start.bat                  # One-click Windows development runner
├── package.json               # Root workspace runner (concurrently)
├── README.md                  # Project documentation
│
├── backend/                   # Node.js / Express Backend
│   ├── index.js               # Express API endpoints & Jira proxy
│   ├── app.test.js            # Jest test suite (28 unit/integration tests)
│   └── package.json           # Backend dependencies & scripts
│
└── frontend/                  # React / Vite Client Application
    ├── index.html             # HTML entry point with Google Fonts
    ├── src/
    │   ├── main.jsx           # React DOM root
    │   ├── App.jsx            # Main app controller & theme switcher
    │   ├── index.css          # Core design tokens (Elegent & Corona)
    │   ├── components/
    │   │   ├── ConnectionScreen.jsx   # Jira authentication form
    │   │   ├── ManualLogger.jsx       # Interactive spreadsheet logger
    │   │   ├── WorklogViewer.jsx      # Audit viewer & JQL log fetcher
    │   │   ├── TicketTimeSummary.jsx  # Ticket cards & frosted glass popup modal
    │   │   ├── DailyTimeSummary.jsx   # 8-hour daily completion cards
    │   │   └── ToastContext.jsx       # Notification system
    │   └── utils/
    │       └── timeUtils.js           # Time parsing & calculation utilities
    └── package.json           # Frontend dependencies & scripts
```

---

## 📜 Available NPM Scripts

Run any of these commands from the root directory:

| Script | Command | Description |
| :--- | :--- | :--- |
| **Development** | `npm run dev` | Runs Backend (`node --watch`) + Frontend (Vite) simultaneously |
| **Production Start** | `npm start` | Runs Backend (`node index.js`) + Frontend (Vite) |
| **Install All** | `npm run install:all` | Installs root, backend, and frontend packages |
| **Test** | `npm run test` | Runs backend Jest test suite (28 tests) |
| **Lint** | `npm run lint` | Runs frontend `oxlint` checker |
| **Build** | `npm run build` | Compiles optimized frontend production bundle |

---

## 🧪 Testing

To run the backend integration and unit test suite:

```bash
npm run test
```

Expected output:
```text
PASS ./app.test.js
  POST /api/upload-worklogs
    ✓ should return 400 if missing jira URL or Token
    ✓ should return 400 if missing file
    ✓ should successfully upload worklogs
    ...
  POST /api/manual-worklogs
    ✓ should successfully upload manual worklogs directly without a CSV file
    ...
  POST /api/fetch-worklogs
    ✓ should strictly filter out teammates worklogs when onlyMyLogs is true

Test Suites: 1 passed, 1 total
Tests:       28 passed, 28 total
```

---

## 📄 License
ISC License. Built for internal team productivity.
