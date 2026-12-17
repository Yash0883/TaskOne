import uuid
import os
from typing import List
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from parser import parse_file
from analyzer import (
    extract_document_data,
    calculate_financials,
    validate_extraction,
    analyze_documents,
    benchmark_competitors,
)
from report import build_report

app = FastAPI(title="Manufacturing Project Intelligence API", version="2.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

sessions: dict = {}
ALLOWED_EXTENSIONS = {".pdf", ".xlsx", ".xls", ".csv", ".docx"}
MAX_FILE_SIZE = 20 * 1024 * 1024


@app.get("/health")
def health():
    return {"status": "ok", "version": "2.1.0"}


@app.post("/analyze")
async def analyze(files: List[UploadFile] = File(...)):
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 files per request.")

    session_id = str(uuid.uuid4())
    filenames = []
    extracted_docs = []

    # Stage 1: Parse + Extract
    for upload in files:
        ext = os.path.splitext(upload.filename)[1].lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(status_code=400,
                detail=f"Unsupported: {upload.filename}. Allowed: PDF, Excel, Word, CSV.")

        raw_bytes = await upload.read()
        if len(raw_bytes) > MAX_FILE_SIZE:
            raise HTTPException(status_code=400, detail=f"{upload.filename} exceeds 20 MB.")

        try:
            raw_text = parse_file(raw_bytes, upload.filename)
        except Exception as e:
            raise HTTPException(status_code=422, detail=f"Cannot parse {upload.filename}: {e}")

        filenames.append(upload.filename)

        try:
            doc_data = extract_document_data(upload.filename, raw_text)
        except Exception as e:
            doc_data = {
                "document_type": "unknown",
                "_filename": upload.filename,
                "vendors": [],
                "boq_items": [],
                "buyer_requirements": {"exists": False, "parameters": []},
                "key_products": [],
                "document_summary": f"Extraction failed: {e}"
            }
        extracted_docs.append(doc_data)

    # Stage 2: Financial calculations (deterministic Python)
    financials_by_doc = []
    for doc in extracted_docs:
        financials_by_doc.append(calculate_financials(doc.get("vendors", [])))

    # Stage 2b: Validation
    validation_warnings = validate_extraction(extracted_docs, financials_by_doc)

    # Stage 3: AI analysis
    try:
        analysis = analyze_documents(extracted_docs, financials_by_doc)
    except Exception as e:
        analysis = {
            "vendor_comparison": {"summary": f"Analysis failed: {e}", "comparison_table": []},
            "financial_summary": [],
            "discrepancies": [],
            "cost_optimisation": [],
            "technical_evaluation": {"spec_compliance_summary": "", "technical_risks": [], "unverified_claims": []},
            "commercial_evaluation": {},
            "overall_recommendation": "Analysis could not be completed."
        }

    # Stage 4: Benchmarking
    all_products = []
    for doc in extracted_docs:
        all_products.extend(doc.get("key_products", []))
    try:
        benchmarks = benchmark_competitors(all_products, extracted_docs)
    except Exception as e:
        benchmarks = {
            "benchmarks": [],
            "overall_market_summary": "Benchmarking unavailable.",
            "data_reliability_note": str(e),
            "search_grounding_used": False
        }

    # Stage 5: Report
    report = build_report(
        session_id, filenames,
        extracted_docs, financials_by_doc,
        analysis, benchmarks, validation_warnings
    )
    sessions[session_id] = report
    return JSONResponse(content=report)


@app.get("/report/{session_id}")
def get_report(session_id: str):
    if session_id not in sessions:
        raise HTTPException(status_code=404, detail="Report not found.")
    return JSONResponse(content=sessions[session_id])
