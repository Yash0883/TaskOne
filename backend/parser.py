import pdfplumber
import pandas as pd
from docx import Document
import io
import os
import re


def parse_file(file_bytes: bytes, filename: str) -> str:
    ext = os.path.splitext(filename)[1].lower()
    if ext == ".pdf":
        return _parse_pdf(file_bytes)
    elif ext in (".xlsx", ".xls"):
        return _parse_excel(file_bytes)
    elif ext == ".csv":
        return _parse_csv(file_bytes)
    elif ext == ".docx":
        return _parse_word(file_bytes)
    else:
        raise ValueError(f"Unsupported file type: {ext}")


def _fix_currency(text: str) -> str:
    """
    pdfplumber often converts ₹ to 'n', 'Rs', or other artifacts.
    Normalise all known variants to 'INR ' so Gemini can parse prices reliably.
    Also fixes common OCR artifacts like ‡ for ≥.
    """
    # Rupee symbol variants that pdfplumber produces
    text = re.sub(r'\bn(\d)', r'INR \1', text)       # n78,000 → INR 78,000
    text = re.sub(r'Rs\.?\s*', 'INR ', text)          # Rs.78,000 → INR 78,000
    text = re.sub(r'₹\s*', 'INR ', text)              # ₹78,000 → INR 78,000
    text = re.sub(r'‡', '>=', text)                   # ‡100Ah → >=100Ah
    text = re.sub(r'â‚¹', 'INR ', text)               # UTF-8 mojibake
    return text


def _parse_pdf(file_bytes: bytes) -> str:
    text_parts = []
    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        for page_num, page in enumerate(pdf.pages, 1):
            text = page.extract_text()
            if text:
                text_parts.append(f"[Page {page_num}]\n{_fix_currency(text)}")

            tables = page.extract_tables()
            for t_idx, table in enumerate(tables):
                if table:
                    text_parts.append(f"\n[Table {t_idx + 1} on Page {page_num}]")
                    for row in table:
                        cleaned = [_fix_currency(str(cell).strip()) if cell else "" for cell in row]
                        text_parts.append(" | ".join(cleaned))

    return "\n".join(text_parts)


def _parse_excel(file_bytes: bytes) -> str:
    text_parts = []
    xls = pd.ExcelFile(io.BytesIO(file_bytes))
    for sheet_name in xls.sheet_names:
        df = xls.parse(sheet_name, header=None)
        df = df.dropna(how="all").fillna("")
        text_parts.append(f"\n[Sheet: {sheet_name}]")
        for _, row in df.iterrows():
            row_str = " | ".join(str(v).strip() for v in row.values)
            if row_str.replace("|", "").strip():
                text_parts.append(row_str)
    return "\n".join(text_parts)


def _parse_csv(file_bytes: bytes) -> str:
    df = pd.read_csv(io.BytesIO(file_bytes))
    df = df.fillna("")
    text_parts = ["[CSV Data]"]
    text_parts.append(" | ".join(df.columns.tolist()))
    for _, row in df.iterrows():
        text_parts.append(" | ".join(str(v).strip() for v in row.values))
    return "\n".join(text_parts)


def _parse_word(file_bytes: bytes) -> str:
    doc = Document(io.BytesIO(file_bytes))
    text_parts = []
    for para in doc.paragraphs:
        if para.text.strip():
            text_parts.append(para.text.strip())
    for t_idx, table in enumerate(doc.tables):
        text_parts.append(f"\n[Table {t_idx + 1}]")
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            text_parts.append(" | ".join(cells))
    return "\n".join(text_parts)
