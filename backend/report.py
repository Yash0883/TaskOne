from datetime import datetime


def build_report(session_id: str, filenames: list[str], extracted: list[dict],
                 analysis: dict, benchmarks: dict) -> dict:
    """
    Assemble the final structured report from all analysis stages.
    Returns a dict that the frontend renders and exports as PDF.
    """

    generated_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")

    # Collect all vendor names
    vendors = [
        d.get("vendor_name") or f["filename"]
        for d, f in zip(extracted, [{"filename": fn} for fn in filenames])
    ]
    vendors = [v for v in vendors if v]

    # Build executive summary
    total_values = analysis.get("commercial_evaluation", {}).get("total_values", [])
    best_commercial = analysis.get("commercial_evaluation", {}).get("best_commercial_offer", "N/A")
    discrepancy_count = len(analysis.get("discrepancies", []))
    optimisation_count = len(analysis.get("cost_optimisation", []))
    high_severity = sum(1 for d in analysis.get("discrepancies", []) if d.get("severity") == "high")

    return {
        "report_id": session_id,
        "generated_at": generated_at,
        "documents_analyzed": filenames,
        "vendors_identified": vendors,

        "executive_summary": {
            "total_documents": len(filenames),
            "total_vendors": len(set(vendors)),
            "best_commercial_offer": best_commercial,
            "total_discrepancies": discrepancy_count,
            "high_severity_issues": high_severity,
            "cost_optimisation_opportunities": optimisation_count,
            "overall_recommendation": analysis.get("overall_recommendation", "")
        },

        "document_extractions": [
            {
                "filename": fn,
                "document_type": doc.get("document_type", "unknown"),
                "vendor_name": doc.get("vendor_name"),
                "project_name": doc.get("project_name"),
                "document_date": doc.get("document_date"),
                "currency": doc.get("currency"),
                "total_value": doc.get("total_value"),
                "summary": doc.get("summary", ""),
                "commercial_terms": doc.get("commercial_terms", {}),
                "line_items_count": len(doc.get("line_items", [])),
                "line_items": doc.get("line_items", []),
                "key_products": doc.get("key_products", [])
            }
            for fn, doc in zip(filenames, extracted)
        ],

        "techno_commercial_analysis": {
            "vendor_comparison": analysis.get("vendor_comparison", {}),
            "technical_evaluation": analysis.get("technical_evaluation", {}),
            "commercial_evaluation": analysis.get("commercial_evaluation", {}),
        },

        "discrepancies": analysis.get("discrepancies", []),
        "cost_optimisation": analysis.get("cost_optimisation", []),

        "competitor_benchmarking": benchmarks,

        "metadata": {
            "model_used": "gemini-3.5-flash-lite",
            "search_grounding": "google_search_retrieval",
            "session_id": session_id
        }
    }
