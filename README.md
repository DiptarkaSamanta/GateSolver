# GATE CS Study Sanctuary (`GateSolver`)

A calm, distraction-free, responsive web application for practicing **GATE Computer Science & Information Technology (CS)** Previous Year Questions (2021–2026), built with **pure HTML, CSS, Vanilla JavaScript, and Python** (no Node.js or build tools required).

## Features

- **Year-Wise Question Papers & Official Answer Keys (2021–2026)**:
  - **2022–2026 (CS, CS-1, CS-2)**: 65 individual question cards per paper with crisp cropped PNGs (preserving math formulas, diagrams, C code, and visual options) and official MCQ/MSQ/NAT/MTA answer keys.
  - **2021 CS (Scanned)**: 91 scanned pages paired with the 6 official answer key sheets.
- **Answer Visibility Control**:
  - **Master "Answers" Switch** in the top bar to reveal or hide all answers at once.
  - **Per-question "Show Solution & AI"** button to practice first and reveal answers individually.
  - Interactive MCQ, MSQ, and NAT self-check with live score tracking (`localStorage`) and a one-click **Reset** button.
- **In-Page AI Solver + External Search & Trusted Links**:
  - **Solve Right Here (AI)**: Supports **Google Gemini** (`gemini-3.8-flash` / `gemini-2.5-flash` with vision), **OpenAI ChatGPT** (`gpt-4o-mini` with vision), and **Local Ollama** (offline, no API key).
  - **External Quick Links**: One-click pre-filled links for Gemini, Claude, ChatGPT, Google Search, YouTube Solutions, GATE Overflow, GeeksforGeeks, and Testbook.
  - **Personal Study Notes**: Auto-saved per question in `localStorage`.
- **Calm Study Ambience & Focus Tools**:
  - **3 Themes**: *Warm Paper*, *Calm Sepia*, and *Midnight Focus*.
  - **Reading Mode** (`R` shortcut, `Esc` to exit) for distraction-free study.
  - **Built-in Offline Focus Soundscapes**: *Soft Rain*, *Warm Lo-Fi Pad*, *Quiet Library*, and *40Hz Focus Wave* (Web Audio API), plus optional YouTube Study Radio embeds and a **Pomodoro Timer**.
  - **Mobile & Laptop Responsive**: Collapsible question palette drawer and sticky bottom navigation on mobile.

## Quick Start (Windows)

1. Double-click **`start_study.bat`** (starts `python -m http.server 8765` and opens `http://localhost:8765` in your browser), **or**
2. Run manually:
   ```bash
   python -m http.server 8765
   ```
   Then open `http://localhost:8765`.

## Rebuilding Question Data from PDFs

If you add new GATE question paper PDFs to `Question papers/` and answer keys to `Answer Keys/`, update `PAPERS` in `build_data.py` and run:

```bash
pip install pymupdf pillow
python build_data.py
```

## Project Structure

- `index.html` — Main responsive layout and modals
- `styles.css` — Themes (*Paper*, *Sepia*, *Midnight Focus*), Reading Mode, and responsive rules
- `app.js` — Question viewer, filters, scoring, Web Audio soundscapes, Pomodoro, and In-Page AI Solver
- `build_data.py` — Python + PyMuPDF script to extract questions, cropped images, and answer keys
- `data/papers.js` — Extracted question & answer key dataset
- `assets/questions/` — Cropped PNGs for all extracted questions
- `start_study.bat` — One-click Windows launcher
