-- OneTake Supabase PostgreSQL Schema
-- Prefix: ot_ (VeriLens / SubTone 테이블과 충돌 없이 공존)

create table if not exists ot_users (
  uid text primary key,
  username text not null,
  mode text not null,
  pro_expires_at timestamptz,
  dataset_access boolean not null default false,
  ap_points integer not null default 0,
  streak_days integer not null default 0,
  last_active_date text,
  clips_uploaded integer not null default 0,
  reviews_done integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ot_missions (
  id text primary key,
  kind text not null,
  title jsonb not null,
  instruction jsonb not null,
  viewpoint text not null,
  duration_hint_sec integer not null default 10,
  reward_ap integer not null default 40,
  bounty_pi numeric not null default 0,
  target_count integer not null default 100,
  completed_count integer not null default 0,
  creator_uid text not null,
  creator_name text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists ot_clips (
  id text primary key,
  mission_id text not null references ot_missions(id) on delete cascade,
  mission_title text not null,
  uid text not null,
  username text not null,
  viewpoint text not null,
  duration_sec numeric not null,
  storage_key text,
  video_url text,
  thumbnail_url text,
  ai_quality_score integer not null,
  cuts_detected boolean not null default false,
  pii_clean boolean not null default true,
  safety_clean boolean not null default true,
  report_count integer not null default 0,
  reported_by jsonb not null default '{}'::jsonb,
  action_segments jsonb not null default '[]'::jsonb,
  coaching_tip text not null,
  consent_robot_training boolean not null default true,
  pass_votes integer not null default 0,
  reject_votes integer not null default 0,
  status text not null default 'pending',
  voted_by jsonb not null default '{}'::jsonb,
  reward_ap integer not null default 0,
  reward_paid boolean not null default false,
  is_seed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists ot_payments (
  payment_id text primary key,
  uid text not null,
  amount numeric not null,
  memo text not null,
  metadata jsonb not null,
  status text not null,
  txid text,
  mock boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ot_ledger (
  id text primary key,
  uid text not null,
  type text not null,
  amount_pi numeric not null default 0,
  amount_ap integer not null default 0,
  memo text not null,
  payment_id text,
  txid text,
  created_at timestamptz not null default now()
);

create index if not exists idx_ot_clips_status_created on ot_clips(status, created_at desc);
create index if not exists idx_ot_ledger_uid_created on ot_ledger(uid, created_at desc);

alter table public.ot_users enable row level security;
alter table public.ot_missions enable row level security;
alter table public.ot_clips enable row level security;
alter table public.ot_payments enable row level security;
alter table public.ot_ledger enable row level security;

grant all on table public.ot_users, public.ot_missions, public.ot_clips, public.ot_payments, public.ot_ledger to service_role;
