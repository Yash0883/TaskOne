import os
import json
import re
from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

_client = None
MODEL = "gemini-3.5-flash-lite"


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        _client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
    return _client


def _clean_json(text: str) -> str:
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    start = -1
    for i, ch in enumerate(text):
        if ch in ('{', '['):
            start = i
            break
    if start == -1:
        return text.strip()
    end = len(text) - 1
    while end > start and text[end] not in ('}', ']'):
        end -= 1
    return text[start:end + 1]


def _generate(prompt: str, use_search: bool = False) -> str:
    client = _get_client()
    if use_search:
        config = types.GenerateContentConfig(
            tools=[types.Tool(google_search=types.GoogleSearch())],
            temperature=0.1
        )
    else:
        config = types.GenerateContentConfig(temperature=0.1)
    response = client.models.generate_content(
        model=MODEL, contents=prompt, config=config
    )
    return response.text


# ─────────────────────────────────────────────────────────────────────────────
# STAGE 1 — EXTRACTION
# Key design decisions:
#   1. No hardcoded vendor naming — "Vendor A", "Dealer A", "Supplier 1" all work
#   2. Per-unit pricing ambiguity (per/Wp, per/tonne, per/set) is flagged explicitly
#   3. Pricing ambiguity flows through to financials as "cannot_calculate" flag
#   4. BOQ coverage is mandatory for every item × every vendor
#   5. Compliance is evidence-based, not assumption-based
# ─────────────────────────────────────────────────────────────────────────────

EXTRACTION_PROMPT = """You are a procurement data extraction engine. Read every line of the document below carefully.

FILE: "{filename}"
DOCUMENT TEXT:
---
{raw_text}
---

VENDOR NAMING: Vendors/suppliers/dealers/contractors may be labelled as:
"Vendor A", "Supplier 1", "Dealer A", "Firm A", company names, or any other convention.
Extract ALL of them regardless of naming convention.

PRICE EXTRACTION RULES (read carefully):
1. "INR 78,000 each" with qty 24  → unit_price=78000, quantity=24, total_price=1872000, pricing_basis="per_unit"
2. "INR 92/kg" with qty 20000 kg  → unit_price=92, quantity=20000, pricing_basis="per_kg"
3. "INR 14.80/Wp" with 910 modules at 575Wp → unit_price=14.80, pricing_basis="per_Wp",
   pricing_note="Total = 910 modules × 575 Wp × 14.80 = INR 7,862,200 — requires Wp per module to calculate"
4. "INR 68,000/tonne" with qty in sheets → unit_price=68000, pricing_basis="per_tonne",
   pricing_note="Qty is in sheets; weight per sheet needed to calculate total — flag as unit_mismatch"
5. "INR 2,45,000 per set" with 3 sets    → unit_price=245000, quantity=3, pricing_basis="per_set"
6. "INR 94,500 each; INR 1,500 discount" → unit_price=93000 (net after discount), pricing_basis="per_unit",
   pricing_note="Quoted INR 94,500 less INR 1,500 discount = INR 93,000 net"
7. "included" charges → amount=0, included=true
8. "extra" charges    → amount=<number if stated>, included=false
9. "18% extra"        → gst_percentage=18, gst_included_in_price=false
10. If unit of pricing ≠ unit of BOQ quantity (e.g. price/tonne but qty in sheets),
    set pricing_basis="per_tonne", quantity=null, total_price=null, unit_mismatch=true,
    and explain in pricing_note what is needed to calculate the total.

BOQ COVERAGE RULES:
- boq_coverage must have ONE entry for EVERY BOQ item for EVERY vendor — never skip items.
- status values: "quoted" | "price_missing" | "not_quoted" | "scope_unclear" | "unit_mismatch"

COMPLIANCE RULES:
- Compare every buyer requirement against each vendor's offer.
- status values: "compliant" | "non_compliant" | "not_specified" | "needs_verification"
- "compliant" ONLY if vendor explicitly meets or exceeds the requirement.
- "non_compliant" if vendor value is below requirement or deviates.
- "not_specified" if vendor does not mention this parameter at all.
- "needs_verification" if partial evidence exists (e.g. "equivalent" grade without proof).
- Missing commercial pricing is NEVER a technical non-compliance — classify separately.

Return ONLY valid JSON, no markdown:
{{
  "document_type": "comparative_bid | vendor_quotation | bill_of_quantities | mixed | unknown",
  "project_name": "text or null",
  "document_date": "text or null",
  "currency": "INR | USD | EUR | null",
  "buyer_requirements": {{
    "exists": true,
    "parameters": [
      {{"parameter": "name", "requirement": "exact required value", "source_text": "verbatim"}}
    ]
  }},
  "boq_items": [
    {{"item_no": "1", "description": "exact description", "quantity": 24, "unit": "modules|kg|sets|sheets|Wp|nos|lot|job", "source_text": "verbatim"}}
  ],
  "vendors": [
    {{
      "vendor_name": "exact name from document",
      "line_items": [
        {{
          "boq_ref": "matching BOQ item description",
          "description": "item description",
          "quantity": 24,
          "unit": "unit as stated",
          "unit_price": 78000,
          "pricing_basis": "per_unit | per_kg | per_Wp | per_tonne | per_set | per_lot | lumpsum | null",
          "total_price": 1872000,
          "unit_mismatch": false,
          "pricing_note": "null or explanation when total cannot be directly calculated",
          "technical_specs": "exact spec or null",
          "make_or_brand": "exact make or null",
          "source_text": "verbatim price line from document"
        }}
      ],
      "boq_coverage": [
        {{"boq_item": "exact BOQ description", "status": "quoted|price_missing|not_quoted|scope_unclear|unit_mismatch", "note": "brief explanation"}}
      ],
      "additional_charges": {{
        "installation": <number or null>,
        "installation_included": true | false | null,
        "installation_source": "verbatim or null",
        "freight": <number or null>,
        "freight_included": true | false | null,
        "freight_source": "verbatim or null",
        "other_charges": [
          {{"name": "charge name", "amount": <number or null>, "included": true|false|null, "source": "verbatim"}}
        ]
      }},
      "tax": {{
        "gst_percentage": <number or null>,
        "gst_included_in_price": false,
        "tax_source": "verbatim or null"
      }},
      "subtotal_pretax": <extracted total if document states one, else null>,
      "total_with_tax": <extracted grand total if document states one, else null>,
      "total_source": "verbatim or null",
      "commercial_terms": {{
        "payment_terms": "exact text or null",
        "delivery_terms": "exact text or null",
        "warranty": "exact text or null",
        "validity": "exact text or null"
      }},
      "technical_compliance": [
        {{
          "parameter": "parameter name",
          "requirement": "exact required value",
          "offered": "exact offered value",
          "status": "compliant | non_compliant | not_specified | needs_verification",
          "reason": "one-sentence reason for this status",
          "source_text": "verbatim line proving offered value"
        }}
      ],
      "technical_summary": "2-3 factual sentences about this vendor's offer"
    }}
  ],
  "key_products": ["main product/equipment categories"],
  "document_summary": "2-3 factual sentences"
}}"""


def extract_document_data(filename: str, raw_text: str) -> dict:
    prompt = EXTRACTION_PROMPT.format(filename=filename, raw_text=raw_text[:16000])
    raw = _clean_json(_generate(prompt, use_search=False))
    try:
        result = json.loads(raw)
        result["_filename"] = filename
        return result
    except json.JSONDecodeError:
        return {
            "document_type": "unknown",
            "_filename": filename,
            "vendors": [],
            "boq_items": [],
            "buyer_requirements": {"exists": False, "parameters": []},
            "key_products": [],
            "document_summary": f"Extraction parse error. Raw: {raw[:200]}",
            "parse_error": True
        }


# ─────────────────────────────────────────────────────────────────────────────
# STAGE 1b — DETERMINISTIC FINANCIAL CALCULATIONS
# Handles:
#   - Standard per-unit pricing
#   - Per-kg pricing
#   - Per-set pricing
#   - Per-Wp pricing (solar) → requires Wp/module in specs
#   - Per-tonne with sheet quantities → flags as unit_mismatch, cannot calculate
#   - Discount handling
# ─────────────────────────────────────────────────────────────────────────────

def _to_float(val) -> float | None:
    if val is None:
        return None
    try:
        return float(str(val).replace(",", "").strip())
    except (ValueError, TypeError):
        return None


def _calc_line_total(item: dict) -> tuple[float | None, str | None]:
    """
    Calculate line total from a line item.
    Returns (total, note_if_cannot_calculate).
    """
    # Already have total
    if item.get("total_price") is not None:
        t = _to_float(item["total_price"])
        if t is not None:
            return t, None

    # Unit mismatch — cannot calculate safely
    if item.get("unit_mismatch"):
        return None, item.get("pricing_note") or "Unit mismatch: BOQ quantity and pricing unit differ"

    basis  = item.get("pricing_basis", "per_unit")
    qty    = _to_float(item.get("quantity"))
    up     = _to_float(item.get("unit_price"))

    if up is None:
        return None, "Unit price not stated"

    # Per-Wp solar pricing: total = qty_modules × wp_per_module × price_per_wp
    if basis == "per_Wp":
        # Try to extract Wp from technical_specs e.g. "575Wp" or "550Wp"
        specs = item.get("technical_specs", "") or ""
        wp_match = re.search(r'(\d+)\s*[Ww]p', specs)
        if wp_match and qty is not None:
            wp_per_module = float(wp_match.group(1))
            total = qty * wp_per_module * up
            item["_wp_per_module"] = wp_per_module
            item["_calculation"] = f"{qty} modules × {wp_per_module}Wp × INR {up}/Wp = INR {total:,.2f}"
            return total, None
        # Wp not in specs — look in boq_ref or description
        all_text = (item.get("description", "") or "") + " " + (item.get("boq_ref", "") or "")
        wp_match2 = re.search(r'>=?\s*(\d+)\s*[Ww]p', all_text)
        if wp_match2 and qty is not None:
            wp_per_module = float(wp_match2.group(1))
            total = qty * wp_per_module * up
            item["_wp_per_module"] = wp_per_module
            item["_calculation"] = f"{qty} modules × {wp_per_module}Wp (min spec) × INR {up}/Wp = INR {total:,.2f}"
            return total, None
        return None, f"Per-Wp pricing: need Wp/module to calculate. price={up}/Wp qty={qty} modules"

    # Per-tonne but quantity in sheets — cannot calculate without sheet weight
    if basis == "per_tonne" and item.get("unit_mismatch"):
        return None, item.get("pricing_note") or "Per-tonne rate but BOQ quantity in sheets; sheet weight required"

    # Standard: quantity × unit_price
    if qty is not None:
        total = qty * up
        item["_calculation"] = f"{qty} × INR {up} = INR {total:,.2f}"
        return total, None

    return None, "Quantity not stated"


def calculate_financials(vendors: list[dict]) -> list[dict]:
    results = []
    for v in vendors:
        name    = v.get("vendor_name", "Unknown")
        items   = v.get("line_items", [])
        charges = v.get("additional_charges", {})
        tax     = v.get("tax", {})

        # --- Line items ---
        line_total     = 0.0
        line_complete  = True
        calc_notes     = []

        for item in items:
            total, note = _calc_line_total(item)
            if total is not None:
                line_total += total
            else:
                # Only mark incomplete if the item was expected to have a price
                # (i.e. not a 'lot' or 'job' ancillary where price is unknown by design)
                unit = (item.get("unit") or "").lower()
                basis = (item.get("pricing_basis") or "")
                desc  = (item.get("description") or "").lower()
                is_ancillary = unit in ("lot", "job", "set") and item.get("unit_price") is None
                if not is_ancillary:
                    line_complete = False
                    calc_notes.append(note or f"price missing: {item.get('description','?')[:40]}")

        # --- Installation ---
        inst_inc = charges.get("installation_included")
        inst_amt = _to_float(charges.get("installation"))
        if inst_inc is True:
            inst_cost = 0.0
        elif inst_amt is not None:
            inst_cost = inst_amt
        else:
            inst_cost = None

        # --- Freight ---
        frt_inc = charges.get("freight_included")
        frt_amt = _to_float(charges.get("freight"))
        if frt_inc is True:
            frt_cost = 0.0
        elif frt_amt is not None:
            frt_cost = frt_amt
        else:
            frt_cost = None

        # --- Other charges ---
        other_total = 0.0
        for oc in charges.get("other_charges", []):
            if oc.get("included") is True:
                pass  # 0
            elif oc.get("amount") is not None:
                a = _to_float(oc["amount"])
                if a is not None:
                    other_total += a

        # --- Subtotal ---
        missing = list(calc_notes)
        subtotal          = line_total if line_complete else None
        subtotal_complete = line_complete

        if subtotal is not None:
            if inst_cost is not None:
                subtotal += inst_cost
            else:
                subtotal_complete = False
                missing.append("installation cost not specified")
            if frt_cost is not None:
                subtotal += frt_cost
            else:
                subtotal_complete = False
                missing.append("freight cost not specified")
            if other_total:
                subtotal += other_total

        # --- GST ---
        gst_pct      = _to_float(tax.get("gst_percentage"))
        gst_included = tax.get("gst_included_in_price", False)
        gst_amount   = None
        total_with_gst = None

        if subtotal is not None and gst_pct is not None and not gst_included:
            gst_amount     = round(subtotal * gst_pct / 100, 2)
            total_with_gst = round(subtotal + gst_amount, 2)
        elif subtotal is not None and gst_included:
            total_with_gst = subtotal
            gst_amount     = 0.0
        elif subtotal is not None:
            missing.append("GST rate not specified — total excludes tax")
            total_with_gst = subtotal  # show pre-tax as best available

        total_complete = subtotal_complete and gst_pct is not None

        results.append({
            "vendor_name":               name,
            "line_items_total":          round(line_total, 2) if line_complete else None,
            "line_items_total_complete": line_complete,
            "installation_cost":         inst_cost,
            "installation_included":     inst_inc,
            "freight_cost":              frt_cost,
            "freight_included":          frt_inc,
            "other_charges_total":       other_total if other_total else None,
            "subtotal_pretax":           round(subtotal, 2) if subtotal is not None else None,
            "subtotal_complete":         subtotal_complete,
            "gst_percentage":            gst_pct,
            "gst_included_in_price":     gst_included,
            "gst_amount":                gst_amount,
            "total_with_gst":            total_with_gst,
            "total_complete":            total_complete,
            "incomplete_reason":         "; ".join(missing) if missing else "",
            "gst_note":                  "Pre-tax total shown — GST rate not extracted" if (subtotal is not None and gst_pct is None) else None,
        })

    return results


# ─────────────────────────────────────────────────────────────────────────────
# STAGE 1c — PRE-ANALYSIS VALIDATION
# ─────────────────────────────────────────────────────────────────────────────

def validate_extraction(docs: list[dict], financials_by_doc: list[list[dict]]) -> list[dict]:
    warnings = []
    for doc_idx, doc in enumerate(docs):
        fname    = doc.get("_filename", f"doc_{doc_idx}")
        fin_list = financials_by_doc[doc_idx] if doc_idx < len(financials_by_doc) else []

        boq_items = doc.get("boq_items", [])
        for vendor in doc.get("vendors", []):
            vname    = vendor.get("vendor_name", "Unknown")
            coverage = {c["boq_item"]: c["status"] for c in vendor.get("boq_coverage", [])}

            for boq in boq_items:
                desc   = boq.get("description", "")
                status = coverage.get(desc, "not_checked")
                if status in ("price_missing", "not_quoted", "scope_unclear", "unit_mismatch"):
                    warnings.append({
                        "type": "missing_boq_item",
                        "severity": "high",
                        "file": fname,
                        "vendor": vname,
                        "item": desc,
                        "status": status,
                        "message": f"{vname}: '{desc}' — {status.replace('_', ' ')}"
                    })

            # Unit mismatch warnings from line items
            for item in vendor.get("line_items", []):
                if item.get("unit_mismatch"):
                    warnings.append({
                        "type": "unit_mismatch",
                        "severity": "medium",
                        "file": fname,
                        "vendor": vname,
                        "item": item.get("description", ""),
                        "status": "unit_mismatch",
                        "message": f"{vname}: {item.get('description', '')} — {item.get('pricing_note', 'unit mismatch')}"
                    })

        for fin in fin_list:
            if not fin.get("total_complete") and fin.get("incomplete_reason"):
                warnings.append({
                    "type": "incomplete_financials",
                    "severity": "medium",
                    "file": fname,
                    "vendor": fin["vendor_name"],
                    "message": f"Incomplete total for {fin['vendor_name']}: {fin.get('incomplete_reason', '')}"
                })

    return warnings


# ─────────────────────────────────────────────────────────────────────────────
# STAGE 2 — AI CROSS-DOCUMENT ANALYSIS
# ─────────────────────────────────────────────────────────────────────────────

def analyze_documents(all_docs: list[dict], financials_by_doc: list[list[dict]]) -> dict:
    vendor_records = []
    for doc_idx, doc in enumerate(all_docs):
        fin_list = financials_by_doc[doc_idx] if doc_idx < len(financials_by_doc) else []
        fin_map  = {f["vendor_name"]: f for f in fin_list}
        for v in doc.get("vendors", []):
            vname = v.get("vendor_name", f"Vendor_{doc_idx}")
            vendor_records.append({
                "vendor_name":          vname,
                "file":                 doc.get("_filename", ""),
                "line_items":           v.get("line_items", []),
                "boq_coverage":         v.get("boq_coverage", []),
                "additional_charges":   v.get("additional_charges", {}),
                "tax":                  v.get("tax", {}),
                "commercial_terms":     v.get("commercial_terms", {}),
                "technical_compliance": v.get("technical_compliance", []),
                "technical_summary":    v.get("technical_summary", ""),
                "calculated_financials":fin_map.get(vname, {})
            })

    boq_items  = []
    buyer_reqs = []
    for doc in all_docs:
        boq_items.extend(doc.get("boq_items", []))
        buyer_reqs.extend(doc.get("buyer_requirements", {}).get("parameters", []))

    payload = json.dumps({
        "buyer_requirements": buyer_reqs,
        "boq_items": boq_items,
        "vendors": vendor_records
    }, indent=2)[:15000]

    prompt = f"""You are a senior techno-commercial evaluation expert.

EXTRACTED AND CALCULATED DATA:
{payload}

RULES:
1. Use ONLY data in the payload. Never invent prices, specs, or inclusions.
2. Use calculated_financials totals directly — do not recalculate.
3. Compliance statuses: compliant | non_compliant | not_specified | needs_verification
4. Missing pricing ≠ technical non-compliance — classify separately.
5. One discrepancy entry per issue. Each must cite evidence.
6. Savings: only claim a saving when BOTH vendors are compliant. Otherwise label as price_difference.
7. If totals are pre-tax only (GST not extracted), label them as pre-tax in financial_summary.

Return ONLY valid JSON:
{{
  "vendor_comparison": {{
    "summary": "factual narrative from data only",
    "comparison_table": [
      {{
        "item_description": "item",
        "vendors": [
          {{
            "vendor_name": "name",
            "quantity": 24,
            "unit": "modules",
            "unit_price": 78000,
            "pricing_basis": "per_unit",
            "total_price": 1872000,
            "technical_spec": "spec",
            "make_brand": null,
            "compliance": "compliant",
            "compliance_reason": "why"
          }}
        ],
        "lowest_price_vendor": "name or null",
        "recommended_vendor": "name or null",
        "recommendation_reason": "reason"
      }}
    ]
  }},
  "financial_summary": [
    {{
      "vendor_name": "name",
      "line_items_total": 1872000,
      "installation": 35000,
      "installation_note": "INR 35,000 extra",
      "freight": 0,
      "freight_note": "Included",
      "subtotal_pretax": 1907000,
      "gst_percentage": 18,
      "gst_amount": 343260,
      "total_with_gst": 2250260,
      "total_is_complete": true,
      "incomplete_items": [],
      "savings_vs_highest": null,
      "savings_calculation": "shown only when both vendors are compliant"
    }}
  ],
  "discrepancies": [
    {{
      "type": "spec_mismatch | price_anomaly | missing_item | unit_mismatch | scope_gap | commercial_deviation | unverified_claim",
      "severity": "high | medium | low",
      "title": "short title",
      "description": "precise description citing source data",
      "affected_vendors": ["names"],
      "affected_items": ["items"],
      "requirement": "required value",
      "offered": "offered value",
      "evidence": "exact text from document",
      "recommendation": "specific action"
    }}
  ],
  "cost_optimisation": [
    {{
      "opportunity": "evidence-based opportunity",
      "potential_saving": "amount with arithmetic, or qualitative",
      "action": "action",
      "based_on": "which data"
    }}
  ],
  "technical_evaluation": {{
    "spec_compliance_summary": "per-vendor summary from evidence only",
    "technical_risks": ["risks with evidence"],
    "unverified_claims": ["claims needing verification"]
  }},
  "commercial_evaluation": {{
    "payment_terms_comparison": "per vendor",
    "delivery_comparison": "per vendor",
    "warranty_comparison": "per vendor"
  }},
  "overall_recommendation": "2-3 sentences citing specific numbers and evidence"
}}"""

    raw = _clean_json(_generate(prompt, use_search=False))
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {
            "vendor_comparison": {"summary": "Analysis parse failed.", "comparison_table": []},
            "financial_summary": [],
            "discrepancies": [],
            "cost_optimisation": [],
            "technical_evaluation": {"spec_compliance_summary": "", "technical_risks": [], "unverified_claims": []},
            "commercial_evaluation": {},
            "overall_recommendation": f"Parse error: {raw[:300]}"
        }


# ─────────────────────────────────────────────────────────────────────────────
# STAGE 3 — COMPETITOR BENCHMARKING
# ─────────────────────────────────────────────────────────────────────────────

def benchmark_competitors(key_products: list[str], all_docs: list[dict]) -> dict:
    all_products = set(key_products)
    for doc in all_docs:
        for p in doc.get("key_products", []):
            all_products.add(p)
    products_str = ", ".join(list(all_products)[:12])

    quoted_prices = []
    for doc in all_docs:
        for v in doc.get("vendors", []):
            vname = v.get("vendor_name")
            for item in v.get("line_items", []):
                if item.get("unit_price"):
                    basis = item.get("pricing_basis", "per_unit")
                    quoted_prices.append(
                        f"{vname}: {item.get('description')} @ INR {item.get('unit_price')} {basis}"
                    )
    prices_str = "; ".join(quoted_prices[:8]) if quoted_prices else "see documents"

    prompt = f"""You are a procurement market intelligence analyst with live web search access.

Products to benchmark: {products_str}
Actual quoted prices: {prices_str}

Search the web for current Indian market prices. For each product:
1. Find actual price ranges in INR with date
2. Find real supplier names with their website domains
3. Compare against the specific quoted prices above using the same pricing basis (per unit, per kg, per Wp, etc.)
4. Note equivalent specifications for the comparison to be valid

RULES:
- Only include supplier names found in search. Mark training-data-only with "(training data)"
- Include "as of Month Year" for every price
- If you cannot find reliable data, say "not_found" — do not guess
- Separate verified_search from training_data_estimate
- Use same unit as quoted price for comparison

Return ONLY valid JSON:
{{
  "benchmarks": [
    {{
      "product": "product name",
      "spec_basis": "spec used for comparison",
      "market_price_range": "INR X–Y per unit (as of Month Year)",
      "pricing_unit": "per_unit | per_kg | per_Wp | per_tonne | per_set",
      "price_data_source": "verified_search | training_data_estimate | not_found",
      "quoted_price_for_comparison": "INR X (Vendor A) / INR Y (Vendor B)",
      "top_suppliers": [
        {{"name": "supplier", "domain": "domain.com or training_data", "source": "verified_search | training_data"}}
      ],
      "alternatives": ["alternatives"],
      "price_vs_quoted": "higher | lower | competitive | unknown",
      "price_vs_quoted_reasoning": "market INR X–Y vs quoted INR Z = ...",
      "market_insight": "1-2 factual sentences",
      "search_date": "Month Year"
    }}
  ],
  "overall_market_summary": "2-3 factual sentences",
  "data_reliability_note": "honest note on what was live-searched vs training data"
}}"""

    try:
        raw    = _clean_json(_generate(prompt, use_search=True))
        result = json.loads(raw)
        result["search_grounding_used"] = True
        return result
    except Exception as e:
        fallback = f"""Based on training data only, provide market context for: {products_str}.
Quoted prices: {prices_str}.
Return ONLY JSON:
{{"benchmarks":[{{"product":"product","spec_basis":"spec","market_price_range":"estimated","pricing_unit":"per_unit","price_data_source":"training_data_estimate","quoted_price_for_comparison":"see documents","top_suppliers":[],"alternatives":[],"price_vs_quoted":"unknown","price_vs_quoted_reasoning":"live search unavailable","market_insight":"training data only","search_date":"training cutoff"}}],"overall_market_summary":"training data only","data_reliability_note":"live search failed: {str(e)[:80]}"}}"""
        try:
            raw    = _clean_json(_generate(fallback, use_search=False))
            result = json.loads(raw)
            result["search_grounding_used"] = False
            return result
        except Exception:
            return {
                "benchmarks": [],
                "overall_market_summary": "Benchmarking unavailable.",
                "data_reliability_note": f"Failed: {str(e)}",
                "search_grounding_used": False
            }
