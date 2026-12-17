import uuid
import os
import json
from typing import List
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from parser import parse_file
from analyzer import extract_document_data, analyze_documents, benchmark_competitors
from report import build_report

app = FastAPI(title="Manufacturing Project Intelligence API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store: { session_id: report_dict }
sessions: dict = {}

ALLOWED_EXTENSIONS = {".pdf", ".xlsx", ".xls", ".csv", ".docx"}
MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB


@app.get("/health")
def health():
    return {"status": "ok", "service": "Manufacturing Project Intelligence API"}


@app.post("/analyze")
async def analyze(files: List[UploadFile] = File(...)):
    """
    Main endpoint. Accepts 1–10 uploaded documents.
    Runs extraction → analysis → competitor benchmarking → report assembly.
    Returns the full structured report as JSON.
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 files per request.")

    session_id = str(uuid.uuid4())
    filenames = []
    extracted_docs = []

    # ── Stage 1: Parse all uploaded files ──────────────────────────────────
    for upload in files:
        ext = os.path.splitext(upload.filename)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file: {upload.filename}. Allowed: PDF, Excel, Word, CSV."
            )

        raw_bytes = await upload.read()
        if len(raw_bytes) > MAX_FILE_SIZE:
            raise HTTPException(
                status_code=400,
                detail=f"File {upload.filename} exceeds 20 MB limit."
            )

        try:
            raw_text = parse_file(raw_bytes, upload.filename)
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"Could not parse {upload.filename}: {str(e)}")

        filenames.append(upload.filename)

        # ── Stage 2: Gemini extraction per document ─────────────────────────
        try:
            doc_data = extract_document_data(upload.filename, raw_text)
        except Exception as e:
            doc_data = {
                "document_type": "unknown",
                "vendor_name": upload.filename,
                "line_items": [],
                "key_products": [],
                "summary": f"Extraction failed: {str(e)}"
            }

        extracted_docs.append(doc_data)

    # ── Stage 3: Cross-document analysis ───────────────────────────────────
    try:
        analysis = analyze_documents(extracted_docs)
    except Exception as e:
        analysis = {
            "vendor_comparison": {"summary": f"Analysis failed: {str(e)}", "comparison_table": []},
            "discrepancies": [],
            "cost_optimisation": [],
            "technical_evaluation": {},
            "commercial_evaluation": {"total_values": []},
            "overall_recommendation": "Analysis could not be completed."
        }

    # ── Stage 4: Competitor benchmarking (with Gemini search grounding) ────
    all_products = []
    for doc in extracted_docs:
        all_products.extend(doc.get("key_products", []))

    try:
        benchmarks = benchmark_competitors(all_products, extracted_docs)
    except Exception as e:
        benchmarks = {
            "benchmarks": [],
            "overall_market_summary": "Benchmarking unavailable.",
            "search_note": str(e)
        }

    # ── Stage 5: Assemble final report ─────────────────────────────────────
    report = build_report(session_id, filenames, extracted_docs, analysis, benchmarks)
    sessions[session_id] = report

    return JSONResponse(content=report)


@app.get("/report/{session_id}")
def get_report(session_id: str):
    """Retrieve a previously generated report by session ID."""
    if session_id not in sessions:
        raise HTTPException(status_code=404, detail="Report not found.")
    return JSONResponse(content=sessions[session_id])
