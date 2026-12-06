# File: backend/app/routers/money.py
"""Banks, payment status, and the Bachs webhook."""

import json
import logging

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import get_settings
from app.deps import CurrentUser, DbConn
from app.schemas import BankOut, PaymentOut, ResolveRequest, ResolveResponse
from app.services.bachs import BachsError, list_banks, resolve_account, verify_webhook_signature
from app.services.money import confirm_payment, finish_payout, fix_ref, payment_out, recheck_payment

log = logging.getLogger(__name__)
router = APIRouter()


# ── Public settings (the pay form shows the fee before you pay) ───────────────

@router.get("/settings", summary="Public settings")
async def public_settings() -> dict:
    return {"payment_fee_percent": get_settings().payment_fee_percent, "min_payment_naira": 100}


# ── Banks (for the withdrawal form) ───────────────────────────────────────────

@router.get("/banks", response_model=list[BankOut], summary="Nigerian banks")
async def banks(user: CurrentUser) -> list[BankOut]:
    try:
        return [BankOut(code=b["code"], name=b["name"]) for b in await list_banks()]
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))


@router.post("/banks/resolve", response_model=ResolveResponse, summary="Look up the account holder's name")
async def resolve(body: ResolveRequest, user: CurrentUser) -> ResolveResponse:
    try:
        return ResolveResponse(account_name=await resolve_account(account_number=body.account_number, bank_code=body.bank_code))
    except BachsError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc) or "Account not found")


# ── Payment status (the page you land on after paying) ────────────────────────

@router.get("/payments/{tx_ref:path}", response_model=PaymentOut, summary="Status of one of my payments")
async def payment_status(tx_ref: str, conn: DbConn, user: CurrentUser) -> PaymentOut:
    # Bachs adds "?checkout_id=..." to our return URL, which can end up glued to the reference.
    ref = fix_ref(tx_ref)
    pay = await conn.fetchrow("SELECT * FROM payments WHERE tx_ref = $1 AND user_id = $2", ref, user["id"])
    if pay is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payment not found")
    await recheck_payment(conn, pay, tx_ref)
    return payment_out(await conn.fetchrow("SELECT * FROM payments WHERE tx_ref = $1", ref))


# ── Bachs webhook ─────────────────────────────────────────────────────────────

@router.post("/webhooks/bachs", summary="Bachs events (payments and payouts)")
async def bachs_webhook(
    request: Request,
    conn: DbConn,
    signature_v2: str | None = Header(None, alias="X-Bachs-Signature-V2"),
    signature: str | None = Header(None, alias="X-Bachs-Signature"),
    timestamp: str | None = Header(None, alias="X-Bachs-Timestamp"),
) -> dict:
    raw = await request.body()
    if not verify_webhook_signature(
        raw_body=raw, secret=get_settings().bachs_webhook_secret,
        signature_v2=signature_v2, signature=signature, timestamp=timestamp,
    ):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook signature")
    try:
        event = json.loads(raw)
        kind, data = str(event.get("type") or ""), event.get("data") or {}
    except (ValueError, AttributeError):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Malformed payload")

    if kind in ("payout.paid", "payout.failed"):
        return await finish_payout(conn, kind, data)
    if kind != "collection.succeeded":
        return {"status": "ignored", "event": kind}
    tx_ref = fix_ref(str(data.get("reference") or (data.get("metadata") or {}).get("tx_ref") or ""))
    charge_id = str(data.get("charge_id") or "")
    if not tx_ref or not charge_id:
        return {"status": "unknown_ref"}
    return await confirm_payment(conn, tx_ref, charge_id)
