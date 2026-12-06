# File: backend/app/routers/goals.py
"""Personal savings goals.

A member sets a target (and, if they like, an unlock date) and saves toward
it in any amounts. The money is locked until they reach the target or the
unlock date arrives; then they withdraw the whole balance to their bank.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException, status

from app.deps import CurrentUser, DbConn
from app.schemas import GoalCreate, GoalDetail, GoalOut, PayRequest, PayResponse, WithdrawRequest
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

router = APIRouter()
LAGOS = ZoneInfo("Africa/Lagos")


def _lock(row) -> str | None:
    """Why the goal can't be withdrawn yet, or None when it can."""
    if row["saved_kobo"] >= row["target_kobo"]:
        return None
    if row["unlock_date"] and datetime.now(LAGOS).date() >= row["unlock_date"]:
        return None
    if row["unlock_date"]:
        return f"Locked until you reach your target or {row['unlock_date']:%-d %b %Y}"
    return "Locked until you reach your target"


def _goal_out(row) -> GoalOut:
    reason = _lock(row)
    return GoalOut(
        id=str(row["id"]),
        title=row["title"],
        target_naira=naira(row["target_kobo"]),
        unlock_date=row["unlock_date"],
        saved_naira=naira(row["saved_kobo"]),
        balance_naira=naira(row["saved_kobo"] - row["withdrawn_kobo"]),
        progress_percent=round(min(row["saved_kobo"] / row["target_kobo"] * 100, 100), 1),
        unlocked=reason is None,
        locked_reason=reason,
        created_at=row["created_at"],
    )


async def _my_goal(conn, goal_id: str, user: dict, lock: bool = False):
    row = await conn.fetchrow(
        f"SELECT * FROM goals WHERE id = $1 AND user_id = $2{' FOR UPDATE' if lock else ''}",
        uuid_or_404(goal_id, "Goal"), user["id"],
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Goal not found")
    return row


@router.get("", response_model=list[GoalOut], summary="My goals")
async def list_goals(conn: DbConn, user: CurrentUser) -> list[GoalOut]:
    rows = await conn.fetch("SELECT * FROM goals WHERE user_id = $1 ORDER BY created_at DESC", user["id"])
    return [_goal_out(r) for r in rows]


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED, summary="Start a goal")
async def create_goal(body: GoalCreate, conn: DbConn, user: CurrentUser) -> GoalOut:
    if body.unlock_date and body.unlock_date <= datetime.now(LAGOS).date():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="The unlock date must be in the future")
    row = await conn.fetchrow(
        "INSERT INTO goals (user_id, title, target_kobo, unlock_date) VALUES ($1, $2, $3, $4) RETURNING *",
        user["id"], body.title.strip(), kobo(body.target_naira), body.unlock_date,
    )
    return _goal_out(row)


@router.get("/{goal_id}", response_model=GoalDetail, summary="One goal with its deposits and withdrawals")
async def get_goal(goal_id: str, conn: DbConn, user: CurrentUser) -> GoalDetail:
    goal = await _my_goal(conn, goal_id, user)
    # Backup for late webhooks: re-check this goal's recent pending deposits.
    for p in await conn.fetch(
        "SELECT * FROM payments WHERE goal_id = $1 AND status = 'pending' AND created_at > NOW() - INTERVAL '1 day'", goal["id"]
    ):
        await recheck_payment(conn, p)
    goal = await _my_goal(conn, goal_id, user)
    deposits = await conn.fetch(
        "SELECT * FROM payments WHERE goal_id = $1 AND status <> 'failed' ORDER BY created_at DESC", goal["id"]
    )
    payouts = await conn.fetch("SELECT * FROM payouts WHERE goal_id = $1 ORDER BY created_at DESC", goal["id"])
    names = await bank_names() if payouts else {}
    return GoalDetail(
        **_goal_out(goal).model_dump(),
        deposits=[payment_out(d) for d in deposits],
        payouts=[payout_out(p, names) for p in payouts],
    )


@router.post("/{goal_id}/deposit", response_model=PayResponse, summary="Save into a goal")
async def deposit(goal_id: str, body: PayRequest, conn: DbConn, user: CurrentUser) -> PayResponse:
    goal = await _my_goal(conn, goal_id, user)
    return await start_payment(
        conn, user=user, goal_id=goal["id"], amount_kobo=kobo(body.amount_naira),
        description=f"FYBSave: {goal['title']}",
    )


@router.post("/{goal_id}/withdraw", status_code=status.HTTP_202_ACCEPTED, summary="Withdraw the whole balance")
async def withdraw(goal_id: str, body: WithdrawRequest, conn: DbConn, user: CurrentUser) -> dict:
    goal = await _my_goal(conn, goal_id, user)
    if _lock(goal):  # quick answer before contacting the bank
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=_lock(goal))

    def amount_for(row) -> int:
        reason = _lock(row)
        if reason:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=reason)
        return row["saved_kobo"] - row["withdrawn_kobo"]  # always the whole balance

    sent = await start_payout(
        conn, user=user, goal_id=goal["id"], bank_code=body.bank_code,
        account_number=body.account_number, amount_for=amount_for,
    )
    return {"status": "processing", "amount_naira": str(naira(sent))}
