-- Dream Garage v0.2 migration 0003 (see docs/specs/v0.2-catalog-and-sleeper-agents.md).
--
-- - Adds engine_configuration and aspiration to variants, with CHECK
--   constraints on their small enums ('none' for pure-electric cars).
-- - Constrains variants.body to the canonical v0.2 enum. Backfills from
--   vPIC BodyClass with full coverage of vPIC's 71-value BodyClass list
--   (fetched 2026-11-14 from GetVehicleVariableValuesList/body%20class).
--   Non-passenger forms (bus, motorcycle, trailer, incomplete chassis,
--   off-road, emergency, etc.) map to 'unknown'. The CASE passes an
--   unmapped string through so the CHECK rejects it loudly instead of
--   silently setting it to null. Per-generation overrides fix known
--   vPIC mislabels (987 Cayman, B9 A4 allroad).
-- - Backfills the 14 sample variants' new columns from on-disk vPIC
--   DecodeVinValuesExtended cache (re-fetched 2026-11-14). Any field
--   vPIC leaves blank stays 'unknown'; no guesses.
-- - Writes provenance.body / provenance.engine_configuration /
--   provenance.aspiration for each of the 14 rows ({source, value_raw,
--   fetched_at}).
-- - Drops the default on commonness_snapshots.as_of (every row must
--   carry its own call date, supplied by the caller).
-- - Adds BEFORE UPDATE / DELETE / TRUNCATE triggers on
--   commonness_snapshots. Loaders use INSERT ... ON CONFLICT DO
--   NOTHING, which is INSERT-only and still passes.

begin;

-- 1. engine_configuration and aspiration on variants --------------------
alter table public.variants
  add column if not exists engine_configuration text,
  add column if not exists aspiration           text;

alter table public.variants
  drop constraint if exists variants_engine_configuration_chk,
  add  constraint variants_engine_configuration_chk
    check (engine_configuration is null or engine_configuration in
      ('inline','v','flat','rotary','w','none','unknown'));

alter table public.variants
  drop constraint if exists variants_aspiration_chk,
  add  constraint variants_aspiration_chk
    check (aspiration is null or aspiration in
      ('na','turbo','supercharged','twincharged','none','unknown'));

comment on column public.variants.engine_configuration is
  'inline | v | flat | rotary | w | none | unknown. Sourced from vPIC EngineConfiguration at write time; ''none'' for pure-electric vehicles (fuel type electric with no ICE); ''unknown'' when vPIC is blank. See docs/specs/v0.2-catalog-and-sleeper-agents.md.';
comment on column public.variants.aspiration is
  'na | turbo | supercharged | twincharged | none | unknown. Sourced from vPIC Turbo at write time (Yes -> turbo); ''none'' for pure-electric vehicles; ''unknown'' when vPIC is blank. See docs/specs/v0.2-catalog-and-sleeper-agents.md.';

-- 2. variants.body constrained to canonical enum ------------------------
-- Full vPIC BodyClass coverage. ELSE passes an unmapped string through,
-- so the CHECK below rejects it loudly rather than silently nulling.
update public.variants v
set body = case
  -- passenger: sedan / coupe / convertible / hatchback / wagon
  when v.body ilike 'Sedan/Saloon'                                                                              then 'sedan'
  when v.body ilike 'Limousine'                                                                                 then 'sedan'
  when v.body ilike 'Coupe'                                                                                     then 'coupe'
  when v.body ilike 'Convertible/Cabriolet'                                                                     then 'convertible'
  when v.body ilike 'Roadster'                                                                                  then 'convertible'
  when v.body ilike 'Hatchback/Liftback/Notchback'                                                              then 'hatchback'
  when v.body ilike 'Wagon'                                                                                     then 'wagon'

  -- SUV / crossover
  when v.body ilike 'Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]'                                    then 'suv'
  when v.body ilike 'Crossover Utility Vehicle [CUV]'                                                           then 'suv'

  -- truck
  when v.body ilike 'Pickup'                                                                                    then 'truck'
  when v.body ilike 'Truck'                                                                                     then 'truck'
  when v.body ilike 'Sport Utility Truck [SUT]'                                                                 then 'truck'

  -- van / minivan
  when v.body ilike 'Minivan'                                                                                   then 'minivan'
  when v.body ilike 'Van'                                                                                       then 'van'
  when v.body ilike 'Cargo Van'                                                                                 then 'van'
  when v.body ilike 'Step Van/Walk-in Van'                                                                      then 'van'

  -- non-passenger: everything below is a real vPIC BodyClass but is not
  -- a passenger car, so it maps to 'unknown' and will never sneak past
  -- an eligibility filter for sedan / wagon / coupe / etc.
  when v.body ilike 'Low Speed Vehicle [LSV]/Neighborhood Electric Vehicle [NEV]'                               then 'unknown'
  when v.body ilike 'Bus'                                                                                       then 'unknown'
  when v.body ilike 'Bus - School Bus'                                                                          then 'unknown'
  when v.body ilike 'Streetcar/Trolley'                                                                         then 'unknown'
  when v.body ilike 'Trailer'                                                                                   then 'unknown'
  when v.body ilike 'Truck-Tractor'                                                                             then 'unknown'
  when v.body ilike 'Motorhome'                                                                                 then 'unknown'
  when v.body ilike 'Ambulance'                                                                                 then 'unknown'
  when v.body ilike 'Street Sweeper'                                                                            then 'unknown'
  when v.body ilike 'Fire Apparatus'                                                                            then 'unknown'
  when v.body ilike 'Incomplete'                                                                                then 'unknown'
  when v.body ilike 'Incomplete - Cutaway'                                                                      then 'unknown'
  when v.body ilike 'Incomplete - Chassis Cab (Single Cab)'                                                     then 'unknown'
  when v.body ilike 'Incomplete - Chassis Cab (Double Cab)'                                                     then 'unknown'
  when v.body ilike 'Incomplete - Chassis Cab (Number of Cab Unknown)'                                          then 'unknown'
  when v.body ilike 'Incomplete - Glider'                                                                       then 'unknown'
  when v.body ilike 'Incomplete - Stripped Chassis'                                                             then 'unknown'
  when v.body ilike 'Incomplete - School Bus Chassis'                                                           then 'unknown'
  when v.body ilike 'Incomplete - Commercial Bus Chassis'                                                       then 'unknown'
  when v.body ilike 'Incomplete - Transit Bus Chassis'                                                          then 'unknown'
  when v.body ilike 'Incomplete - Motor Coach Chassis'                                                          then 'unknown'
  when v.body ilike 'Incomplete - Shuttle Bus Chassis'                                                          then 'unknown'
  when v.body ilike 'Incomplete - Motor Home Chassis'                                                           then 'unknown'
  when v.body ilike 'Incomplete - Bus Chassis'                                                                  then 'unknown'
  when v.body ilike 'Incomplete - Commercial Chassis'                                                           then 'unknown'
  when v.body ilike 'Incomplete - Trailer Chassis'                                                              then 'unknown'
  when v.body ilike 'Motorcycle - Standard'                                                                     then 'unknown'
  when v.body ilike 'Motorcycle - Scooter'                                                                      then 'unknown'
  when v.body ilike 'Motorcycle - Sport'                                                                        then 'unknown'
  when v.body ilike 'Motorcycle - Touring/Sport Touring'                                                        then 'unknown'
  when v.body ilike 'Motorcycle - Cruiser'                                                                      then 'unknown'
  when v.body ilike 'Motorcycle - Three-Wheeled Motorcycle [2 Rear Wheels]'                                     then 'unknown'
  when v.body ilike 'Motorcycle - Dual-Sport/Adventure/Supermoto/On-Off Road'                                   then 'unknown'
  when v.body ilike 'Motorcycle - Small/Minibike'                                                               then 'unknown'
  when v.body ilike 'Motorcycle - Side Car'                                                                     then 'unknown'
  when v.body ilike 'Motorcycle - Custom'                                                                       then 'unknown'
  when v.body ilike 'Motorcycle - Street'                                                                       then 'unknown'
  when v.body ilike 'Motorcycle - Enclosed Three Wheeled or Enclosed Autocycle [1 Rear Wheel]'                  then 'unknown'
  when v.body ilike 'Motorcycle - Unenclosed Three Wheeled or Open Autocycle [1 Rear Wheel]'                    then 'unknown'
  when v.body ilike 'Motorcycle - Moped'                                                                        then 'unknown'
  when v.body ilike 'Motorcycle - Cross Country'                                                                then 'unknown'
  when v.body ilike 'Motorcycle - Underbone'                                                                    then 'unknown'
  when v.body ilike 'Motorcycle - Competition'                                                                  then 'unknown'
  when v.body ilike 'Motorcycle - Three Wheeled, Unknown Enclosure or Autocycle, Unknown Enclosure'             then 'unknown'
  when v.body ilike 'Motorcycle - Unknown Body Class'                                                           then 'unknown'
  when v.body ilike 'Off-Road Vehicle - All-Terrain Vehicle [ATV] (Motorcycle-Style)'                           then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Dirt Bike/Off-Road'                                                     then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Enduro (Off-road long distance racing)'                                 then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Go-Kart'                                                                then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Snowmobile'                                                             then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Multipurpose Off-Highway Utility Vehicle [MOHUV] or Recreational Off-Highway Vehicle [ROV]' then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Motocross (Off-road short distance, closed track racing)'               then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Golf Cart'                                                              then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Farm Equipment'                                                         then 'unknown'
  when v.body ilike 'Off-Road Vehicle - Construction Equipment'                                                 then 'unknown'
  else v.body
end
where v.body is not null and v.body <> '';

-- Per-generation overrides (v0.2 spec names these as the known mislabels).
update public.variants v
set body = 'coupe'
from public.generations g
where v.generation_id = g.id
  and g.make = 'PORSCHE' and g.model_family = 'Cayman' and g.generation_code = '987';

update public.variants v
set body = 'wagon'
from public.generations g
where v.generation_id = g.id
  and g.make = 'AUDI' and g.model_family = 'A4 allroad' and g.generation_code = 'B9';

-- Enforce canonical values. NULL stays allowed (missing is a real state).
alter table public.variants
  drop constraint if exists variants_body_chk,
  add  constraint variants_body_chk
    check (body is null or body in
      ('coupe','convertible','sedan','hatchback','wagon','suv','truck','van','minivan','unknown'));

-- 3. Backfill the 14 sample variants' new columns + body provenance ------
-- Re-fetched 2026-11-14 via DecodeVinValuesExtended (1s spacing, no key).
-- vin_pattern is the join key (positions 1-8 + 10).
-- engine_configuration: vPIC EngineConfiguration ('V-Shaped' -> 'v'),
--   else 'none' for BEV (ID. Buzz), else 'unknown'.
-- aspiration: vPIC Turbo='Yes' -> 'turbo', else 'none' for BEV, else 'unknown'.
-- body: 'vpic' when the canonical value came from BodyClass above,
--   'override' when the per-generation override set it (987 Cayman,
--   B9 A4 allroad).
update public.variants v
set engine_configuration = src.cfg,
    aspiration           = src.asp,
    provenance = coalesce(v.provenance, '{}'::jsonb) || jsonb_build_object(
      'engine_configuration', jsonb_build_object(
        'source', 'vpic',
        'value_raw', src.cfg_raw,
        'fetched_at', '2026-11-14'),
      'aspiration', jsonb_build_object(
        'source', 'vpic',
        'value_raw', src.asp_raw,
        'fetched_at', '2026-11-14'),
      'body', jsonb_build_object(
        'source', src.body_src,
        'value_raw', src.body_raw,
        'fetched_at', '2026-11-14')
    )
from (values
  -- vin_pattern, cfg,       asp,       cfg_raw,    asp_raw,  body_src,   body_raw
  ('3MW5U7J0M', 'unknown', 'unknown', '',         '',       'vpic',     'Sedan/Saloon'),
  ('KMTG54TEP', 'unknown', 'turbo',   '',         'Yes',    'vpic',     'Sedan/Saloon'),
  ('JTEBU4BFE', 'v',       'unknown', 'V-Shaped', '',       'vpic',     'Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]'),
  ('WBY2Z2C5G', 'unknown', 'unknown', '',         '',       'vpic',     'Coupe'),
  ('JN1AR54F9', 'unknown', 'unknown', '',         '',       'vpic',     'Coupe'),
  ('1FTFW1RGK', 'v',       'turbo',   'V-Shaped', 'Yes',    'vpic',     'Pickup'),
  ('3VWJL7ATD', 'unknown', 'unknown', '',         '',       'vpic',     'Hatchback/Liftback/Notchback'),
  ('WVG5WVEBS', 'none',    'none',    '',         '',       'vpic',     'Minivan'),
  ('WA18AAF4R', 'unknown', 'turbo',   '',         'Yes',    'override', 'Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]'),
  ('ZFFDU57A4', 'v',       'unknown', 'V-Shaped', '',       'vpic',     'Coupe'),
  ('1B3JZ65Z8', 'v',       'unknown', 'V-Shaped', '',       'vpic',     'Convertible/Cabriolet'),
  ('WZ1DB2G0P', 'unknown', 'unknown', '',         '',       'vpic',     'Coupe'),
  ('WP0AB2986', 'unknown', 'unknown', '',         '',       'override', 'Coupe'),
  ('JT8BH28FV', 'v',       'unknown', 'V-Shaped', '',       'vpic',     'Sedan/Saloon')
) as src(vin_pattern, cfg, asp, cfg_raw, asp_raw, body_src, body_raw)
join public.vin_patterns p on p.vin_pattern = src.vin_pattern
where v.id = p.variant_id;

-- Fill the two variant bodies that were NULL before this migration and
-- for which the fresh vPIC decode now gives a value (Supra 2.0 -> coupe,
-- LS 400 -> sedan). The CASE above only touches rows with a non-null
-- body string; these two had NULL on disk pre-migration.
update public.variants v
set body = 'coupe'
from public.vin_patterns p
where v.id = p.variant_id and p.vin_pattern = 'WZ1DB2G0P' and v.body is null;

update public.variants v
set body = 'sedan'
from public.vin_patterns p
where v.id = p.variant_id and p.vin_pattern = 'JT8BH28FV' and v.body is null;

-- 4. commonness_snapshots: no as_of default, no UPDATE/DELETE/TRUNCATE --
alter table public.commonness_snapshots
  alter column as_of drop default;

create or replace function public.block_commonness_mutation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception
    'commonness_snapshots is append-only (D45); UPDATE/DELETE/TRUNCATE blocked';
end;
$$;

drop trigger if exists commonness_snapshots_block_update on public.commonness_snapshots;
create trigger commonness_snapshots_block_update
  before update on public.commonness_snapshots
  for each row execute function public.block_commonness_mutation();

drop trigger if exists commonness_snapshots_block_delete on public.commonness_snapshots;
create trigger commonness_snapshots_block_delete
  before delete on public.commonness_snapshots
  for each row execute function public.block_commonness_mutation();

drop trigger if exists commonness_snapshots_block_truncate on public.commonness_snapshots;
create trigger commonness_snapshots_block_truncate
  before truncate on public.commonness_snapshots
  for each statement execute function public.block_commonness_mutation();

commit;
