-- v0.2b migration 0006: variant_corrections (D57).
-- Append-only audit log for curated corrections to catalog variants.
-- Row written in the same transaction as the UPDATE of the target
-- variants row, so the old/new values are preserved even though the
-- variants table itself stays mutable.

begin;

-- ---------------------------------------------------------------------
-- variant_corrections: one row per correction event. `fields` is the
-- old/new diff shape, e.g.
--   { "horsepower":     { "old": 256,  "new": <ai_value>, "source": "ai_web_estimate" },
--     "displacement_l": { "old": 4.6,  "new": <epa_value>, "source": "epa_vehicle:<id>" },
--     "trim":           { "old": "Base","new":"Base",     "source": "unchanged" } }
-- Every new value carries a `source` string so no corrected number
-- has a hand-typed origin.
--
-- FK is ON DELETE RESTRICT: deleting a variant that has corrections
-- fails loudly rather than erasing the audit.
-- ---------------------------------------------------------------------
create table if not exists public.variant_corrections (
  id            bigint generated always as identity primary key,
  variant_id    bigint not null references public.variants(id) on delete restrict,
  reason        text not null,
  fields        jsonb not null,
  corrected_by  text,
  corrected_at  timestamptz not null default now()
);
create index if not exists variant_corrections_by_variant
  on public.variant_corrections (variant_id, corrected_at desc);

comment on table public.variant_corrections is
  'Dream Garage: append-only audit of curated corrections to catalog variants (D57).';

-- ---------------------------------------------------------------------
-- Append-only: block UPDATE and DELETE per row, and TRUNCATE per
-- statement. Same shape as the commonness_snapshots trigger in 0003.
-- search_path is pinned to '' and public. is schema-qualified.
-- ---------------------------------------------------------------------
create or replace function public.block_variant_corrections_mutation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception
    'variant_corrections is append-only (D57); UPDATE/DELETE/TRUNCATE blocked';
end;
$$;

drop trigger if exists variant_corrections_block_update on public.variant_corrections;
create trigger variant_corrections_block_update
  before update on public.variant_corrections
  for each row execute function public.block_variant_corrections_mutation();

drop trigger if exists variant_corrections_block_delete on public.variant_corrections;
create trigger variant_corrections_block_delete
  before delete on public.variant_corrections
  for each row execute function public.block_variant_corrections_mutation();

drop trigger if exists variant_corrections_block_truncate on public.variant_corrections;
create trigger variant_corrections_block_truncate
  before truncate on public.variant_corrections
  for each statement execute function public.block_variant_corrections_mutation();

-- ---------------------------------------------------------------------
-- RLS on. No policy: every client goes through the server, which uses
-- the service-role key and bypasses RLS. Direct anon/authenticated
-- access is denied by default.
-- ---------------------------------------------------------------------
alter table public.variant_corrections enable row level security;

commit;
