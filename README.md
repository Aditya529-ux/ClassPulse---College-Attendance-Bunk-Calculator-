# ClassPulse — Smart Attendance & Bunk Calculator

ClassPulse is a production-quality college attendance management, bunk planning, and 3D projection web application built with **Python (Flask)**, **Vanilla JavaScript (ES6+)**, **Plotly.js**, and **Chart.js**.

Designed with a clean, light-first productivity interface inspired by modern SaaS tools, ClassPulse helps students track subject-wise attendance, calculate safe additional absences, compute exact recovery streaks, and visualize future attendance scenarios in interactive 3D.

---

## Features

- **Overview Dashboard**: Real-time summary cards for Overall Attendance (with animated circular progress ring), Total Subjects, At-Risk Subjects, and total Safe Bunks Available across eligible courses.
- **Attendance Calculator (Backend-Validated)**:
  - Computes current attendance percentage, safe bunk allowance, consecutive classes required to reach target, and status (`SAFE`, `WARNING`, `CRITICAL`).
  - Handles edge cases cleanly, including `100%` target reachability, exact threshold boundary cases, and strict input validation on both frontend and Flask backend.
  - Includes an **Interactive Projection Simulator** with steppers to preview planned attended and missed classes in real time.
- **My Subjects Management**:
  - Add, edit, delete (with confirmation dialog), search, filter by status, and sort subjects.
  - Click any subject for a detailed breakdown modal with `+1 Attended` and `+1 Missed` quick-log controls.
  - Persistent client-side storage via browser `localStorage`.
- **Interactive 3D Analytics**:
  - **3D Attendance Projection Landscape (Plotly.js)**: Interactive 3D surface showing resulting attendance across combinations of `+0..25` additional attended and missed classes, overlaid with a target threshold plane and current position marker.
  - **Attendance Comparison (Chart.js)**: Grouped bar chart comparing current attendance vs. required threshold across all subjects.
  - **Subject Performance (Chart.js)**: Status-coded horizontal bar chart ranking all saved courses.
  - Graceful fallbacks if external CDN libraries are unavailable.
- **Settings & Accessibility**:
  - Configure default attendance threshold and student display name.
  - Clear all saved browser data with confirmation.
  - Responsive desktop, tablet, and mobile drawer navigation, keyboard focus indicators, and `prefers-reduced-motion` support.

---

## Technology Stack

- **Backend**: Python 3, Flask, Python `math` module, Flask JSON API
- **Frontend**: HTML5, Jinja2 templates, CSS3, Vanilla JavaScript (ES6+)
- **Visualization**: Plotly.js (interactive 3D surface), Chart.js (2D comparison & performance charts)
- **Persistence**: Browser `localStorage`
- **Testing**: `pytest`

---

## Folder Structure

```text
ClassPulse/
├── app.py                   # Flask application and API routes
├── attendance_logic.py      # Core attendance math and input validation
├── requirements.txt         # Python dependencies
├── README.md                # Project documentation
├── templates/
│   └── index.html           # Main dashboard Jinja2 template
├── static/
│   ├── assets/
│   │   └── favicon.svg      # Vector brand icon
│   ├── css/
│   │   └── style.css        # Light-themed SaaS design system
│   └── js/
│       ├── main.js          # App shell, SPA tab router, motion, settings
│       ├── calculator.js    # Calculator form, API calls, live projections
│       ├── subjects.js      # Subject CRUD, modals, localStorage persistence
│       └── charts.js        # Plotly 3D surface & Chart.js visualizations
└── tests/
    └── test_attendance.py   # Unit and Flask API integration tests
```

---

## Prerequisites

- Python 3.10 or higher
- `pip` (Python package manager)
- Modern web browser (Chrome, Edge, Firefox, or Safari)

---

## Installation & Running Instructions

1. **Create a Python virtual environment:**

   ```bash
   python -m venv .venv
   ```

2. **Activate the virtual environment:**

   - **Windows (PowerShell):**
     ```powershell
     .\.venv\Scripts\Activate.ps1
     ```
   - **Windows (Command Prompt):**
     ```cmd
     .venv\Scripts\activate.bat
     ```
   - **macOS / Linux:**
     ```bash
     source .venv/bin/activate
     ```

3. **Install dependencies:**

   ```bash
   pip install -r requirements.txt
   ```

4. **Run the application:**

   ```bash
   python app.py
   ```

5. **Open in your browser:**

   Visit [http://127.0.0.1:5000](http://127.0.0.1:5000)

---

## Running Tests

Execute the automated unit and API test suite using `pytest`:

```bash
pytest -v
```

---

## How Attendance Calculations Work

Given `attended` ($A$), `total_conducted` ($T > 0$), and `required_percentage` ($R \in (0, 100]$):

1. **Current Attendance (%):**
   $$\text{Current \%} = \frac{A}{T} \times 100$$

2. **Maximum Additional Safe Bunks:**
   $$\text{Safe Bunks} = \max\left(0,\ \left\lfloor \frac{A \times 100}{R} - T \right\rfloor\right)$$

3. **Consecutive Classes Needed to Reach Target:**
   - If $\text{Current \%} \ge R$: `0` classes needed.
   - If $\text{Current \%} < R$ and $R = 100$: mathematically unreachable in a finite number of classes.
   - Otherwise:
     $$\text{Classes Needed} = \left\lceil \frac{R \times T - 100 \times A}{100 - R} \right\rceil$$

4. **Status Classification Rules:**
   - **CRITICAL**: Current attendance is strictly below $R$.
   - **WARNING**: Current attendance meets $R$, but is within $5\%$ above $R$ (and below $100\%$).
   - **SAFE**: Current attendance is at least $R + 5\%$, or at $100\%$.

5. **Projected Attendance (%):**
   $$\text{Projected \%} = \frac{A + P_{\text{attend}}}{T + P_{\text{attend}} + P_{\text{miss}}} \times 100$$

---

## API Endpoint Documentation

### `GET /api/health`

Returns application health status.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "service": "ClassPulse",
  "version": "1.0.0",
  "timestamp": "2026-12-10T12:00:00+00:00"
}
```

### `POST /api/calculate`

Validates attendance inputs and returns calculated metrics and projections.

**Request Body:**
```json
{
  "subject_name": "Data Structures",
  "attended": 60,
  "total_conducted": 80,
  "required_percentage": 75,
  "planned_attended": 4,
  "planned_missed": 1
}
```

**Success Response (`200 OK`):**
```json
{
  "subject_name": "Data Structures",
  "attended": 60,
  "total_conducted": 80,
  "required_percentage": 75.0,
  "current_percentage": 75.0,
  "safe_bunks": 0,
  "classes_needed": 0,
  "classes_needed_possible": true,
  "classes_needed_message": "You're already meeting your attendance requirement.",
  "status": "WARNING",
  "status_label": "Warning",
  "status_reason": "Attendance meets the requirement but is within 5% of the 75.00% threshold.",
  "margin_percentage": 0.0,
  "planned_attended": 4,
  "planned_missed": 1,
  "projected_attended": 64,
  "projected_total": 85,
  "projected_percentage": 75.29,
  "projected_meets_target": true,
  "projected_status": "WARNING",
  "projected_status_label": "Warning"
}
```

**Validation Error Response (`400 Bad Request`):**
```json
{
  "error": "Classes attended cannot exceed total classes conducted.",
  "code": "VALIDATION_ERROR"
}
```

---

## Screenshots

- *Overview Dashboard* — Add screenshot after running locally.
- *Attendance Calculator & Projection Simulator* — Add screenshot after running locally.
- *3D Attendance Projection Landscape (Plotly.js)* — Add screenshot after running locally.

---

## Future Improvements

- Export and import subject backups as JSON or CSV.
- Semester calendar integration with holiday exclusions and weighted lab/lecture sessions.
- Multi-user authentication and cloud sync with PostgreSQL/SQLite.
