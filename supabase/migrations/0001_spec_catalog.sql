-- Dream Garage spec catalog + brand countries + commonness snapshots (Spike 3).
--
-- Keys and conventions:
--   - spec_catalog key is the VIN pattern: positions 1-8 + position 10
--     (model-year char). 9 chars total. D44.
--   - brand_country lives in brand_countries, joined by make. D43.
--   - Market-data (active-listing counts) lives in commonness_snapshots,
--     time-stamped and appended (one row per measurement), never
--     overwritten. D43.
--   - Horsepower everywhere is US SAE net horsepower.
--
-- Row Level Security is enabled on every table with zero policies: only
-- the Supabase service_role key may read or write. The anon and
-- authenticated roles are explicitly revoked at the bottom.

-- ---------------------------------------------------------------------------
-- brand_countries: make -> home country of the brand
-- ---------------------------------------------------------------------------
create table if not exists public.brand_countries (
  make        text primary key,          -- canonical upper-case make
  country     text not null,
  notes       text,
  updated_at  timestamptz not null default now()
);

comment on table public.brand_countries is
  'Dream Garage: brand home country (not factory country). Joined to spec_catalog by make.';

alter table public.brand_countries enable row level security;
-- No policies: service_role only.

-- ---------------------------------------------------------------------------
-- spec_catalog: one row per VIN pattern
-- ---------------------------------------------------------------------------
create table if not exists public.spec_catalog (
  vin_pattern       char(9) primary key,

  -- Identity
  year              int not null,
  make              text not null,       -- joins brand_countries.make
  model             text not null,
  model_family      text,                -- Marketcheck-indexable family (e.g. 3 Series, 360). Equals model when they match.
  trim_options      text[] not null default '{}',

  -- Body + drive
  body              text,
  doors             int,
  drivetrain        text,
  fuel_type         text,

  -- Engine + mass
  cylinders         int,
  displacement_l    numeric(4,2),
  horsepower        int,                 -- SAE net horsepower (US convention). PS/kW from source data is converted before storage.
  curb_weight_lb    int,

  -- Transmissions seen for this model/year
  transmissions_available text[] not null default '{}',

  -- Origin (brand country is NOT stored here; join brand_countries.make)
  manufacturer      text,
  plant_country     text,

  -- Reliability signals (NHTSA by make/model/year)
  recall_count      int,
  complaint_count   int,

  -- Cross-reference IDs
  vpic_make_id          int,
  vpic_model_id         int,
  epa_vehicle_ids       int[] not null default '{}',
  carimage_vehicle_id   text,

  -- Provenance: per-field {source, confidence, fetched_at, note?, urls?}
  provenance        jsonb not null default '{}'::jsonb,

  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists spec_catalog_make_model_year_idx
  on public.spec_catalog (make, model, year);
create index if not exists spec_catalog_make_family_year_idx
  on public.spec_catalog (make, model_family, year);
create index if not exists spec_catalog_year_idx
  on public.spec_catalog (year);

comment on table public.spec_catalog is
  'Dream Garage: model-level facts, one row per VIN pattern (positions 1-8 + 10). D43, D44.';
comment on column public.spec_catalog.vin_pattern is
  'VIN positions 1-8 concatenated with position 10 (model year char). 9 chars total.';
comment on column public.spec_catalog.horsepower is
  'SAE net horsepower (US). PS/kW from foreign-market sources is converted before storage.';
comment on column public.spec_catalog.provenance is
  'Per-field source info: {field: {source, confidence, fetched_at, note?, urls?}}. For ai_web_estimate, urls holds the top-3 citations; the full set lives in outputs/spike-3/.';

alter table public.spec_catalog enable row level security;
-- No policies: service_role only.

-- ---------------------------------------------------------------------------
-- commonness_snapshots: append-only market data
-- ---------------------------------------------------------------------------
-- One row per (make, model_family, year_min, year_max, as_of). Measured
-- from Marketcheck (or future providers). year_min=year_max=NULL means
-- all-years. Never overwritten; new runs insert fresh rows so history
-- is preserved for trend analysis.
create table if not exists public.commonness_snapshots (
  id            bigint generated always as identity primary key,
  make          text not null,
  model_family  text not null,
  year_min      int,
  year_max      int,
  active_count  int not null,
  source        text not null default 'marketcheck',
  as_of         date not null default current_date,
  created_at    timestamptz not null default now(),
  -- Uniqueness across the full measurement key, treating NULL year
  -- bounds as a real value (so all-years rows deduplicate properly).
  -- Requires Postgres 15+; Supabase is 15+.
  constraint commonness_snapshots_dim_uq
    unique nulls not distinct (make, model_family, year_min, year_max, as_of)
);

create index if not exists commonness_snapshots_family_idx
  on public.commonness_snapshots (make, model_family);

comment on table public.commonness_snapshots is
  'Dream Garage: append-only active-listing counts per (make, model_family, year window), time-stamped. D43. One row per measurement; never overwritten.';
comment on column public.commonness_snapshots.year_min is
  'NULL + year_max NULL means all-years.';

alter table public.commonness_snapshots enable row level security;
-- No policies: service_role only.

-- ---------------------------------------------------------------------------
-- updated_at trigger (spec_catalog + brand_countries)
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

drop trigger if exists spec_catalog_updated_at on public.spec_catalog;
create trigger spec_catalog_updated_at
  before update on public.spec_catalog
  for each row execute function public.set_updated_at();

drop trigger if exists brand_countries_updated_at on public.brand_countries;
create trigger brand_countries_updated_at
  before update on public.brand_countries
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Explicit privilege revokes.
-- RLS already blocks policy-less access, but revoking table privileges
-- from anon/authenticated is a belt-and-braces guard in case a future
-- policy is added by mistake. Only service_role retains access.
-- ---------------------------------------------------------------------------
revoke all on public.spec_catalog         from anon, authenticated;
revoke all on public.brand_countries      from anon, authenticated;
revoke all on public.commonness_snapshots from anon, authenticated;
