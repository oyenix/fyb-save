// File: frontend/lib/types.ts
// Shapes returned by the FYBSave API. Money arrives as strings like "5000" or "5000.50".

export type Money = string | number;

export interface Me {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface PayResponse {
  tx_ref: string;
  payment_link: string;
  amount_naira: Money;
  fee_naira: Money;
  total_naira: Money;
}

export interface Payment {
  tx_ref: string;
  amount_naira: Money;
  fee_naira: Money;
  status: "pending" | "successful" | "failed";
  payer_name: string | null;
  goal_id: string | null;
  pot_id: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface Payout {
  id: string;
  amount_naira: Money;
  bank_name: string | null;
  account_number: string;
  account_name: string;
  status: "processing" | "completed" | "failed";
  failure_reason: string | null;
  created_at: string;
}

export interface Goal {
  id: string;
  title: string;
  target_naira: Money;
  unlock_date: string | null;
  saved_naira: Money;
  balance_naira: Money;
  progress_percent: number;
  unlocked: boolean;
  locked_reason: string | null;
  created_at: string;
}

export interface GoalDetail extends Goal {
  deposits: Payment[];
  payouts: Payout[];
}

export interface Pot {
  id: string;
  title: string;
  description: string | null;
  amount_naira: Money;
  deadline: string | null;
  organizer_name: string;
  is_organizer: boolean;
  member_count: number;
  paid_in_full_count: number;
  collected_naira: Money;
  balance_naira: Money;
  /** null when you haven't joined */
  my_paid_naira: Money | null;
  my_remaining_naira: Money | null;
  created_at: string;
}

export interface PotMember {
  user_id: string;
  full_name: string;
  paid_naira: Money;
  remaining_naira: Money;
  done: boolean;
}

export interface PotDetail extends Pot {
  members: PotMember[];
  my_payments: Payment[];
  /** organizer only */
  payments: Payment[] | null;
  payouts: Payout[] | null;
}

export interface MyPots {
  organizing: Pot[];
  joined: Pot[];
}

export interface Bank {
  code: string;
  name: string;
}
