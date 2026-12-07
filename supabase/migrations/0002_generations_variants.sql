-- Dream Garage: generations + variants + VIN patterns + commonness
-- snapshots, superseding spec_catalog (Spike 3b, D45).
--
-- Why:
--   The VIN pattern (positions 1-8 + 10) was the wrong identity for a
--   car: it splits one car into many rows (model year, airbag codes)
--   while lumping together trims and transmissions, and it doesn't
--   exist for pre-1981 cars or JDM imports. Enthusiasts and players
--   think in generations (E46, NA, 987, R35), so the catalog does too.
--
-- Shape:
--   generations        -- platform / chassis level (987, E46, NA, R35)
--     -> variants      -- year + trim + body + drivetrain + engine
--          -> vin_patterns     -- lookup table; many patterns -> one variant
--   commonness_snapshots       -- append-only market data, generation-first
--   brand_countries            -- kept from migration 0001
--
-- RLS on every table, no policies, explicit revokes from anon and
-- authenticated. Only service_role may read or write.

-- ---------------------------------------------------------------------------
-- Drop superseded tables (data is re-derivable from outputs/spike-3/)
-- ---------------------------------------------------------------------------
drop table if exists public.commonness_snapshots;
drop table if exists public.spec_catalog;

-- ---------------------------------------------------------------------------
-- generations: one row per (make, model_family, generation_code)
-- ---------------------------------------------------------------------------
create table if not exists public.generations (
  id                  bigint generated always as identity primary key,
  make                text not null references public.brand_countries(make),
  model_family        text not null,
  generation_code     text not null,              -- model's own chassis code (987, E46, NA, R35, J200, A90, P702, G20). NEVER a shared platform (MEB, MQB, TNGA, CLAR).
  generation_name     text,                       -- human label, e.g. "987 Cayman"
  year_start          int not null,
  year_end            int,                        -- null = still in production
  body_styles         text[] not null default '{}',
  carimage_vehicle_id text,
  provenance          jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint generations_identity_uq
    unique nulls not distinct (make, model_family, generation_code)
);
create index if not exists generations_make_family_idx
  on public.generations (make, model_family);

comment on table public.generations is
  'Dream Garage: car generation (platform/chassis). D45.';
comment on column public.generations.generation_code is
  'The MODEL own chassis code (987, E46, NA, R35, J200, A90, P702, G20). Never a shared platform (MEB, MQB, TNGA, CLAR).';
comment on column public.generations.year_end is
  'Null when the generation is still in production.';

alter table public.generations enable row level security;

-- ---------------------------------------------------------------------------
-- variants: year + trim + body + drivetrain + displacement
-- ---------------------------------------------------------------------------
create table if not exists public.variants (
  id                       bigint generated always as identity primary key,
  generation_id            bigint not null references public.generations(id),
  year                     int not null,
  trim                     text,
  phase                    text,                    -- facelift split, e.g. 987.1, 987.2, E46 pre-LCI
  body                     text,
  doors                    int,
  drivetrain               text,
  fuel_type                text,
  engine                   text,                    -- short label, e.g. "3.4L flat-6 M97", "B58 3.0L"
  cylinders                int,
  displacement_l           numeric(4,2),
  horsepower               int,                     -- SAE net horsepower (US)
  curb_weight_lb           int,
  chassis_code             text,                    -- body/drivetrain-specific code (GSJ15 vs GSJ10, I12 vs I15, G21 touring, UCF21). generation_code stays the family code; chassis_code narrows to body/drivetrain within a generation.
  transmissions_available  text[] not null default '{}',
  manufacturer             text,
  recall_count             int,
  complaint_count          int,
  epa_vehicle_ids          int[] not null default '{}',
  provenance               jsonb not null default '{}'::jsonb,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint variants_identity_uq
    unique nulls not distinct (generation_id, year, trim, body, drivetrain, displacement_l)
);
create index if not exists variants_generation_year_idx
  on public.variants (generation_id, year);

comment on table public.variants is
  'Dream Garage: variant = generation + year + trim + body + drivetrain + displacement. Holds HP, curb weight, transmissions. D45.';
comment on column public.variants.phase is
  'Facelift split within the generation (987.1 vs 987.2, E46 pre-LCI vs LCI). Null if the generation has no facelift split.';
comment on column public.variants.horsepower is
  'SAE net horsepower (US). Foreign-market PS/kW is converted before storage.';

alter table public.variants enable row level security;

-- ---------------------------------------------------------------------------
-- vin_patterns: lookup table, many patterns -> one variant
-- ---------------------------------------------------------------------------
create table if not exists public.vin_patterns (
  vin_pattern           char(9) primary key,          -- positions 1-8 + position 10
  variant_id            bigint references public.variants(id),
  candidate_variant_ids bigint[] not null default '{}',   -- when a pattern is ambiguous (e.g. manual + automatic share it)
  match_confidence      text,                              -- high | medium | low
  plant_country         text,                              -- belongs here, not on variant
  vpic_make_id          int,
  vpic_model_id         int,
  provenance            jsonb not null default '{}'::jsonb,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index if not exists vin_patterns_variant_idx
  on public.vin_patterns (variant_id);

comment on table public.vin_patterns is
  'Dream Garage: VIN-pattern lookup -> variant. Cars without 17-char VINs (pre-1981, JDM imports) attach to generation/variant directly without a row here. D45.';
comment on column public.vin_patterns.candidate_variant_ids is
  'Non-empty when the VIN pattern alone cannot disambiguate (e.g. manual vs automatic share a pattern); variant_id is null in that case.';

alter table public.vin_patterns enable row level security;

-- ---------------------------------------------------------------------------
-- commonness_snapshots: append-only market data, generation-first
-- ---------------------------------------------------------------------------
create table if not exists public.commonness_snapshots (
  id            bigint generated always as identity primary key,
  -- the exact query sent to the provider (so a zero query is traceable)
  query_make    text not null,
  query_model   text not null,
  query_trim    text,
  year_min      int,
  year_max      int,
  -- mapping back to our catalog
  generation_id bigint references public.generations(id),
  variant_id    bigint references public.variants(id),  -- null for generation-level counts
  -- measurement
  active_count  int,                                     -- null when status=error
  status        text not null check (status in ('ok', 'suspect_zero', 'error')),
  source        text not null default 'marketcheck',
  as_of         date not null default current_date,
  created_at    timestamptz not null default now(),
  constraint commonness_snapshots_query_uq
    unique nulls not distinct (query_make, query_model, query_trim, year_min, year_max, as_of)
);
create index if not exists commonness_snapshots_gen_idx
  on public.commonness_snapshots (generation_id);
create index if not exists commonness_snapshots_variant_idx
  on public.commonness_snapshots (variant_id);

comment on table public.commonness_snapshots is
  'Dream Garage: append-only active-listing counts, recorded with the exact query sent (so zeros filed under the wrong car are traceable and recoverable). D45.';
comment on column public.commonness_snapshots.status is
  'ok | suspect_zero (a car we have a live listing for returned 0, so our query is wrong) | error.';

alter table public.commonness_snapshots enable row level security;

-- ---------------------------------------------------------------------------
-- updated_at trigger + helper, with search_path pinned to '' for the
-- Supabase linter.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists generations_updated_at on public.generations;
create trigger generations_updated_at
  before update on public.generations
  for each row execute function public.set_updated_at();

drop trigger if exists variants_updated_at on public.variants;
create trigger variants_updated_at
  before update on public.variants
  for each row execute function public.set_updated_at();

drop trigger if exists vin_patterns_updated_at on public.vin_patterns;
create trigger vin_patterns_updated_at
  before update on public.vin_patterns
  for each row execute function public.set_updated_at();

-- brand_countries trigger already exists from 0001; recreate idempotently
drop trigger if exists brand_countries_updated_at on public.brand_countries;
create trigger brand_countries_updated_at
  before update on public.brand_countries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Explicit privilege revokes. RLS already blocks policy-less access;
-- the revoke is a second lock.
-- ---------------------------------------------------------------------------
revoke all on public.generations           from anon, authenticated;
revoke all on public.variants              from anon, authenticated;
revoke all on public.vin_patterns          from anon, authenticated;
revoke all on public.commonness_snapshots  from anon, authenticated;
revoke all on public.brand_countries       from anon, authenticated;
