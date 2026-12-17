import os
import json
import re
from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

_client = None


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        _client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
    return _client


def _clean_json(text: str) -> str:
    """Strip markdown code fences from Gemini JSON responses."""
    text = text.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    return text.strip()


MODEL = "gemini-3.5-flash-lite"


def _generate(prompt: str, use_search: bool = False) -> str:
    """Call Gemini and return response text."""
    client = _get_client()
    tools = [types.Tool(google_search=types.GoogleSearch())] if use_search else []

    response = client.models.generate_content(
        model=MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            tools=tools,
            temperature=0.2,
        ),
    )
    return response.text


def extract_document_data(filename: str, raw_text: str) -> dict:
    """
    Step 1: Extract structured data from raw document text using Gemini.
    Returns a dict with document type, vendor, line items, specs, terms, etc.
    """
    prompt = f"""
You are an expert procurement and engineering analyst. Analyze the following document content extracted from a file named "{filename}".

DOCUMENT CONTENT:
{raw_text[:12000]}

Extract and return a JSON object with this exact structure:
{{
  "document_type": "one of: vendor_quotation | bill_of_quantities | technical_specification | purchase_order | mixed | unknown",
  "vendor_name": "vendor or supplier name if present, else null",
  "project_name": "project name if present, else null",
  "document_date": "date if present, else null",
  "currency": "currency code if present (INR/USD/EUR etc.), else null",
  "line_items": [
    {{
      "item_no": "item number or serial",
      "description": "item description",
      "quantity": "numeric quantity or null",
      "unit": "unit of measure (nos/kg/m/m2 etc.) or null",
      "unit_price": "numeric unit price or null",
      "total_price": "numeric total price or null",
      "technical_specs": "any technical specifications for this item",
      "make_or_brand": "specified make or brand if any"
    }}
  ],
  "commercial_terms": {{
    "payment_terms": "payment terms if present",
    "delivery_terms": "delivery/lead time if present",
    "warranty": "warranty terms if present",
    "validity": "quote validity if present",
    "taxes": "GST/tax details if present"
  }},
  "total_value": "overall document total if present, else null",
  "key_products": ["list of main product categories or equipment types mentioned"],
  "summary": "2-3 sentence summary of what this document is about"
}}

Return only valid JSON, no explanation.
"""

    raw = _clean_json(_generate(prompt, use_search=False))
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {
            "document_type": "unknown",
            "vendor_name": filename,
            "raw_text_preview": raw_text[:500],
            "parse_error": "Could not parse structured data",
            "line_items": [],
            "key_products": [],
            "summary": raw[:300]
        }


def analyze_documents(documents: list[dict]) -> dict:
    """
    Step 2: Cross-analyze all extracted documents.
    Performs techno-commercial comparison, discrepancy detection, cost optimisation.
    """
    docs_summary = json.dumps(documents, indent=2)[:15000]

    prompt = f"""
You are a senior techno-commercial evaluation expert. You have the following structured data extracted from multiple project documents:

{docs_summary}

Perform a comprehensive analysis and return a JSON object with this structure:

{{
  "vendor_comparison": {{
    "summary": "overall comparison narrative",
    "comparison_table": [
      {{
        "item_description": "item name",
        "vendors": [
          {{
            "vendor_name": "name",
            "unit_price": number or null,
            "total_price": number or null,
            "technical_spec": "spec summary",
            "make_brand": "make/brand",
            "compliance": "compliant | partial | non-compliant | unknown"
          }}
        ],
        "lowest_price_vendor": "vendor name",
        "recommended_vendor": "vendor name",
        "recommendation_reason": "reason"
      }}
    ]
  }},
  "discrepancies": [
    {{
      "type": "price_anomaly | spec_mismatch | missing_item | unit_mismatch | scope_gap | commercial_deviation",
      "severity": "high | medium | low",
      "description": "clear description of the discrepancy",
      "affected_vendors": ["vendor names"],
      "affected_items": ["item descriptions"],
      "recommendation": "what to do about it"
    }}
  ],
  "cost_optimisation": [
    {{
      "opportunity": "description of the opportunity",
      "potential_saving": "estimated saving amount or percentage if calculable, else qualitative",
      "action": "specific action to take"
    }}
  ],
  "technical_evaluation": {{
    "spec_compliance_summary": "which vendors meet technical specs and which don't",
    "technical_risks": ["list of technical risks identified"],
    "preferred_makes": ["list of makes/brands that appear preferred or specified"]
  }},
  "commercial_evaluation": {{
    "total_values": [
      {{"vendor": "name", "total": number_or_null, "currency": "currency"}}
    ],
    "best_commercial_offer": "vendor name",
    "payment_terms_comparison": "summary of payment term differences",
    "delivery_comparison": "summary of delivery term differences"
  }},
  "overall_recommendation": "2-3 sentence final recommendation on vendor selection and next steps"
}}

Be specific with numbers where available. Return only valid JSON.
"""

    raw = _clean_json(_generate(prompt, use_search=False))
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {
            "error": "Analysis parsing failed",
            "vendor_comparison": {"summary": "Analysis available in raw form", "comparison_table": []},
            "discrepancies": [],
            "cost_optimisation": [],
            "technical_evaluation": {},
            "commercial_evaluation": {"total_values": []},
            "overall_recommendation": raw[:500]
        }


def benchmark_competitors(key_products: list[str], documents: list[dict]) -> dict:
    """
    Step 3: Use Gemini with Google Search grounding to benchmark
    key products against live market/competitor data.
    """
    all_products = set(key_products)
    for doc in documents:
        for p in doc.get("key_products", []):
            all_products.add(p)

    products_str = ", ".join(list(all_products)[:15])

    vendor_context = []
    for doc in documents:
        if doc.get("vendor_name") and doc.get("total_value"):
            vendor_context.append(f"{doc['vendor_name']}: {doc.get('currency', '')}{doc['total_value']}")
    vendor_str = "; ".join(vendor_context) if vendor_context else "prices from uploaded documents"

    prompt = f"""
You are a procurement market intelligence analyst. Using your web search capability, research current market information for the following products/equipment categories:

Products: {products_str}

Internal vendor quotes for reference: {vendor_str}

Search the web for:
1. Current market prices for each product category
2. Top 3-5 suppliers/manufacturers in the market
3. Any newer or alternative products that could serve the same purpose
4. Market trends affecting pricing

Return a JSON object:
{{
  "benchmarks": [
    {{
      "product": "product name",
      "market_price_range": "price range found (with currency)",
      "top_suppliers": ["supplier 1", "supplier 2", "supplier 3"],
      "alternatives": ["alternative product or supplier"],
      "price_vs_quoted": "higher | lower | competitive | unknown",
      "market_insight": "1-2 sentences on market conditions",
      "sources_searched": ["brief description of sources used"]
    }}
  ],
  "overall_market_summary": "2-3 sentences on overall market conditions for these products",
  "search_note": "note on data freshness and reliability"
}}

Return only valid JSON.
"""

    try:
        raw = _clean_json(_generate(prompt, use_search=True))
        return json.loads(raw)
    except Exception as e:
        # Fallback without search
        fallback_prompt = f"""
Based on your training data, provide market intelligence for these products: {products_str}

Return JSON:
{{
  "benchmarks": [
    {{
      "product": "product name",
      "market_price_range": "estimated range based on training data",
      "top_suppliers": ["known suppliers"],
      "alternatives": ["alternatives"],
      "price_vs_quoted": "unknown",
      "market_insight": "general market insight",
      "sources_searched": ["AI training data knowledge"]
    }}
  ],
  "overall_market_summary": "summary based on training data",
  "search_note": "Data based on AI training knowledge, not live web search. Search error: {str(e)}"
}}
Return only valid JSON.
"""
        try:
            raw = _clean_json(_generate(fallback_prompt, use_search=False))
            return json.loads(raw)
        except Exception:
            return {
                "benchmarks": [],
                "overall_market_summary": "Competitor benchmarking unavailable.",
                "search_note": f"Search failed: {str(e)}"
            }
