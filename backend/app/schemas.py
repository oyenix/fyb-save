# File: backend/app/schemas.py
"""Request and response shapes. Money goes in and out in naira; the database keeps kobo."""

from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, EmailStr, Field, field_validator

PHONE = r"^\+?[0-9]{10,15}$"
MIN_PAYMENT = Decimal("100.00")  # Bachs won't take less than ₦100
POT_MIN = Decimal("1000.00")    # smallest pot amount and smallest pot instalment


# ── Auth ──────────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    phone: str | None = Field(None, pattern=PHONE)

    @field_validator("full_name")
    @classmethod
    def strip(cls, v: str) -> str:
        return v.strip()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    phone: str | None


# ── Payments and payouts ──────────────────────────────────────────────────────

class PayRequest(BaseModel):
    amount_naira: Decimal = Field(..., decimal_places=2)

    @field_validator("amount_naira")
    @classmethod
    def minimum(cls, v: Decimal) -> Decimal:
        if v < MIN_PAYMENT:
            raise ValueError(f"The smallest payment is ₦{MIN_PAYMENT:,.0f}")
        return v


class PayResponse(BaseModel):
    tx_ref: str
    payment_link: str
    amount_naira: Decimal   # goes into your goal / pot
    fee_naira: Decimal      # Bachs processing fee, paid on top
    total_naira: Decimal    # what you pay at checkout


class PaymentOut(BaseModel):
    tx_ref: str
    amount_naira: Decimal
    fee_naira: Decimal
    status: str              # pending | successful | failed
    payer_name: str | None = None
    goal_id: str | None
    pot_id: str | None
    created_at: datetime
    paid_at: datetime | None


class WithdrawRequest(BaseModel):
    bank_code: str = Field(..., min_length=2, max_length=20)
    account_number: str = Field(..., pattern=r"^[0-9]{10}$")
    amount_naira: Decimal | None = Field(None, decimal_places=2)  # pots only; goals always withdraw everything


class PayoutOut(BaseModel):
    id: str
    amount_naira: Decimal
    bank_name: str | None
    account_number: str
    account_name: str
    status: str              # processing | completed | failed
    failure_reason: str | None
    created_at: datetime


class BankOut(BaseModel):
    code: str
    name: str


class ResolveRequest(BaseModel):
    bank_code: str
    account_number: str = Field(..., pattern=r"^[0-9]{10}$")


class ResolveResponse(BaseModel):
    account_name: str


# ── Goals ─────────────────────────────────────────────────────────────────────

class GoalCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    target_naira: Decimal = Field(..., gt=0, decimal_places=2)
    unlock_date: date | None = None   # optional: can withdraw from this day even below target

    @field_validator("target_naira")
    @classmethod
    def minimum(cls, v: Decimal) -> Decimal:
        if v < MIN_PAYMENT:
            raise ValueError(f"The target must be at least ₦{MIN_PAYMENT:,.0f}")
        return v


class GoalOut(BaseModel):
    id: str
    title: str
    target_naira: Decimal
    unlock_date: date | None
    saved_naira: Decimal       # every confirmed deposit
    balance_naira: Decimal     # saved − withdrawn
    progress_percent: float
    unlocked: bool             # can withdraw now
    locked_reason: str | None
    created_at: datetime


class GoalDetail(GoalOut):
    deposits: list[PaymentOut]
    payouts: list[PayoutOut]


# ── Pots ──────────────────────────────────────────────────────────────────────

class PotCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=120)
    description: str | None = Field(None, max_length=1000)
    amount_naira: Decimal = Field(..., decimal_places=2)
    deadline: date | None = None

    @field_validator("amount_naira")
    @classmethod
    def minimum(cls, v: Decimal) -> Decimal:
        if v < POT_MIN:
            raise ValueError(f"The amount must be at least ₦{POT_MIN:,.0f}")
        return v


class PotMember(BaseModel):
    user_id: str
    full_name: str
    paid_naira: Decimal
    remaining_naira: Decimal
    done: bool


class PotOut(BaseModel):
    id: str
    title: str
    description: str | None
    amount_naira: Decimal
    deadline: date | None
    organizer_name: str
    is_organizer: bool
    member_count: int
    paid_in_full_count: int
    collected_naira: Decimal
    balance_naira: Decimal        # collected − withdrawn (organizer's to withdraw)
    my_paid_naira: Decimal | None  # None when you haven't joined
    my_remaining_naira: Decimal | None
    created_at: datetime


class PotDetail(PotOut):
    members: list[PotMember]
    my_payments: list[PaymentOut]
    payments: list[PaymentOut] | None   # every instalment, organizer only
    payouts: list[PayoutOut] | None     # organizer only


class MyPots(BaseModel):
    organizing: list[PotOut]
    joined: list[PotOut]