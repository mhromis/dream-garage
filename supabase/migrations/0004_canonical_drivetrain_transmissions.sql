-- Dream Garage v0.2 migration 0004 (see docs/specs/v0.2-catalog-and-sleeper-agents.md and D55).
--
-- Brings variants.drivetrain and variants.transmissions_available onto
-- the same canonical form that the write path produces for new rows.
-- Values sourced ONLY from on-disk data (saved Autotrader page.html
-- from Spike 2, on-disk vPIC decode cache) and live EPA fueleconomy.gov
-- calls made with Max's go-ahead at 2026-11-16. No AI calls, no
-- hand-converted-from-knowledge values.
--
-- 1. drivetrain: enum {rwd, fwd, awd, 4wd, null} with a CHECK
--    constraint. Values for the 14 Spike 2 rows come from each
--    listing's Autotrader driveType.description; the body column
--    splits 4WD from AWD (truck/suv -> 4wd, passenger -> awd). vPIC's
--    raw value is kept in provenance.drivetrain.value_raw.
--
-- 2. transmissions_available: D43 codes produced by
--    web/src/lib/epa/fueleconomy.ts normalizeTransmission from live
--    EPA fueleconomy.gov strings (see outputs/v0.2/epa-transmissions.md).
--    Falls back to vPIC TransmissionStyle (via normalizeVpicTransmission)
--    when EPA returned no options for that year/make/model. Empty
--    stays empty.
--
-- EPA quirks worth noting (NOT fixed by this migration -- post-migration
-- curation if you want them):
--   - GT-R Premium (id=5): EPA files the GR6 DCT as "Automatic (S6)"
--     -> SA6. Physically it is an automated manual (AM). Leaving as SA6.
--   - Challenge Stradale (id=10): EPA's model "360" conflates the
--     Modena (manual or F1-SMG) with the CS (F1-SMG only), so [M6, SA6]
--     overstates the CS by including M6. EPA has no trim granularity
--     here. check_me is set on this row's provenance.
-- Library fixes landed in commit 4 before this migration runs:
--   - pickModelVariants: trim matches take priority over family
--     matches (fallback only when no trim match); accepts a drivetrain
--     hint and drops candidates that contradict it (an awd/4wd car
--     rejects 2WD/RWD/FWD names, etc.); hyphen-tolerant glued family
--     token ("F-150" -> "f150") lets EPA names like "F150 RAPTOR 4WD"
--     match. Tests cover trim-priority, drivetrain-reject, and the
--     unknown-drivetrain / fallback paths.
--   - The engine filter (displ + cylinders) is exercised in tests with
--     the 2.0 I4 vs 3.0 I6 case; it drops the 3.0 manual when the hint
--     is 2.0 I4.
-- With those fixes, the targeted re-runs returned EPA data for ids 1
-- (M340i -> SA8 from "M340i"), 6 (Raptor -> SA10 from "F150 RAPTOR 4WD"
-- alone, 2WD base-truck filtered out), and 12 (Supra 2.0 -> SA8 only,
-- 3.0 I6 manual filtered out by the engine hint).

begin;

-- 1. drivetrain ---------------------------------------------------------

update public.variants set
  drivetrain = 'rwd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','rwd','value_raw','2 wheel drive - rear','migration','0004'))
  where id in (1, 2, 10);

update public.variants set
  drivetrain = 'rwd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','rwd','value_raw','2 wheel drive - rear','vpic_value_raw','RWD/Rear-Wheel Drive','migration','0004'))
  where id in (8, 11);

update public.variants set
  drivetrain = 'fwd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','fwd','value_raw','2 wheel drive - front','migration','0004'))
  where id = 7;

update public.variants set
  drivetrain = 'awd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','awd','value_raw','All wheel drive','migration','0004'))
  where id = 4;

update public.variants set
  drivetrain = 'awd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','awd','value_raw','All wheel drive','vpic_value_raw','4WD/4-Wheel Drive/4x4','note','passenger body: listing AWD overrides vPIC 4WD','migration','0004'))
  where id = 5;

update public.variants set
  drivetrain = 'awd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','awd','value_raw','All wheel drive','vpic_value_raw','AWD/All-Wheel Drive','migration','0004'))
  where id = 9;

update public.variants set
  drivetrain = '4wd',
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','listing','value','4wd','value_raw','4 wheel drive','vpic_value_raw','4WD/4-Wheel Drive/4x4','migration','0004'))
  where id in (3, 6);

-- ids 12, 13, 14: no Spike 2 data; leave drivetrain null, record gap.
update public.variants set
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('drivetrain',
    jsonb_build_object('source','none','value',null,'note','no spike-2 listing on disk; left null','migration','0004'))
  where id in (12, 13, 14);

-- id 58 (G8 GXP preflight): drivetrain is already canonical 'rwd' with
-- listing provenance from the preflight. Leave untouched.

-- Now the CHECK: any remaining non-canonical value will fail here.
alter table public.variants
  add constraint variants_drivetrain_chk
  check (drivetrain is null or drivetrain in ('rwd','fwd','awd','4wd'));

-- 2. transmissions_available -------------------------------------------
-- Each row: codes derived from EPA fueleconomy.gov strings observed
-- 2026-11-16, run through web/src/lib/epa/fueleconomy.ts
-- normalizeTransmission. vPIC fallback when EPA was empty, run through
-- web/src/lib/catalog/write.ts normalizeVpicTransmission.

update public.variants set
  transmissions_available = array['SA8']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['SA8'],'epa_probed',array['Automatic (S8)','Automatic (S8)'],'epa_model_used','M340i','old_value',array['SA'],'migration','0004'))
  where id = 1;

update public.variants set
  transmissions_available = array['SA8']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['SA8'],'epa_probed',array['Automatic (S8)','Automatic (S8)'],'old_value',array[]::text[],'migration','0004'))
  where id = 2;

update public.variants set
  transmissions_available = array['A5','M6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['A5','M6'],'epa_probed',array['Automatic 5-spd','Automatic 5-spd','Manual 6-spd'],'old_value',array['A','M'],'migration','0004'))
  where id = 3;

update public.variants set
  transmissions_available = array['A6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['A6'],'epa_probed',array['Automatic 6-spd'],'old_value',array['A'],'migration','0004'))
  where id = 4;

update public.variants set
  transmissions_available = array['SA6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['SA6'],'epa_probed',array['Automatic (S6)'],'note','EPA classifies GR6 DCT as (S6) not (AM6); keeping EPA label','old_value',array[]::text[],'migration','0004'))
  where id = 5;

update public.variants set
  transmissions_available = array['SA10']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['SA10'],'epa_probed',array['Automatic (S10)'],'epa_models_used',array['F150 RAPTOR 4WD'],'note','trim-match priority + 4WD drivetrain filter narrowed candidates to F150 RAPTOR 4WD (every Raptor is 4WD)','old_value',array['Automatic'],'migration','0004'))
  where id = 6;

update public.variants set
  transmissions_available = array['AM6','M6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['AM6','M6'],'epa_probed',array['Automatic (AM-S6)','Automatic (AM-S6)','Manual 6-spd','Manual 6-spd'],'old_value',array['AMS','M'],'migration','0004'))
  where id = 7;

update public.variants set
  transmissions_available = array['A1']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['A1'],'epa_probed',array['Automatic (A1)'],'note','BEV single-speed direct drive','old_value',array['A','OT'],'migration','0004'))
  where id = 8;

update public.variants set
  transmissions_available = array['AM7']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['AM7'],'epa_probed',array['Automatic (AM-S7)'],'old_value',array['Automatic'],'migration','0004'))
  where id = 9;

update public.variants set
  transmissions_available = array['M6','SA6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['M6','SA6'],'epa_probed',array['Automatic (S6)','Automatic (S6)','Manual 6-spd'],'check_me',true,'note','EPA model "360" cannot separate Challenge Stradale (F1 only) from 360 Modena (M or F1); M6 is a false positive for the CS trim. Keep both until manually curated.','old_value',array[]::text[],'migration','0004'))
  where id = 10;

update public.variants set
  transmissions_available = array['M6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['M6'],'epa_probed',array['Manual 6-spd','Manual 6-spd'],'old_value',array[]::text[],'migration','0004'))
  where id = 11;

update public.variants set
  transmissions_available = array['SA8']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['SA8'],'epa_probed',array['Automatic (S8)'],'epa_model_used','GR Supra','note','2.0 I4 engine hint from on-disk vPIC decode filtered out the 3.0 I6 manual','old_value',array[]::text[],'migration','0004'))
  where id = 12;

update public.variants set
  transmissions_available = array['A5','M6']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['A5','M6'],'epa_probed',array['Automatic 5-spd','Manual 6-spd'],'old_value',array[]::text[],'migration','0004'))
  where id = 13;

update public.variants set
  transmissions_available = array['A4']::text[],
  provenance = coalesce(provenance,'{}'::jsonb) || jsonb_build_object('transmissions_available',
    jsonb_build_object('source','epa_fueleconomy','codes',array['A4'],'epa_probed',array['Automatic 4-spd'],'old_value',array[]::text[],'migration','0004'))
  where id = 14;

-- id 58 G8 GXP: already canonical [M6, SA6] from the preflight; leave.

commit;
