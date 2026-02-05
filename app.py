from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO
from typing import Any, Dict, List, Tuple

from flask import Flask, Response, jsonify, render_template, request, send_file

app = Flask(__name__, template_folder=".")


CENTS = Decimal("0.01")


def dmoney(value: Any) -> Decimal:
    try:
        return Decimal(str(value or "0")).quantize(CENTS, rounding=ROUND_HALF_UP)
    except Exception:
        return Decimal("0.00")


def dnumber(value: Any) -> Decimal:
    try:
        return Decimal(str(value or "0"))
    except Exception:
        return Decimal("0")


def safe_str(value: Any) -> str:
    return str(value or "").strip()


@dataclass(frozen=True)
class Party:
    name: str
    email: str
    phone: str
    address: str


@dataclass(frozen=True)
class Item:
    description: str
    quantity: Decimal
    unit_price: Decimal

    @property
    def line_total(self) -> Decimal:
        return (self.quantity * self.unit_price).quantize(CENTS, rounding=ROUND_HALF_UP)


def parse_payload(payload: Dict[str, Any]) -> Tuple[Party, Party, Dict[str, Any], Dict[str, Any], List[Item], Dict[str, Decimal]]:
    seller = payload.get("seller") or {}
    buyer = payload.get("buyer") or {}
    invoice = payload.get("invoice") or {}
    receipt = payload.get("receipt") or {}

    seller_party = Party(
        name=safe_str(seller.get("name")),
        email=safe_str(seller.get("email")),
        phone=safe_str(seller.get("phone")),
        address=safe_str(seller.get("address")),
    )
    buyer_party = Party(
        name=safe_str(buyer.get("name")),
        email=safe_str(buyer.get("email")),
        phone="",
        address=safe_str(buyer.get("address")),
    )

    items_raw = payload.get("items") or []
    items: List[Item] = []
    for row in items_raw:
        if not isinstance(row, dict):
            continue
        desc = safe_str(row.get("description"))
        qty = dnumber(row.get("quantity")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        unit = dmoney(row.get("unitPrice"))
        if not desc and qty == 0 and unit == 0:
            continue
        items.append(Item(description=desc or "Item", quantity=qty, unit_price=unit))

    totals_in = {
        "tax_rate": dnumber(payload.get("taxRate")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        "discount": dmoney(payload.get("discount")),
        "shipping": dmoney(payload.get("shipping")),
        "amount_paid": dmoney(payload.get("amountPaid")),
    }

    return seller_party, buyer_party, invoice, receipt, items, totals_in


def calc_totals(items: List[Item], tax_rate: Decimal, discount: Decimal, shipping: Decimal, amount_paid: Decimal) -> Dict[str, Decimal]:
    subtotal = sum((i.line_total for i in items), start=Decimal("0.00")).quantize(CENTS, rounding=ROUND_HALF_UP)
    taxable_base = max(Decimal("0.00"), subtotal - discount + shipping).quantize(CENTS, rounding=ROUND_HALF_UP)
    tax = (taxable_base * (tax_rate / Decimal("100"))).quantize(CENTS, rounding=ROUND_HALF_UP)
    total = (taxable_base + tax).quantize(CENTS, rounding=ROUND_HALF_UP)
    balance_due = (total - amount_paid).quantize(CENTS, rounding=ROUND_HALF_UP)
    return {
        "subtotal": subtotal,
        "discount": discount,
        "shipping": shipping,
        "tax_rate": tax_rate,
        "tax": tax,
        "total": total,
        "amount_paid": amount_paid,
        "balance_due": balance_due,
    }


def money_str(value: Decimal) -> str:
    return f"{value:.2f}"


def build_pdf(kind: str, seller: Party, buyer: Party, invoice: Dict[str, Any], receipt: Dict[str, Any], items: List[Item], totals: Dict[str, Decimal]) -> bytes:
    # reportlab imports are local to keep startup fast when just serving the UI
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import LETTER
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import inch
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title="Invoice Generator",
    )

    styles = getSampleStyleSheet()
    h1 = styles["Heading1"]
    h2 = styles["Heading2"]
    body = styles["BodyText"]

    title = "INVOICE" if kind == "invoice" else "RECEIPT"

    story = []
    story.append(Paragraph(title, h1))
    story.append(Spacer(1, 10))

    seller_lines = "<br/>".join([
        safe_str(seller.name),
        safe_str(seller.email),
        safe_str(seller.phone),
        safe_str(seller.address).replace("\n", "<br/>")
    ]).strip("<br/>")

    buyer_lines = "<br/>".join([
        safe_str(buyer.name),
        safe_str(buyer.email),
        safe_str(buyer.address).replace("\n", "<br/>")
    ]).strip("<br/>")

    meta_rows: List[List[str]] = []
    inv_no = safe_str(invoice.get("number"))
    inv_date = safe_str(invoice.get("date"))
    due_date = safe_str(invoice.get("dueDate"))

    if inv_no:
        meta_rows.append(["Invoice #", inv_no])
    if inv_date:
        meta_rows.append(["Invoice date", inv_date])
    if due_date and kind == "invoice":
        meta_rows.append(["Due date", due_date])

    rcp_no = safe_str(receipt.get("number"))
    paid_date = safe_str(receipt.get("paidDate"))
    pay_method = safe_str(receipt.get("paymentMethod"))

    if kind == "receipt":
        if rcp_no:
            meta_rows.append(["Receipt #", rcp_no])
        if paid_date:
            meta_rows.append(["Paid date", paid_date])
        if pay_method:
            meta_rows.append(["Payment method", pay_method])

    info_table = Table(
        [
            [Paragraph("<b>Seller</b>", h2), Paragraph("<b>Bill to</b>", h2), Paragraph("<b>Details</b>", h2)],
            [Paragraph(seller_lines or "—", body), Paragraph(buyer_lines or "—", body), Table(meta_rows or [["", ""]])],
        ],
        colWidths=[2.4 * inch, 2.4 * inch, 2.2 * inch],
        hAlign="LEFT",
    )
    info_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("BACKGROUND", (0, 0), (-1, 0), colors.whitesmoke),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.lightgrey),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(info_table)
    story.append(Spacer(1, 12))

    # Items
    item_data: List[List[str]] = [["Description", "Qty", "Unit price", "Line total"]]
    if items:
        for it in items:
            item_data.append([
                it.description,
                money_str(it.quantity),
                money_str(it.unit_price),
                money_str(it.line_total),
            ])
    else:
        item_data.append(["(No items)", "", "", "0.00"])

    items_table = Table(item_data, colWidths=[3.5 * inch, 0.7 * inch, 1.0 * inch, 1.0 * inch], hAlign="LEFT")
    items_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f3f4f6")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.black),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("BOX", (0, 0), (-1, -1), 0.75, colors.lightgrey),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("ALIGN", (0, 0), (0, -1), "LEFT"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(items_table)
    story.append(Spacer(1, 12))

    # Totals
    totals_rows = [
        ["Subtotal", money_str(totals["subtotal"])],
        ["Discount", f"-{money_str(totals['discount'])}"],
        ["Shipping / Fees", money_str(totals["shipping"])],
        [f"Tax ({money_str(totals['tax_rate'])}%)", money_str(totals["tax"])],
        ["Total", money_str(totals["total"])],
        ["Amount paid", money_str(totals["amount_paid"])],
        ["Balance due", money_str(totals["balance_due"])],
    ]

    totals_table = Table(totals_rows, colWidths=[2.0 * inch, 1.1 * inch], hAlign="RIGHT")
    totals_table.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.75, colors.lightgrey),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.lightgrey),
                ("ALIGN", (1, 0), (1, -1), "RIGHT"),
                ("FONTNAME", (0, 4), (-1, 4), "Helvetica-Bold"),
                ("BACKGROUND", (0, 4), (-1, 4), colors.HexColor("#eef2ff")),
                ("FONTNAME", (0, 6), (-1, 6), "Helvetica-Bold"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(totals_table)

    notes = safe_str(invoice.get("notes"))
    if notes:
        story.append(Spacer(1, 12))
        story.append(Paragraph("<b>Notes</b>", h2))
        story.append(Paragraph(notes.replace("\n", "<br/>").strip(), body))

    doc.build(story)
    return buf.getvalue()


@app.get("/")
def index() -> str:
    return render_template("index.html")


@app.get("/api/health")
def health() -> Response:
    return jsonify({"ok": True})


def pdf_response(pdf_bytes: bytes, filename: str) -> Response:
    return send_file(
        BytesIO(pdf_bytes),
        mimetype="application/pdf",
        as_attachment=True,
        download_name=filename,
        max_age=0,
    )


@app.post("/api/pdf/invoice")
def pdf_invoice() -> Response:
    payload = request.get_json(silent=True) or {}
    seller, buyer, invoice, receipt, items, totals_in = parse_payload(payload)

    totals = calc_totals(
        items,
        tax_rate=totals_in["tax_rate"],
        discount=totals_in["discount"],
        shipping=totals_in["shipping"],
        amount_paid=totals_in["amount_paid"],
    )

    pdf_bytes = build_pdf("invoice", seller, buyer, invoice, receipt, items, totals)
    inv_no = safe_str((invoice or {}).get("number")) or "invoice"
    filename = f"invoice-{inv_no}.pdf"
    return pdf_response(pdf_bytes, filename)


@app.post("/api/pdf/receipt")
def pdf_receipt() -> Response:
    payload = request.get_json(silent=True) or {}
    seller, buyer, invoice, receipt, items, totals_in = parse_payload(payload)

    totals = calc_totals(
        items,
        tax_rate=totals_in["tax_rate"],
        discount=totals_in["discount"],
        shipping=totals_in["shipping"],
        amount_paid=totals_in["amount_paid"],
    )

    pdf_bytes = build_pdf("receipt", seller, buyer, invoice, receipt, items, totals)
    rcp_no = safe_str((receipt or {}).get("number")) or "receipt"
    filename = f"receipt-{rcp_no}.pdf"
    return pdf_response(pdf_bytes, filename)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
