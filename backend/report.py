from datetime import datetime


def _vendor_compliance_status(vendor: dict) -> str:
    """
    Derive an overall compliance status for a vendor from their technical_compliance list.
    Returns: 'compliant' | 'non_compliant' | 'needs_verification' | 'not_evaluated'
    """
    checks = vendor.get("technical_compliance", [])
    if not checks:
        return "not_evaluated"
    statuses = [c.get("status", "not_specified") for c in checks]
    if any(s == "non_compliant" for s in statuses):
        return "non_compliant"
    if any(s == "needs_verification" for s in statuses):
        return "needs_verification"
    if all(s == "compliant" for s in statuses):
        return "compliant"
    return "needs_verification"


def _build_vendor_compliance_map(extracted_docs: list[dict]) -> dict:
    """
    Returns {vendor_name: overall_compliance_status} across all documents.
    """
    result = {}
    for doc in extracted_docs:
        for v in doc.get("vendors", []):
            vname = v.get("vendor_name")
            if vname:
                result[vname] = _vendor_compliance_status(v)
    return result


def _derive_best_commercial(
    all_financials: list[dict],
    compliance_map: dict
) -> dict:
    """
    Determine best commercial vendor with compliance gating.

    Returns a dict with:
      - best_compliant_vendor: cheapest vendor that is compliant or needs_verification
      - cheapest_overall: cheapest vendor regardless of compliance
      - cheapest_is_non_compliant: bool
      - negotiation_opportunity: bool — cheapest is non-compliant but can be used as leverage
      - saving_if_compliant_chosen: None (non-compliant cannot produce a saving)
      - price_difference: raw arithmetic difference between the two (labelled as such, not a saving)
    """
    complete = [f for f in all_financials if f.get("total_with_gst") is not None]
    if not complete:
        return {
            "best_compliant_vendor": None,
            "cheapest_overall": None,
            "cheapest_is_non_compliant": False,
            "negotiation_opportunity": False,
            "price_difference": None,
            "price_difference_note": None,
        }

    sorted_by_price = sorted(complete, key=lambda f: f["total_with_gst"])
    cheapest_overall = sorted_by_price[0]["vendor_name"]
    cheapest_price   = sorted_by_price[0]["total_with_gst"]

    # Find cheapest vendor that is NOT non_compliant
    best_compliant = None
    best_compliant_price = None
    for f in sorted_by_price:
        status = compliance_map.get(f["vendor_name"], "not_evaluated")
        if status != "non_compliant":
            best_compliant = f["vendor_name"]
            best_compliant_price = f["total_with_gst"]
            break

    cheapest_is_nc = compliance_map.get(cheapest_overall, "not_evaluated") == "non_compliant"

    # Price difference is a pure arithmetic fact — only called a "saving" if both vendors are compliant
    price_diff = None
    price_diff_note = None
    if len(sorted_by_price) >= 2:
        highest_price = sorted_by_price[-1]["total_with_gst"]
        price_diff = round(highest_price - cheapest_price, 2)

        if cheapest_is_nc:
            price_diff_note = (
                f"Price difference between {sorted_by_price[-1]['vendor_name']} "
                f"(₹{highest_price:,.0f}) and {cheapest_overall} "
                f"(₹{cheapest_price:,.0f}) is ₹{price_diff:,.0f}. "
                f"This is NOT a procurement saving — {cheapest_overall} is technically non-compliant. "
                f"Use as commercial negotiation leverage with {best_compliant or sorted_by_price[-1]['vendor_name']}."
            )
        else:
            price_diff_note = (
                f"Selecting {cheapest_overall} over {sorted_by_price[-1]['vendor_name']} "
                f"saves ₹{price_diff:,.0f} (₹{highest_price:,.0f} − ₹{cheapest_price:,.0f} incl. GST)."
            )

    return {
        "best_compliant_vendor": best_compliant,
        "cheapest_overall": cheapest_overall,
        "cheapest_overall_price": cheapest_price,
        "cheapest_is_non_compliant": cheapest_is_nc,
        "negotiation_opportunity": cheapest_is_nc and best_compliant is not None,
        "price_difference": price_diff,
        "price_difference_note": price_diff_note,
    }


def build_report(
    session_id: str,
    filenames: list[str],
    extracted_docs: list[dict],
    financials_by_doc: list[list[dict]],
    analysis: dict,
    benchmarks: dict,
    validation_warnings: list[dict]
) -> dict:
    generated_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")

    # All vendor names in order
    all_vendors = []
    for doc in extracted_docs:
        for v in doc.get("vendors", []):
            vname = v.get("vendor_name")
            if vname:
                all_vendors.append(vname)

    # Compliance map derived from extraction (not AI analysis)
    compliance_map = _build_vendor_compliance_map(extracted_docs)

    # Flatten financials
    all_financials = [f for fl in financials_by_doc for f in fl]

    # Compliance-aware commercial verdict
    commercial = _derive_best_commercial(all_financials, compliance_map)

    # Merge validation warnings into discrepancies
    discrepancies = list(analysis.get("discrepancies", []))
    for w in validation_warnings:
        already = any(
            d.get("type") == w["type"] and
            w.get("vendor") in (d.get("affected_vendors") or [])
            for d in discrepancies
        )
        if not already:
            discrepancies.append({
                "type": w["type"],
                "severity": w["severity"],
                "title": w.get("message", "Validation warning"),
                "description": w.get("message", ""),
                "affected_vendors": [w["vendor"]] if w.get("vendor") else [],
                "affected_items": [w.get("item", "")],
                "evidence": "",
                "recommendation": "Obtain clarification from vendor before award."
            })

    optimisation = analysis.get("cost_optimisation", [])
    high_severity = sum(1 for d in discrepancies if d.get("severity") == "high")

    return {
        "report_id": session_id,
        "generated_at": generated_at,
        "documents_analyzed": filenames,
        "vendors_identified": list(dict.fromkeys(all_vendors)),

        "executive_summary": {
            "total_documents": len(filenames),
            "total_vendors": len(set(all_vendors)),
            # Only the compliant vendor is called "best" — non-compliant cheapest is never promoted here
            "recommended_vendor": commercial["best_compliant_vendor"],
            "cheapest_vendor": commercial["cheapest_overall"],
            "cheapest_is_non_compliant": commercial["cheapest_is_non_compliant"],
            "negotiation_opportunity": commercial["negotiation_opportunity"],
            "price_difference": commercial["price_difference"],
            "price_difference_note": commercial["price_difference_note"],
            "total_discrepancies": len(discrepancies),
            "high_severity_issues": high_severity,
            "cost_optimisation_opportunities": len(optimisation),
            "overall_recommendation": analysis.get("overall_recommendation", ""),
            "vendor_compliance": compliance_map,
        },

        "document_extractions": [
            {
                "filename": fn,
                "document_type": doc.get("document_type", "unknown"),
                "project_name": doc.get("project_name"),
                "document_date": doc.get("document_date"),
                "currency": doc.get("currency"),
                "document_summary": doc.get("document_summary", ""),
                "buyer_requirements": doc.get("buyer_requirements", {}),
                "boq_items": doc.get("boq_items", []),
                "vendors": doc.get("vendors", []),
                "key_products": doc.get("key_products", []),
            }
            for fn, doc in zip(filenames, extracted_docs)
        ],

        "financial_calculations": [
            {
                "filename": fn,
                "currency": doc.get("currency", "INR"),
                "vendor_financials": fin_list
            }
            for fn, doc, fin_list in zip(filenames, extracted_docs, financials_by_doc)
        ],

        "techno_commercial_analysis": {
            "vendor_comparison": analysis.get("vendor_comparison", {}),
            "financial_summary": analysis.get("financial_summary", []),
            "technical_evaluation": analysis.get("technical_evaluation", {}),
            "commercial_evaluation": analysis.get("commercial_evaluation", {}),
            # Pass through the compliance-aware commercial verdict for the frontend
            "commercial_verdict": commercial,
            "vendor_compliance": compliance_map,
        },

        "discrepancies": discrepancies,
        "cost_optimisation": optimisation,
        "competitor_benchmarking": benchmarks,
        "validation_warnings": validation_warnings,

        "metadata": {
            "model_used": "gemini-3.5-flash-lite",
            "search_grounding": benchmarks.get("search_grounding_used", False),
            "session_id": session_id,
            "version": "2.1.0"
        }
    }
