# Rows 31 and 36: exact engine hint sent to AI and which backbone row it came from

Report-only. Max asked: "Show the exact engine hint each prompt
received and which backbone row it came from. If the hint was the
wrong trim's engine, say so."

The step_c selector picks one primary backbone row per truth row and
builds the AI engine hint from it. Both rows failed in Step D because
of how step_c narrowed the backbone candidates.

## Row 31 - 2008 Honda Civic Si (truth 2.0 L, 197 hp)

### Engine hint in the prompt
    displacement_l=1.8, cylinders=4, trans_code='A5'

### Backbone row the hint was built from (bb[0])
    model_raw='Civic'  displ_l=1.8  cyl=4  trany='Automatic 5-spd'  s_charger=-  t_charger=-

### All 2008 Civic backbone rows after step_c narrowing (displ within +-0.2 L of truth 2.0, cyl=4)
1. Civic              1.8 L  Automatic 5-spd
2. Civic              1.8 L  Manual 5-spd
3. Civic              1.8 L  Automatic variable gear ratios
4. Civic              2.0 L  Manual 6-spd  (the K20 Si)

### Finding
**Wrong trim's engine.** The 1.8 L / 2.0 L split in the 2008 Civic
line represents LX/EX (1.8 L R18, 140 hp) vs Si (2.0 L K20, 197 hp).
The step_c narrow filter accepts `|1.8 - 2.0| = 0.2` as within
tolerance, so all four rows survive; the sort order keeps bb[0] as
the 1.8 L automatic (base Civic). The AI prompt gets the base
Civic's engine fingerprint, not the Si's.

AI did NOT recover. AI returned hp=140 (base Civic R18), following
the engine hint. Its `notes` field flagged the conflict explicitly:
"The 1.8L i-VTEC (140 hp, 5-speed auto/manual) is a base Civic
engine, not the Si's; the 2008 Civic Si uses a 2.0L 197 hp
engine" - the model recognized the hint was the wrong trim but
still answered the hint's engine instead of the truth trim's. The
Step D score for row 31 is off, not within 2%; prior report text
saying the AI recovered was wrong.

## Row 36 - 2012 Subaru WRX STI (truth 2.5 L, 305 hp)

### Engine hint in the prompt
    displacement_l=2.5, cylinders=4, trans_code='M5'

### Backbone row the hint was built from (bb[0])
    model_raw='Impreza AWD'  displ_l=2.5  cyl=4  trany='Manual 5-spd'  t_charger=T

### All 2012 Impreza AWD backbone rows after step_c narrowing
1. Impreza AWD                           2.5 L  Manual 5-spd  (base WRX, 265 hp)
2. Impreza AWD                           2.5 L  Manual 6-spd  (WRX STI,  305 hp)
3. Impreza Wagon/Outback Sport AWD       2.5 L  Manual 5-spd
4. Impreza Wagon/Outback Sport AWD       2.5 L  Manual 6-spd

### Finding
**Wrong transmission tier of the same trim**, and the displacement
hint cannot disambiguate. The 2012 WRX base and STI share the same
backbone model name `Impreza AWD`, the same 2.5 L and 4 cyl, and
the same t_charger=T flag. They differ only by transmission - M5
for the base WRX, M6 for the STI. step_c picks bb[0] (sorted),
which is M5, i.e. the base WRX record. The AI prompt therefore
hints the 2.5 L M5 engine - the base WRX's drivetrain, not the
STI's.

AI returned 265 hp (base WRX). Hint was the base WRX's engine
fingerprint; AI followed the hint. Unlike row 31 the AI had no way
to tell which trim was meant without a transmission or trim signal
it did not receive.

## What the two rows show

- Row 31: displacement tolerance in step_c lets a sibling engine
  win bb[0] when the narrow is loose (0.2 L).
- Row 36: when sibling trims share displacement and cylinders and
  only the transmission differs, step_c has no signal to pick the
  right one.

Not applied here. Possible step_c fixes (report-only):

1. Tighten step_c narrow to |diff_L| < 0.1 L when both candidates
   are on the same backbone model. Row 31 would drop the 1.8 L rows
   and bb[0] would become the 2.0 L Si. Row 36 is untouched.
2. Narrow on backbone trany against truth.transmissions_offered
   when truth names a single transmission for the trim. Row 36's
   truth has transmissions_offered=`M6`; bb[1] (M6) would win.

These are step_c selection changes only; they do not touch the join.
