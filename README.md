# Manufacturing Project Intelligence Platform

AI-powered techno-commercial evaluation for vendor quotations, BOQs, and technical specifications.

## What it does

1. **Document Parsing** — Upload PDF, Excel (.xlsx/.xls/.csv), or Word (.docx) files
2. **AI Extraction** — Gemini 2.0 Flash extracts vendors, line items, pricing, specs, and commercial terms
3. **Techno-Commercial Analysis** — Side-by-side vendor comparison, spec compliance, discrepancy detection
4. **Cost Optimisation** — Identifies opportunities to reduce project cost
5. **Competitor Benchmarking** — Live market intelligence via Google Search grounding
6. **Report Export** — View in-browser, download as PDF

## Setup

### 1. Add your Gemini API key
```bash
# Edit backend/.env
GEMINI_API_KEY=your_actual_key_here
```
Get a key at https://aistudio.google.com/app/apikey

### 2. Start the platform
```bash
./start.sh
```

This starts:
- Backend (FastAPI) → http://localhost:8000
- Frontend (React/Vite) → http://localhost:5173

Open http://localhost:5173 in your browser.

## Manual start (if needed)

**Backend:**
```bash
cd backend
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm run dev
```

## Stack

| Layer | Tech |
|-------|------|
| Backend | FastAPI (Python) |
| AI Model | Gemini 2.0 Flash |
| Web Search | Google Search grounding (built-in) |
| PDF parsing | pdfplumber |
| Excel parsing | pandas + openpyxl |
| Word parsing | python-docx |
| Frontend | React + Vite |
| PDF export | jsPDF + html2canvas |

## File structure

```
TaskOne/
├── backend/
│   ├── main.py        # FastAPI routes
│   ├── parser.py      # Document parsing (PDF/Excel/Word)
│   ├── analyzer.py    # Gemini extraction + analysis + benchmarking
│   ├── report.py      # Report assembly
│   └── .env           # GEMINI_API_KEY (create this)
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   └── components/
│   │       ├── UploadZone.jsx      # File upload
│   │       ├── ProcessingScreen.jsx # Progress view
│   │       └── ReportView.jsx       # Full report with tabs
│   └── vite.config.js
└── start.sh
```
