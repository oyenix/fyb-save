# File: backend/app/services/money.py
"""Money in (deposits, instalments) and money out (withdrawals), through Bachs.

Money in
  1. ``start_payment`` records a pending payment and opens a Bachs checkout.
  2. Bachs calls our webhook (``collection.succeeded``); the payment page also
     asks Bachs directly as a backup. Either way ``confirm_payment`` checks the
     amount with Bachs and credits the goal or pot exactly once.

Money out
  1. ``start_payout`` takes the amount off the balance straight away (so it
     can't be withdrawn twice) and asks Bachs to send it to the bank.
  2. Bachs calls our webhook (``payout.paid`` / ``payout.failed``).
     ``finish_payout`` marks it completed, or puts the money back if it failed.
"""

import logging
import math
from datetime import datetime, timezone
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import HTTPException, status

from app.config import get_settings
from app.schemas import PaymentOut, PayoutOut, PayResponse
from app.services.bachs import (
    BachsError,
    checkout_id_from,
    clean_ref,
    get_transfer,
    initiate_payment,
    initiate_transfer,
    list_banks,
    paid_charge_for_checkout,
    resolve_account,
    verify_transaction,
)

log = logging.getLogger(__name__)

GOAL_PREFIX = "FSD-"     # deposit into a goal
POT_PREFIX = "FSP-"      # instalment into a pot
PAYOUT_PREFIX = "FSW-"   # withdrawal
MIN_PAYOUT_KOBO = 10_000  # ₦100


def naira(kobo: int) -> Decimal:
    return Decimal(int(kobo)) / 100


def kobo(amount: Decimal) -> int:
    return int(amount * 100)


def fee_for(amount_kobo: int) -> int:
    """Bachs processing fee, added on top of what goes into the goal or pot."""
    return math.ceil(amount_kobo * get_settings().payment_fee_percent / 100)


def _now() -> datetime:
    return datetime.now(tz=timezone.utc)


# ─────────────────────────────────────────────────────────────────────────────
# Money in
# ─────────────────────────────────────────────────────────────────────────────

async def start_payment(
    conn, *, user: dict, amount_kobo: int, description: str, goal_id=None, pot_id=None
) -> PayResponse:
    prefix = GOAL_PREFIX if goal_id else POT_PREFIX
    tx_ref = f"{prefix}{uuid4().hex[:20].upper()}"
    fee = fee_for(amount_kobo)
    await conn.execute(
        """
        INSERT INTO payments (tx_ref, user_id, goal_id, pot_id, amount_kobo, fee_kobo)
        VALUES ($1, $2, $3, $4, $5, $6)
        """,
        tx_ref, user["id"], goal_id, pot_id, amount_kobo, fee,
    )
    try:
        link, checkout_id = await initiate_payment(
            tx_ref=tx_ref,
            amount_naira=(amount_kobo + fee) / 100,
            customer_email=user["email"],
            customer_name=user["full_name"],
            customer_phone=user.get("phone"),
            description=description[:100],
            redirect_path="/pay/callback",
            cancel_path=f"/goals/{goal_id}" if goal_id else f"/pots/{pot_id}",
            session_minutes=30,
        )
    except BachsError as exc:
        await conn.execute("UPDATE payments SET status = 'failed' WHERE tx_ref = $1", tx_ref)
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc) or "Couldn't start the payment")
    if checkout_id:
        await conn.execute("UPDATE payments SET checkout_id = $1 WHERE tx_ref = $2", checkout_id, tx_ref)
    return PayResponse(
        tx_ref=tx_ref, payment_link=link,
        amount_naira=naira(amount_kobo), fee_naira=naira(fee), total_naira=naira(amount_kobo + fee),
    )


async def confirm_payment(conn, tx_ref: str, charge_id: str) -> dict:
    """Credit a payment once Bachs confirms it. Safe to call many times."""
    pay = await conn.fetchrow("SELECT * FROM payments WHERE tx_ref = $1", tx_ref)
    if pay is None:
        return {"status": "unknown_ref"}
    if pay["status"] != "pending":
        return {"status": "already_processed"}

    try:
        ok = await verify_transaction(
            transaction_id=charge_id,
            expected_amount_kobo=pay["amount_kobo"] + pay["fee_kobo"],
            expected_currency="NGN",
            expected_reference=tx_ref,
        )
    except BachsError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not verify payment")
    if not ok:
        await conn.execute(
            "UPDATE payments SET status = 'failed', charge_id = $1 WHERE tx_ref = $2 AND status = 'pending'",
            charge_id, tx_ref,
        )
        return {"status": "payment_failed"}

    async with conn.transaction():
        done = await conn.execute(
            "UPDATE payments SET status = 'successful', charge_id = $1, paid_at = $2 WHERE tx_ref = $3 AND status = 'pending'",
            charge_id, _now(), tx_ref,
        )
        if done.endswith(" 0"):  # someone else credited it first
            return {"status": "already_processed"}
        if pay["goal_id"]:
            await conn.execute(
                "UPDATE goals SET saved_kobo = saved_kobo + $1 WHERE id = $2", pay["amount_kobo"], pay["goal_id"]
            )
        else:
            await conn.execute(
                "UPDATE pots SET collected_kobo = collected_kobo + $1 WHERE id = $2", pay["amount_kobo"], pay["pot_id"]
            )
            await conn.execute(
                """
                INSERT INTO pot_members (pot_id, user_id, paid_kobo) VALUES ($1, $2, $3)
                ON CONFLICT (pot_id, user_id) DO UPDATE SET paid_kobo = pot_members.paid_kobo + EXCLUDED.paid_kobo
                """,
                pay["pot_id"], pay["user_id"], pay["amount_kobo"],
            )
    return {"status": "credited"}


async def recheck_payment(conn, pay, raw_ref: str | None = None) -> None:
    """Backup for a late webhook: ask Bachs whether this checkout was paid."""
    if pay["status"] != "pending":
        return
    checkout_id = pay["checkout_id"] or checkout_id_from(raw_ref)
    if not checkout_id:
        return
    charge_id = await paid_charge_for_checkout(checkout_id)
    if charge_id:
        try:
            await confirm_payment(conn, pay["tx_ref"], charge_id)
        except HTTPException:
            pass  # Bachs busy; the next check tries again


def payment_out(row) -> PaymentOut:
    return PaymentOut(
        tx_ref=row["tx_ref"],
        amount_naira=naira(row["amount_kobo"]),
        fee_naira=naira(row["fee_kobo"]),
        status=row["status"],
        payer_name=row.get("payer_name"),
        goal_id=str(row["goal_id"]) if row["goal_id"] else None,
        pot_id=str(row["pot_id"]) if row["pot_id"] else None,
        created_at=row["created_at"],
        paid_at=row["paid_at"],
    )


# ─────────────────────────────────────────────────────────────────────────────
# Money out
# ─────────────────────────────────────────────────────────────────────────────

async def bank_names() -> dict[str, str]:
    try:
        return {b["code"]: b["name"] for b in await list_banks()}
    except BachsError:
        return {}


def payout_out(row, names: dict[str, str]) -> PayoutOut:
    return PayoutOut(
        id=str(row["id"]),
        amount_naira=naira(row["amount_kobo"]),
        bank_name=names.get(row["bank_code"]),
        account_number=row["account_number"],
        account_name=row["account_name"],
        status=row["status"],
        failure_reason=row["failure_reason"],
        created_at=row["created_at"],
    )


async def start_payout(
    conn, *, user: dict, bank_code: str, account_number: str, goal_id=None, pot_id=None, amount_for
) -> int:
    """Withdraw from a goal or pot. Returns the amount sent, in kobo.

    ``amount_for(row)`` gets the goal/pot row while it is locked, checks the
    rules and returns how much to send (or raises). Checking and reserving
    under the same lock means two clicks can never withdraw the same money.
    """
    try:
        account_name = await resolve_account(account_number=account_number, bank_code=bank_code)
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc) or "We couldn't verify that account")

    payout_uuid = uuid4()
    reference = PAYOUT_PREFIX + payout_uuid.hex.upper()
    table, row_id = ("goals", goal_id) if goal_id else ("pots", pot_id)
    async with conn.transaction():
        row = await conn.fetchrow(f"SELECT * FROM {table} WHERE id = $1 FOR UPDATE", row_id)
        amount_kobo = amount_for(row)
        if amount_kobo < MIN_PAYOUT_KOBO:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="The smallest withdrawal is ₦100")
        await conn.execute(f"UPDATE {table} SET withdrawn_kobo = withdrawn_kobo + $1 WHERE id = $2", amount_kobo, row_id)
        await conn.execute(
            """
            INSERT INTO payouts (id, reference, user_id, goal_id, pot_id, amount_kobo, bank_code, account_number, account_name)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
            """,
            payout_uuid, reference, user["id"], goal_id, pot_id, amount_kobo, bank_code, account_number, account_name,
        )
    try:
        payout_id = await initiate_transfer(
            reference=reference, amount_naira=amount_kobo / 100, bank_code=bank_code,
            account_number=account_number, narration="FYBSave withdrawal",
        )
    except BachsError as exc:
        await _fail_payout(conn, reference, str(exc) or "Bachs couldn't start the transfer")
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=(str(exc) or "Couldn't send the money") + ". Nothing was taken.")
    await conn.execute("UPDATE payouts SET payout_id = $1 WHERE reference = $2", payout_id or None, reference)
    return amount_kobo


async def _fail_payout(conn, reference: str, reason: str) -> bool:
    """Mark a payout failed and put the money back. Only works once."""
    async with conn.transaction():
        row = await conn.fetchrow(
            """
            UPDATE payouts SET status = 'failed', failure_reason = $1
            WHERE reference = $2 AND status = 'processing' RETURNING *
            """,
            reason[:300], reference,
        )
        if row is None:
            return False
        table, col = ("goals", row["goal_id"]) if row["goal_id"] else ("pots", row["pot_id"])
        await conn.execute(f"UPDATE {table} SET withdrawn_kobo = withdrawn_kobo - $1 WHERE id = $2", row["amount_kobo"], col)
    return True


async def finish_payout(conn, event_type: str, data: dict) -> dict:
    """Handle ``payout.paid`` / ``payout.failed`` from the webhook."""
    reference = str(data.get("reference") or "")
    if not reference.startswith(PAYOUT_PREFIX):
        return {"status": "unknown_ref"}
    row = await conn.fetchrow("SELECT * FROM payouts WHERE reference = $1", reference)
    if row is None:
        return {"status": "unknown_ref"}
    if row["status"] != "processing":
        return {"status": "already_processed"}

    # Don't trust the webhook alone: ask Bachs what happened.
    payout_id = row["payout_id"] or str(data.get("id") or data.get("payout_id") or "")
    try:
        real = await get_transfer(payout_id) if payout_id else {}
    except BachsError:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Could not check the payout")
    if real.get("reference") and real["reference"] != reference:
        return {"status": "reference_mismatch"}
    state = str(real.get("status") or "").lower()

    # The status Bachs reports decides, whichever event arrived.
    if state in ("paid", "completed", "success", "successful", "succeeded"):
        await conn.execute(
            "UPDATE payouts SET status = 'completed' WHERE reference = $1 AND status = 'processing'", reference
        )
        return {"status": "completed"}
    if state in ("failed", "reversed", "cancelled", "canceled", "rejected"):
        reason = str(real.get("failure_reason") or real.get("status_reason") or "The bank transfer failed")
        await _fail_payout(conn, reference, reason)
        return {"status": "failed"}
    log.warning("Payout %s: event %s but Bachs says %r; leaving it processing", reference, event_type, state)
    return {"status": "ignored"}


def uuid_or_404(value: str, what: str) -> str:
    try:
        return str(UUID(value))
    except ValueError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{what} not found")


def fix_ref(raw: str) -> str:
    return clean_ref(raw)
