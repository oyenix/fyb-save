# File: backend/app/routers/pots.py
"""Class pots: the organizer asks every member for a fixed amount (e.g. FYB
dues) and members pay it bit by bit. Anyone with the link can see the pot and
who has paid; paying needs an account. The organizer withdraws what's
collected whenever they like, and can download the member list as a PDF.
"""

import re
import unicodedata
from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, Response, status
from fpdf import FPDF

from app.deps import CurrentUser, DbConn, OptionalUser
from app.schemas import MyPots, PayRequest, PayResponse, PotCreate, PotDetail, PotMember, PotOut, WithdrawRequest
from app.services.money import (
    bank_names,
    kobo,
    naira,
    payment_out,
    payout_out,
    recheck_payment,
    start_payment,
    start_payout,
    uuid_or_404,
)

POT_MIN_KOBO = 100_000  # ₦1,000: smallest pot instalment

router = APIRouter()

_POT_SQL = """
    SELECT p.*, u.full_name AS organizer_name,
           (SELECT count(*) FROM pot_members m WHERE m.pot_id = p.id) AS member_count,
           (SELECT count(*) FROM pot_members m WHERE m.pot_id = p.id AND m.paid_kobo >= p.amount_kobo) AS done_count,
           (SELECT m.paid_kobo FROM pot_members m WHERE m.pot_id = p.id AND m.user_id = $2) AS my_paid
    FROM pots p JOIN users u ON u.id = p.organizer_id
"""


def _pot_out(row, user: dict | None) -> PotOut:
    my_paid = row["my_paid"]
    return PotOut(
        id=str(row["id"]),
        title=row["title"],
        description=row["description"],
        amount_naira=naira(row["amount_kobo"]),
        deadline=row["deadline"],
        organizer_name=row["organizer_name"],
        is_organizer=bool(user) and row["organizer_id"] == user["id"],
        member_count=row["member_count"],
        paid_in_full_count=row["done_count"],
        collected_naira=naira(row["collected_kobo"]),
        balance_naira=naira(row["collected_kobo"] - row["withdrawn_kobo"]),
        my_paid_naira=None if my_paid is None else naira(my_paid),
        my_remaining_naira=None if my_paid is None else naira(max(row["amount_kobo"] - my_paid, 0)),
        created_at=row["created_at"],
    )


async def _pot(conn, pot_id: str, user: dict | None):
    row = await conn.fetchrow(_POT_SQL + " WHERE p.id = $1", uuid_or_404(pot_id, "Pot"), user["id"] if user else None)
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pot not found")
    return row


@router.get("/mine", response_model=MyPots, summary="Pots I organize and pots I've joined")
async def my_pots(conn: DbConn, user: CurrentUser) -> MyPots:
    organizing = await conn.fetch(_POT_SQL + " WHERE p.organizer_id = $1 ORDER BY p.created_at DESC", user["id"], user["id"])
    joined = await conn.fetch(
        _POT_SQL + " WHERE p.id IN (SELECT pot_id FROM pot_members WHERE user_id = $1) AND p.organizer_id <> $1 ORDER BY p.created_at DESC",
        user["id"], user["id"],
    )
    return MyPots(organizing=[_pot_out(r, user) for r in organizing], joined=[_pot_out(r, user) for r in joined])


@router.post("", response_model=PotOut, status_code=status.HTTP_201_CREATED, summary="Start a pot")
async def create_pot(body: PotCreate, conn: DbConn, user: CurrentUser) -> PotOut:
    pot_id = await conn.fetchval(
        "INSERT INTO pots (organizer_id, title, description, amount_kobo, deadline) VALUES ($1, $2, $3, $4, $5) RETURNING id",
        user["id"], body.title.strip(), (body.description or "").strip() or None, kobo(body.amount_naira), body.deadline,
    )
    return _pot_out(await _pot(conn, str(pot_id), user), user)


@router.get("/{pot_id}", response_model=PotDetail, summary="A pot, who has paid, and (for you) your instalments")
async def get_pot(pot_id: str, conn: DbConn, user: OptionalUser) -> PotDetail:
    row = await _pot(conn, pot_id, user)
    if user:  # backup for late webhooks: re-check my recent pending instalments
        for p in await conn.fetch(
            "SELECT * FROM payments WHERE pot_id = $1 AND user_id = $2 AND status = 'pending' AND created_at > NOW() - INTERVAL '1 day'",
            row["id"], user["id"],
        ):
            await recheck_payment(conn, p)
        row = await _pot(conn, pot_id, user)

    members = await conn.fetch(
        """
        SELECT m.user_id, m.paid_kobo, u.full_name FROM pot_members m JOIN users u ON u.id = m.user_id
        WHERE m.pot_id = $1 ORDER BY m.paid_kobo DESC, u.full_name
        """,
        row["id"],
    )
    amount = row["amount_kobo"]
    out = _pot_out(row, user)
    mine = (
        await conn.fetch(
            "SELECT * FROM payments WHERE pot_id = $1 AND user_id = $2 AND status <> 'failed' ORDER BY created_at DESC",
            row["id"], user["id"],
        )
        if user else []
    )
    payments = payouts = None
    if out.is_organizer:
        payments = [
            payment_out(r)
            for r in await conn.fetch(
                """
                SELECT p.*, u.full_name AS payer_name FROM payments p JOIN users u ON u.id = p.user_id
                WHERE p.pot_id = $1 AND p.status = 'successful' ORDER BY p.paid_at DESC LIMIT 500
                """,
                row["id"],
            )
        ]
        rows = await conn.fetch("SELECT * FROM payouts WHERE pot_id = $1 ORDER BY created_at DESC", row["id"])
        names = await bank_names() if rows else {}
        payouts = [payout_out(r, names) for r in rows]
    return PotDetail(
        **out.model_dump(),
        members=[
            PotMember(
                user_id=str(m["user_id"]), full_name=m["full_name"], paid_naira=naira(m["paid_kobo"]),
                remaining_naira=naira(max(amount - m["paid_kobo"], 0)), done=m["paid_kobo"] >= amount,
            )
            for m in members
        ],
        my_payments=[payment_out(p) for p in mine],
        payments=payments,
        payouts=payouts,
    )


@router.post("/{pot_id}/pay", response_model=PayResponse, summary="Pay an instalment (members)")
async def pay(pot_id: str, body: PayRequest, conn: DbConn, user: CurrentUser) -> PayResponse:
    row = await _pot(conn, pot_id, user)
    amount = kobo(body.amount_naira)
    remaining = row["amount_kobo"] - (row["my_paid"] or 0)
    if remaining <= 0:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="You've already paid in full. Thank you!")
    if amount > remaining:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"You only have ₦{naira(remaining):,.2f} left to pay",
        )
    if amount < POT_MIN_KOBO and amount != remaining:
        # Below ₦1,000 is only allowed when it clears what's left.
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"The smallest instalment is ₦{naira(POT_MIN_KOBO):,.0f}",
        )
    left_after = remaining - amount
    if 0 < left_after < POT_MIN_KOBO:
        # Don't leave a remainder smaller than one instalment.
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"That would leave less than ₦{naira(POT_MIN_KOBO):,.0f}. Pay the full ₦{naira(remaining):,.2f}, or at most ₦{naira(remaining - POT_MIN_KOBO):,.2f}",
        )
    # Join the pot on the first instalment so you show up in the list.
    await conn.execute(
        "INSERT INTO pot_members (pot_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", row["id"], user["id"]
    )
    return await start_payment(
        conn, user=user, pot_id=row["id"], amount_kobo=amount, description=f"FYBSave: {row['title']}",
    )


@router.post("/{pot_id}/join", status_code=status.HTTP_204_NO_CONTENT, summary="Join without paying yet")
async def join(pot_id: str, conn: DbConn, user: CurrentUser) -> None:
    row = await _pot(conn, pot_id, user)
    await conn.execute(
        "INSERT INTO pot_members (pot_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", row["id"], user["id"]
    )


@router.post("/{pot_id}/withdraw", status_code=status.HTTP_202_ACCEPTED, summary="Organizer: withdraw collected money")
async def withdraw(pot_id: str, body: WithdrawRequest, conn: DbConn, user: CurrentUser) -> dict:
    row = await _pot(conn, pot_id, user)
    if row["organizer_id"] != user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the organizer can withdraw")

    def amount_for(locked) -> int:
        balance = locked["collected_kobo"] - locked["withdrawn_kobo"]
        wanted = kobo(body.amount_naira) if body.amount_naira is not None else balance
        if wanted > balance:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT, detail=f"You can withdraw at most ₦{naira(balance):,.2f}"
            )
        return wanted

    sent = await start_payout(
        conn, user=user, pot_id=row["id"], bank_code=body.bank_code,
        account_number=body.account_number, amount_for=amount_for,
    )
    return {"status": "processing", "amount_naira": str(naira(sent))}


# ─────────────────────────────────────────────────────────────────────────────
# PDF list of everyone in the pot (organizer only)
# ─────────────────────────────────────────────────────────────────────────────

def _plain(text: str | None) -> str:
    """The built-in PDF fonts only know basic Latin letters, so drop accents
    (e.g. "Ọlá" becomes "Ola") rather than printing broken characters."""
    t = unicodedata.normalize("NFKD", text or "")
    t = "".join(ch for ch in t if not unicodedata.combining(ch))
    return t.encode("latin-1", "ignore").decode("latin-1")


def _ngn(k: int) -> str:
    return f"NGN {k / 100:,.2f}"


@router.get("/{pot_id}/report.pdf", summary="Organizer: download everyone's payments as a PDF")
async def report_pdf(pot_id: str, conn: DbConn, user: CurrentUser) -> Response:
    row = await _pot(conn, pot_id, user)
    if row["organizer_id"] != user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the organizer can download the list")
    members = await conn.fetch(
        """
        SELECT u.full_name, u.phone, m.paid_kobo FROM pot_members m JOIN users u ON u.id = m.user_id
        WHERE m.pot_id = $1 ORDER BY lower(u.full_name)
        """,
        row["id"],
    )
    amount = row["amount_kobo"]
    full = sum(1 for m in members if m["paid_kobo"] >= amount)
    part = sum(1 for m in members if 0 < m["paid_kobo"] < amount)
    owed = sum(max(amount - m["paid_kobo"], 0) for m in members)
    now = datetime.now(ZoneInfo("Africa/Lagos"))

    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 18)
    pdf.cell(0, 10, _plain(row["title"]), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Helvetica", "", 10)
    info = f"Collected by {row['organizer_name']}  |  {_ngn(amount)} per person"
    if row["deadline"]:
        info += f"  |  Pay by {row['deadline'].day} {row['deadline']:%b %Y}"
    pdf.cell(0, 6, _plain(info), new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(110, 110, 110)
    pdf.cell(0, 6, f"Generated {now.day} {now:%b %Y, %H:%M} (Lagos time) from FYBSave", new_x="LMARGIN", new_y="NEXT")
    pdf.set_text_color(0, 0, 0)
    pdf.ln(3)

    # Summary
    pdf.set_font("Helvetica", "B", 10)
    pdf.cell(
        0, 6,
        f"Members: {len(members)}    Paid in full: {full}    Part paid: {part}    Not paid yet: {len(members) - full - part}",
        new_x="LMARGIN", new_y="NEXT",
    )
    pdf.cell(0, 6, f"Collected: {_ngn(row['collected_kobo'])}    Still owed: {_ngn(owed)}", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(4)

    # Table: everyone who joined, whether they paid in full, in part, or not yet
    cols = [("#", 10, "C"), ("Name", 58, "L"), ("Phone", 34, "L"), ("Paid", 30, "R"), ("Remaining", 30, "R"), ("Status", 28, "L")]

    def header():
        pdf.set_font("Helvetica", "B", 9)
        pdf.set_fill_color(15, 34, 32)       # FYBSave midnight emerald
        pdf.set_text_color(212, 175, 55)  # gold
        pdf.set_draw_color(212, 200, 160)
        for title, w, align in cols:
            pdf.cell(w, 8, title, border=1, align=align, fill=True)
        pdf.ln()
        pdf.set_text_color(28, 35, 51)
        pdf.set_font("Helvetica", "", 9)

    header()
    for i, m in enumerate(members, start=1):
        if pdf.will_page_break(7):
            pdf.add_page()
            header()
        paid = m["paid_kobo"]
        state = "Paid in full" if paid >= amount else ("Part paid" if paid > 0 else "Not paid yet")
        pdf.set_fill_color(*((248, 244, 236) if i % 2 == 0 else (255, 253, 248)))
        values = [str(i), _plain(m["full_name"])[:34], m["phone"] or "-", _ngn(paid), _ngn(max(amount - paid, 0)), state]
        for (_, w, align), v in zip(cols, values):
            pdf.cell(w, 7, v, border=1, align=align, fill=True)
        pdf.ln()
    if not members:
        pdf.set_font("Helvetica", "I", 10)
        pdf.cell(0, 10, "Nobody has joined or paid yet.", new_x="LMARGIN", new_y="NEXT")

    slug = re.sub(r"[^a-z0-9]+", "-", _plain(row["title"]).lower()).strip("-") or "pot"
    return Response(
        content=bytes(pdf.output()),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}-payments-{now:%Y-%m-%d}.pdf"'},
    )