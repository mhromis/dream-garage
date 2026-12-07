-- v0.2b migration 0005: garage history (saved submissions, D56).
-- Four tables for saved garage attempts. Score and car-score rows are
-- append-only; a trigger blocks UPDATE, and DELETE only reaches them by
-- cascading from their parent submission. Catalog tables are not
-- touched.

begin;

-- ---------------------------------------------------------------------
-- challenges: keyed on the app-minted uuid. No (prompt_id, opens_at)
-- uniqueness, so two challenges started the same day stay separate.
-- A commit-6 challenge with no id gets one minted on its first save
-- and written back to data/garages/garage.json.
-- ---------------------------------------------------------------------
create table if not exists public.challenges (
  id uuid primary key,
  prompt_id text not null,
  scoring_version_at_open text not null,
  opens_at date not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- submissions: one row per Save. Never updated; deletable. The cars
-- jsonb keeps the D43 exception (listing price, miles, color kept
-- long-term for reproducibility: a listing disappears when the car
-- sells).
-- ---------------------------------------------------------------------
create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id),
  label text not null,
  note text,
  created_at timestamptz not null default now(),
  cars jsonb not null
);
create index if not exists submissions_by_challenge
  on public.submissions (challenge_id, created_at desc);

-- ---------------------------------------------------------------------
-- submission_scores: one row per scoring run of a submission. Append-
-- only. Several rows per (submission, scoring_version) are allowed so
-- a re-score after a catalog fix can be recorded without destroying
-- the earlier one; readers take the latest per version by scored_at.
-- ---------------------------------------------------------------------
create table if not exists public.submission_scores (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  scoring_version text not null,
  scored_at timestamptz not null default now(),
  scorable boolean not null,
  reason text,
  garage_total numeric,
  synergy jsonb,
  budget jsonb not null,
  breakdown jsonb not null
);
create index if not exists submission_scores_by_submission
  on public.submission_scores (submission_id, scored_at desc);

create or replace function public.block_submission_scores_update() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception
    'submission_scores is append-only (D56); UPDATE blocked';
end;
$$;

drop trigger if exists submission_scores_block_update on public.submission_scores;
create trigger submission_scores_block_update
  before update on public.submission_scores
  for each row execute function public.block_submission_scores_update();

-- ---------------------------------------------------------------------
-- submission_car_scores: one row per car per scoring run. Base for
-- "best cars for this prompt" and car-level compare later; the indexes
-- below are what those queries will read.
-- ---------------------------------------------------------------------
create table if not exists public.submission_car_scores (
  id uuid primary key default gen_random_uuid(),
  score_id uuid not null references public.submission_scores(id) on delete cascade,
  slot smallint not null,
  variant_id bigint,
  generation_id bigint,
  display_name text,
  eligible boolean not null,
  reason text,
  car_score numeric,
  estimated boolean not null default false,
  attributes jsonb not null,
  snapshot_id bigint,
  snapshot_as_of date
);
create index if not exists submission_car_scores_by_variant
  on public.submission_car_scores (variant_id);
create index if not exists submission_car_scores_by_generation
  on public.submission_car_scores (generation_id);
create index if not exists submission_car_scores_by_score
  on public.submission_car_scores (score_id, slot);

create or replace function public.block_submission_car_scores_update() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception
    'submission_car_scores is append-only (D56); UPDATE blocked';
end;
$$;

drop trigger if exists submission_car_scores_block_update on public.submission_car_scores;
create trigger submission_car_scores_block_update
  before update on public.submission_car_scores
  for each row execute function public.block_submission_car_scores_update();

-- ---------------------------------------------------------------------
-- Row level security on all four tables; no policy is created, so
-- anon / authenticated roles have no access. service_role (the only
-- key the server uses) bypasses RLS.
-- ---------------------------------------------------------------------
alter table public.challenges              enable row level security;
alter table public.submissions             enable row level security;
alter table public.submission_scores       enable row level security;
alter table public.submission_car_scores   enable row level security;

commit;
