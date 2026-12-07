## Backbone (fueleconomy.gov vehicle file)

- inner file: `vehicles.csv` (encoding utf-8)
- rows: 50,647
- column count: 84
- columns: `barrels08, barrelsA08, charge120, charge240, city08, city08U, cityA08, cityA08U, cityCD, cityE, cityUF, co2, co2A, co2TailpipeAGpm, co2TailpipeGpm, comb08, comb08U, combA08, combA08U, combE, combinedCD, combinedUF, cylinders, displ, drive, engId, eng_dscr, feScore, fuelCost08, fuelCostA08, fuelType, fuelType1, ghgScore, ghgScoreA, highway08, highway08U, highwayA08, highwayA08U, highwayCD, highwayE, highwayUF, hlv, hpv, id, lv2, lv4, make, model, mpgData, phevBlended, pv2, pv4, range, rangeCity, rangeCityA, rangeHwy, rangeHwyA, trany, UCity, UCityA, UHighway, UHighwayA, VClass, year, youSaveSpend, baseModel, guzzler, trans_dscr, tCharger, sCharger, atvType, fuelType2, rangeA, evMotor, mfrCode, c240Dscr, charge240b, c240bDscr, createdOn, modifiedOn, startStop, phevCity, phevHwy, phevComb`

## TCL files

| year | format | size | encoding | rows | cols | has RHP col | has displ col | notes |
|---|---|---|---|---|---|---|---|---|
| 1984 | zip | 96,921 | utf-8 | 1653 | 0 | **no** | **no** | fixed-width (line lengths [168, 330, 360, 390, 420, 450, 480]); needs field-definitions PDF |
| 1985 | zip | 114,371 | utf-8 | 2010 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 420, 450]); needs field-definitions PDF |
| 1986 | zip | 77,528 | utf-8 | 1416 | 0 | **no** | **no** | fixed-width (line lengths [300, 330, 360, 390, 420, 450]); needs field-definitions PDF |
| 1987 | zip | 79,483 | utf-8 | 1489 | 0 | **no** | **no** | fixed-width (line lengths [300, 330, 360, 390, 420, 450]); needs field-definitions PDF |
| 1988 | zip | 74,682 | utf-8 | 1450 | 0 | **no** | **no** | fixed-width (line lengths [300, 330, 360, 390, 420]); needs field-definitions PDF |
| 1989 | zip | 76,145 | utf-8 | 1502 | 0 | **no** | **no** | fixed-width (line lengths [300, 330, 360, 390, 420]); needs field-definitions PDF |
| 1990 | zip | 80,848 | utf-8 | 1618 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 450]); needs field-definitions PDF |
| 1991 | zip | 84,755 | utf-8 | 1612 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 450]); needs field-definitions PDF |
| 1992 | zip | 77,661 | utf-8 | 1537 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390]); needs field-definitions PDF |
| 1993 | zip | 76,470 | utf-8 | 1503 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 420]); needs field-definitions PDF |
| 1994 | zip | 53,091 | utf-8 | 1242 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 450]); needs field-definitions PDF |
| 1995 | zip | 54,737 | utf-8 | 1376 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 420]); needs field-definitions PDF |
| 1996 | zip | 47,123 | utf-8 | 1149 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 420, 450]); needs field-definitions PDF |
| 1997 | zip | 40,285 | utf-8 | 964 | 0 | **no** | **no** | fixed-width (line lengths [330, 360, 390, 420, 450, 510]); needs field-definitions PDF |
| 1998 | zip | 74,800 | utf-8 | 2669 | 50 | yes | **no** |  |
| 1999 | zip | 76,562 | utf-8 | 2821 | 50 | yes | **no** |  |
| 2000 | csv | 519,265 | utf-8 | 2660 | 51 | yes | **no** |  |
| 2001 | csv | 480,846 | utf-8 | 2433 | 51 | yes | **no** |  |
| 2002 | csv | 497,420 | utf-8 | 2363 | 51 | yes | **no** |  |
| 2003 | csv | 554,319 | utf-8 | 2497 | 51 | yes | **no** |  |
| 2004 | csv | 559,976 | utf-8 | 2489 | 51 | yes | **no** |  |
| 2005 | csv | 602,433 | utf-8 | 2666 | 51 | yes | **no** |  |
| 2006 | csv | 604,922 | utf-8 | 2693 | 51 | yes | **no** |  |
| 2007 | csv | 637,338 | utf-8 | 2845 | 51 | yes | **no** |  |
| 2008 | csv | 673,142 | utf-8 | 3015 | 51 | yes | **no** |  |
| 2009 | csv | 636,893 | utf-8 | 2950 | 50 | yes | **no** |  |
| 2010 | csv | 1,315,169 | utf-8 | 3277 | 64 | yes | yes |  |
| 2011 | csv | 1,554,419 | utf-8 | 3762 | 64 | yes | yes |  |
| 2012 | csv | 1,636,374 | utf-8 | 4144 | 64 | yes | yes |  |
| 2013 | csv | 1,704,519 | utf-8 | 4261 | 64 | yes | yes |  |
| 2014 | csv | 2,252,205 | utf-8 | 4764 | 67 | yes | yes |  |
| 2015 | csv | 2,326,785 | utf-8 | 4832 | 67 | yes | yes |  |
| 2016 | csv | 2,264,105 | utf-8 | 4650 | 67 | yes | yes |  |
| 2017 | xlsx | 1,695,386 |  | 4685 | 67 | yes | yes |  |
| 2018 | xlsx | 1,708,810 |  | 4727 | 67 | yes | yes |  |
| 2019 | xlsx | 1,735,852 |  | 4719 | 67 | yes | yes |  |
| 2020 | xlsx | 1,638,671 |  | 4450 | 67 | yes | yes |  |
| 2021 | xlsx | 1,568,801 |  | 4265 | 67 | yes | yes |  |
| 2022 | xlsx | 1,643,974 |  | 4493 | 67 | yes | yes |  |
| 2023 | xlsx | 1,216,302 |  | 4521 | 67 | yes | yes |  |
| 2024 | xlsx | 1,533,005 |  | 4277 | 67 | yes | yes |  |
| 2025 | xlsx | 1,582,108 |  | 4287 | 67 | yes | yes |  |
| 2026 | xlsx | 1,441,771 |  | 3901 | 67 | yes | yes |  |

## TCL columns, one sample per era

### 1997 (zip)

_no header row detected_

### 1999 (zip)

- `yr`
- `mfr`
- `mfr name`
- `bidx`
- `vid`
- `cfg`
- `carline`
- `car/truck`
- `cid`
- `police`
- `rhp`
- `ec1`
- `ec2`
- `ec3`
- `ec4`
- `ec5`
- `evc`
- `trns`
- `drv`
- `od`
- `etw`
- `cmp`
- `axle`
- `n/v`
- `a/c`
- `dhp`
- `sil`
- `prc`
- `prp`
- `tnum`
- `fuel`
- `C/H`
- `avcd`
- `wt`
- `hc`
- `co`
- `co2`
- `nox`
- `pm`
- `mpg`
- `target-a`
- `target-b`
- `target-c`
- `set-a`
- `set-b`
- `set-c`
- `engine code`
- `eng family`
- `valves/cyl`
- `mfr coastdown time`

### 2000 (csv)

- `MDLYR_DT`
- `VI_MFR_CD`
- `VI_MFR_NM`
- `GBE_INDX_NUM`
- `OV_ID`
- `VC_CNFG_NUM`
- `CL_NM`
- `CLS_TYP_CD`
- `GBE_CID_MSR`
- `GBE_PLC_IND_CD`
- `VC_RTD_HP_MSR`
- `ECS_CD`
- `ECS_CD_0`
- `ECS_CD_1`
- `ECS_CD_2`
- `ECS_CD_3`
- `EVCS_CD`
- `TRNS`
- `DRV_SYS_CD`
- `TOD_CD`
- `VC_DSN_ETW_MSR`
- `VC_CMPRSN_RAT_MSR`
- `VC_AXLE_RAT_MSR`
- `VC_NV_RAT_MSR`
- `TPF_ACHP_IND_CD`
- `TPF_DYNO_HP_MSR`
- `SIL_CD`
- `TST_PRC_CD`
- `TST_PRPS_CD`
- `TST_NUM_ID`
- `Test Originator`
- `VEH_FL_TYP_CD`
- `CH_CD`
- `AVRG_CD`
- `GT_WT_MSR`
- `CMYT_HC_FE_MSR`
- `CMYT_CO_FE_MSR`
- `CMYT_CO2_FE_MSR`
- `CMYT_NOX_MSR`
- `CMYT_PM_MSR`
- `GT_RND_ADJ_QTY`
- `TPF_DYN_TRK_A_MSR`
- `TPF_DYN_TRK_B_MSR`
- `TPF_DYN_TRK_C_MSR`
- `TPF_EDYN_TRK_A_MSR`
- `TPF_EDYN_TRK_B_MSR`
- `TPF_EDYN_TRK_C_MSR`
- `ENG_CD`
- `EF_ID`
- `VC_CYL_CNT`
- `TPF_MFR_CSTDN_MSR`

### 2008 (csv)

- `MDLYR_DT`
- `VI_MFR_CD`
- `VI_MFR_NM`
- `GBE_INDX_NUM`
- `OV_ID`
- `VC_CNFG_NUM`
- `CL_NM`
- `CLS_TYP_CD`
- `GBE_CID_MSR`
- `GBE_PLC_IND_CD`
- `VC_RTD_HP_MSR`
- `ECS_CD`
- `ECS_CD_0`
- `ECS_CD_1`
- `ECS_CD_2`
- `ECS_CD_3`
- `EVCS_CD`
- `TRNS`
- `DRV_SYS_CD`
- `TOD_CD`
- `VC_DSN_ETW_MSR`
- `VC_CMPRSN_RAT_MSR`
- `VC_AXLE_RAT_MSR`
- `VC_NV_RAT_MSR`
- `TPF_ACHP_IND_CD`
- `TPF_DYNO_HP_MSR`
- `SIL_CD`
- `TST_PRC_CD`
- `TST_PRPS_CD`
- `TST_NUM_ID`
- `Test Originator`
- `VEH_FL_TYP_CD`
- `CH_CD`
- `AVRG_CD`
- `GT_WT_MSR`
- `CMYT_HC_FE_MSR`
- `CMYT_CO_FE_MSR`
- `CMYT_CO2_FE_MSR`
- `CMYT_NOX_MSR`
- `CMYT_PM_MSR`
- `GT_RND_ADJ_QTY`
- `TPF_DYN_TRK_A_MSR`
- `TPF_DYN_TRK_B_MSR`
- `TPF_DYN_TRK_C_MSR`
- `TPF_EDYN_TRK_A_MSR`
- `TPF_EDYN_TRK_B_MSR`
- `TPF_EDYN_TRK_C_MSR`
- `ENG_CD`
- `EF_ID`
- `VC_CYL_CNT`
- `TPF_MFR_CSTDN_MSR`

### 2009 (csv)

- `MDLYR_DT`
- `VI_MFR_CD`
- `VI_MFR_NM`
- `GBE_INDX_NUM`
- `OV_ID`
- `VC_CNFG_NUM`
- `CL_NM`
- `CLS_TYP_CD`
- `GBE_CID_MSR`
- `GBE_PLC_IND_CD`
- `VC_RTD_HP_MSR`
- `ECS_CD`
- `ECS_CD_0`
- `ECS_CD_1`
- `ECS_CD_2`
- `ECS_CD_3`
- `EVCS_CD`
- `TRNS`
- `DRV_SYS_CD`
- `TOD_CD`
- `VC_DSN_ETW_MSR`
- `VC_CMPRSN_RAT_MSR`
- `VC_AXLE_RAT_MSR`
- `VC_NV_RAT_MSR`
- `TPF_ACHP_IND_CD`
- `TPF_DYNO_HP_MSR`
- `SIL_CD`
- `TST_PRC_CD`
- `TST_PRPS_CD`
- `TST_NUM_ID`
- `VEH_FL_TYP_CD`
- `CH_CD`
- `AVRG_CD`
- `GT_WT_MSR`
- `CMYT_HC_FE_MSR`
- `CMYT_CO_FE_MSR`
- `CMYT_CO2_FE_MSR`
- `CMYT_NOX_MSR`
- `CMYT_PM_MSR`
- `GT_RND_ADJ_QTY`
- `TPF_DYN_TRK_A_MSR`
- `TPF_DYN_TRK_B_MSR`
- `TPF_DYN_TRK_C_MSR`
- `TPF_EDYN_TRK_A_MSR`
- `TPF_EDYN_TRK_B_MSR`
- `TPF_EDYN_TRK_C_MSR`
- `ENG_CD`
- `EF_ID`
- `VC_CYL_CNT`
- `TPF_MFR_CSTDN_MSR`

### 2016 (csv)

- `Model Year`
- `Vehicle Manufacturer Name`
- `Veh Mfr Code`
- `Represented Test Veh Make`
- `Represented Test Veh Model`
- `Test Vehicle ID`
- `Test Veh Configuration #`
- `Test Veh Displacement (L)`
- `Actual Tested Testgroup`
- `Vehicle Type`
- `Rated Horsepower`
- `# of Cylinders and Rotors`
- `Engine Code`
- `Tested Transmission Type Code`
- `Tested Transmission Type`
- `# of Gears`
- `Transmission Lockup?`
- `Drive System Code`
- `Drive System Description`
- `Transmission Overdrive Code`
- `Transmission Overdrive Desc`
- `Equivalent Test Weight (lbs.)`
- `Axle Ratio`
- `N/V Ratio`
- `Shift Indicator Light Use Cd`
- `Shift Indicator Light Use Desc`
- `Test Number`
- `Test Originator`
- `Analytically Derived FE?`
- `ADFE Test Number`
- `ADFE Total Road Load HP`
- `ADFE Equiv. Test Weight (lbs.)`
- `ADFE N/V Ratio`
- `Test Procedure Cd`
- `Test Procedure Description`
- `Test Fuel Type Cd`
- `Test Fuel Type Description`
- `Test Category`
- `THC (g/mi)`
- `CO (g/mi)`
- `CO2 (g/mi)`
- `NOx (g/mi)`
- `PM (g/mi)`
- `CH4 (g/mi)`
- `N2O (g/mi)`
- `RND_ADJ_FE`
- `FE_UNIT`
- `FE Bag 1`
- `FE Bag 2`
- `FE Bag 3`
- `FE Bag 4`
- `DT-Inertia Work Ratio Rating`
- `DT-Absolute Speed Change Ratg`
- `DT-Energy Economy Rating`
- `Target Coef A (lbf)`
- `Target Coef B (lbf/mph)`
- `Target Coef C (lbf/mph**2)`
- `Set Coef A (lbf)`
- `Set Coef B (lbf/mph)`
- `Set Coef C (lbf/mph**2)`
- `Aftertreatment Device Cd`
- `Aftertreatment Device Desc`
- `Police - Emergency Vehicle?`
- `Averaging Group ID`
- `Averaging Weighting Factor`
- `Averaging Method Cd`
- `Averging Method Desc`

### 2017 (xlsx)

- `Model Year`
- `Vehicle Manufacturer Name`
- `Veh Mfr Code`
- `Represented Test Veh Make`
- `Represented Test Veh Model`
- `Test Vehicle ID`
- `Test Veh Configuration #`
- `Test Veh Displacement (L)`
- `Actual Tested Testgroup`
- `Vehicle Type`
- `Rated Horsepower`
- `# of Cylinders and Rotors`
- `Engine Code`
- `Tested Transmission Type Code`
- `Tested Transmission Type`
- `# of Gears`
- `Transmission Lockup?`
- `Drive System Code`
- `Drive System Description`
- `Transmission Overdrive Code`
- `Transmission Overdrive Desc`
- `Equivalent Test Weight (lbs.)`
- `Axle Ratio`
- `N/V Ratio`
- `Shift Indicator Light Use Cd`
- `Shift Indicator Light Use Desc`
- `Test Number`
- `Test Originator`
- `Analytically Derived FE?`
- `ADFE Test Number`
- `ADFE Total Road Load HP`
- `ADFE Equiv. Test Weight (lbs.)`
- `ADFE N/V Ratio`
- `Test Procedure Cd`
- `Test Procedure Description`
- `Test Fuel Type Cd`
- `Test Fuel Type Description`
- `Test Category`
- `THC (g/mi)`
- `CO (g/mi)`
- `CO2 (g/mi)`
- `NOx (g/mi)`
- `PM (g/mi)`
- `CH4 (g/mi)`
- `N2O (g/mi)`
- `RND_ADJ_FE`
- `FE_UNIT`
- `FE Bag 1`
- `FE Bag 2`
- `FE Bag 3`
- `FE Bag 4`
- `DT-Inertia Work Ratio Rating`
- `DT-Absolute Speed Change Ratg`
- `DT-Energy Economy Rating`
- `Target Coef A (lbf)`
- `Target Coef B (lbf/mph)`
- `Target Coef C (lbf/mph**2)`
- `Set Coef A (lbf)`
- `Set Coef B (lbf/mph)`
- `Set Coef C (lbf/mph**2)`
- `Aftertreatment Device Cd`
- `Aftertreatment Device Desc`
- `Police - Emergency Vehicle?`
- `Averaging Group ID`
- `Averaging Weighting Factor`
- `Averaging Method Cd`
- `Averging Method Desc`

### 2021 (xlsx)

- `Model Year`
- `Vehicle Manufacturer Name`
- `Veh Mfr Code`
- `Represented Test Veh Make`
- `Represented Test Veh Model`
- `Test Vehicle ID`
- `Test Veh Configuration #`
- `Test Veh Displacement (L)`
- `Actual Tested Testgroup`
- `Vehicle Type`
- `Rated Horsepower`
- `# of Cylinders and Rotors`
- `Engine Code`
- `Tested Transmission Type Code`
- `Tested Transmission Type`
- `# of Gears`
- `Transmission Lockup?`
- `Drive System Code`
- `Drive System Description`
- `Transmission Overdrive Code`
- `Transmission Overdrive Desc`
- `Equivalent Test Weight (lbs.)`
- `Axle Ratio`
- `N/V Ratio`
- `Shift Indicator Light Use Cd`
- `Shift Indicator Light Use Desc`
- `Test Number`
- `Test Originator`
- `Analytically Derived FE?`
- `ADFE Test Number`
- `ADFE Total Road Load HP`
- `ADFE Equiv. Test Weight (lbs.)`
- `ADFE N/V Ratio`
- `Test Procedure Cd`
- `Test Procedure Description`
- `Test Fuel Type Cd`
- `Test Fuel Type Description`
- `Test Category`
- `THC (g/mi)`
- `CO (g/mi)`
- `CO2 (g/mi)`
- `NOx (g/mi)`
- `PM (g/mi)`
- `CH4 (g/mi)`
- `N2O (g/mi)`
- `RND_ADJ_FE`
- `FE_UNIT`
- `FE Bag 1`
- `FE Bag 2`
- `FE Bag 3`
- `FE Bag 4`
- `DT-Inertia Work Ratio Rating`
- `DT-Absolute Speed Change Ratg`
- `DT-Energy Economy Rating`
- `Target Coef A (lbf)`
- `Target Coef B (lbf/mph)`
- `Target Coef C (lbf/mph**2)`
- `Set Coef A (lbf)`
- `Set Coef B (lbf/mph)`
- `Set Coef C (lbf/mph**2)`
- `Aftertreatment Device Cd`
- `Aftertreatment Device Desc`
- `Police - Emergency Vehicle?`
- `Averaging Group ID`
- `Averaging Weighting Factor`
- `Averaging Method Cd`
- `Averging Method Desc`

### 2026 (xlsx)

- `Model Year`
- `Vehicle Manufacturer Name`
- `Veh Mfr Code`
- `Represented Test Veh Make`
- `Represented Test Veh Model`
- `Test Vehicle ID`
- `Test Veh Configuration #`
- `Test Veh Displacement (L)`
- `Actual Tested Testgroup`
- `Vehicle Type`
- `Rated Horsepower`
- `# of Cylinders and Rotors`
- `Engine Code`
- `Tested Transmission Type Code`
- `Tested Transmission Type`
- `# of Gears`
- `Transmission Lockup?`
- `Drive System Code`
- `Drive System Description`
- `Transmission Overdrive Code`
- `Transmission Overdrive Desc`
- `Equivalent Test Weight (lbs.)`
- `Axle Ratio`
- `N/V Ratio`
- `Shift Indicator Light Use Cd`
- `Shift Indicator Light Use Desc`
- `Test Number`
- `Test Originator`
- `Analytically Derived FE?`
- `ADFE Test Number`
- `ADFE Total Road Load HP`
- `ADFE Equiv. Test Weight (lbs.)`
- `ADFE N/V Ratio`
- `Test Procedure Cd`
- `Test Procedure Description`
- `Test Fuel Type Cd`
- `Test Fuel Type Description`
- `Test Category`
- `THC (g/mi)`
- `CO (g/mi)`
- `CO2 (g/mi)`
- `NOx (g/mi)`
- `PM (g/mi)`
- `CH4 (g/mi)`
- `N2O (g/mi)`
- `RND_ADJ_FE`
- `FE_UNIT`
- `FE Bag 1`
- `FE Bag 2`
- `FE Bag 3`
- `FE Bag 4`
- `DT-Inertia Work Ratio Rating`
- `DT-Absolute Speed Change Ratg`
- `DT-Energy Economy Rating`
- `Target Coef A (lbf)`
- `Target Coef B (lbf/mph)`
- `Target Coef C (lbf/mph**2)`
- `Set Coef A (lbf)`
- `Set Coef B (lbf/mph)`
- `Set Coef C (lbf/mph**2)`
- `Aftertreatment Device Cd`
- `Aftertreatment Device Desc`
- `Police - Emergency Vehicle?`
- `Averaging Group ID`
- `Averaging Weighting Factor`
- `Averaging Method Cd`
- `Averging Method Desc`
