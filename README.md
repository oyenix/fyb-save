# FYBSave

Save for your final-year bash (FYB), one small payment at a time.

- **Savings goals**: set a target (e.g. ₦50,000 for your dinner outfit) and save any amount from ₦100 whenever you can. The money is **locked** until you reach the target, or until your unlock date if you set one. Then you withdraw the whole balance to your bank.
- **Class pots**: an organizer asks everyone for the same amount (e.g. ₦25,000 FYB dues). Classmates open the shared link and pay in instalments until they're done. Everyone can see who has paid. The organizer withdraws what's collected at any time.

**FYBSave takes no fee.** A 3% charge for Bachs is added on top of every payment and shown before the member pays: saving ₦5,000 costs ₦5,150, and the full ₦5,000 goes into the goal.

```
fybsave/
├── backend/    FastAPI + asyncpg (Supabase Postgres) + Bachs
└── frontend/   Next.js 15 + Tailwind
```

**Look:** Art Deco "Gatsby" glamour for the Final Year Bash. Midnight-emerald backgrounds with a faint Deco fan pattern, shimmering champagne-gold foil headings, sunburst rays, gold corner brackets on every card, gold gradient buttons and progress bars with a moving sheen, jade accents for pots, Cinzel capitals with Jost text, and a sunburst emblem logo. All the colors and effects live in `frontend/tailwind.config.ts` and `frontend/app/globals.css`.

**Organizer PDF:** on a pot's page, the organizer can download a PDF of everyone in the pot (paid in full, part paid, or not paid yet) with phone numbers and totals.

## How money moves

| Step | What happens |
|---|---|
| Deposit / instalment | A pending payment is saved and a Bachs checkout opens. When Bachs confirms (webhook `collection.succeeded`, or the "Confirming…" page asking Bachs directly), the amount is checked with Bachs and credited **once**. |
| Withdrawal | The amount is taken off the balance straight away (so it can't be withdrawn twice), the account name is checked, and Bachs sends the money. `payout.paid` marks it completed. `payout.failed` puts the money back. |
| Goal lock | You can withdraw once `saved ≥ target`, or from the unlock date (Lagos time). A goal always withdraws its whole balance. |
| Pot rules | Pay any amount from ₦100 up to what you still owe. A payment that would leave less than ₦100 owing is refused, because Bachs can't charge under ₦100. Only the organizer can withdraw, in full or in part. |

## Run it locally

**Backend**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # fill in DATABASE_URL, JWT_SECRET, BACHS_* keys
uvicorn app.main:app --reload
```

The tables are created automatically on startup from `migrations/001_init.sql`. API docs: http://localhost:8000/docs

**Frontend**

```bash
cd frontend
pnpm install
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:8000
pnpm dev
```

## Environment variables

**Backend**

| Name | What it is |
|---|---|
| `DATABASE_URL` | Supabase → Database → Connection string (Session pooler, port 5432) |
| `JWT_SECRET` | Any long random string |
| `BACHS_SECRET_KEY` | `sk_sandbox_…` for testing, the live key for real money |
| `BACHS_WEBHOOK_SECRET` | Signing secret of your Bachs webhook endpoint |
| `FRONTEND_URL` | The website's address, e.g. `https://fybsave.vercel.app` (comma-separate several) |
| `APP_ENV` | `production` on the live server (this hides `/docs`) |
| `PAYMENT_FEE_PERCENT` | Charge for Bachs added on top of each payment (default `3`). Set `0` to absorb it, and then keep extra money in your Bachs balance so every withdrawal can be paid. |

**Frontend**

| Name | What it is |
|---|---|
| `NEXT_PUBLIC_API_URL` | The backend's address |
| `NEXT_PUBLIC_SITE_URL` | This site's address |

## Bachs setup

1. Create a webhook endpoint in the Bachs dashboard: `https://YOUR-API/webhooks/bachs`.
2. Subscribe to `collection.succeeded`, `payout.paid` and `payout.failed`.
3. Copy its signing secret into `BACHS_WEBHOOK_SECRET`.

If you use a different Bachs account from VotePay, describe FYBSave on the activation form as a savings and group-contribution tool for students.

## Deploy (Vercel)

- **Backend**: a new Vercel project with root `backend` (FastAPI is detected from `app/main.py`). Add the backend variables. Or use the `Dockerfile` on Render, Railway or Fly.
- **Frontend**: a new Vercel project with root `frontend`. Set `NEXT_PUBLIC_API_URL` to the backend's address.
- Then set the backend's `FRONTEND_URL` to the frontend's address and redeploy, so the browser is allowed to call the API.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/auth/register`, `/auth/login` · GET `/auth/me` | everyone |
| GET/POST | `/goals` · GET `/goals/{id}` | member (own goals only) |
| POST | `/goals/{id}/deposit` · `/goals/{id}/withdraw` | goal owner |
| POST | `/pots` · GET `/pots/mine` | member |
| GET | `/pots/{id}` | anyone with the link (organizer also sees every payment) |
| POST | `/pots/{id}/pay` · `/pots/{id}/join` | member |
| POST | `/pots/{id}/withdraw` | organizer |
| GET | `/pots/{id}/report.pdf` | organizer (member list as PDF) |
| GET | `/payments/{tx_ref}` | the payer |
| GET | `/banks` · POST `/banks/resolve` | member |
| GET | `/settings` | everyone (fee % for the pay form) |
| POST | `/webhooks/bachs` | Bachs (signed) |
# fyb-save
