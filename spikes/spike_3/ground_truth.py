"""Ground-truth horsepower and curb weight for the 14 sample cars.

Compiled from published manufacturer specs (press kits, brochures, spec
sheets) at the model level. Each entry carries a one-line source and a
confidence tag. Marked `check_me: True` where I am not fully confident --
those need human verification before the catalog values are treated as
authoritative. This file is the fixed yardstick that every source
(vPIC, EPA, AI-with-web-search) is scored against in the Spike 3 report.
"""
from __future__ import annotations

GROUND_TRUTH: dict[str, dict] = {
    # BMW M340i 2021 (G20). xDrive is 382 hp in US; RWD is the same; 3,820 lb curb per BMW press.
    "3MW5U7J05M8B33699": {
        "horsepower": 382,
        "curb_weight_lb": 3820,
        "source": "BMW USA 2021 M340i Sedan press specs; B58 3.0L turbo six, 382 hp @ 5500 rpm; 3,820 lb curb (RWD)",
        "confidence": "high",
        "check_me": False,
    },
    # Genesis G70 3.3T 2023 (facelift). 365 hp twin-turbo V6; ~3,891 lb curb (RWD per MY23 spec sheet).
    "KMTG54TE8PU522961": {
        "horsepower": 365,
        "curb_weight_lb": 3891,
        "source": "Genesis USA 2023 G70 3.3T spec sheet; 3.3L twin-turbo V6, 365 hp; 3,891 lb curb (RWD)",
        "confidence": "high",
        "check_me": False,
    },
    # Toyota FJ Cruiser 2014. 1GR-FE 4.0L V6: 260 hp. Curb ~4,295 lb 4WD per Toyota brochure.
    "JTEBU4BF6EK194983": {
        "horsepower": 260,
        "curb_weight_lb": 4295,
        "source": "Toyota 2014 FJ Cruiser brochure; 4.0L V6, 260 hp @ 5600 rpm; 4,295 lb curb (4WD auto)",
        "confidence": "high",
        "check_me": False,
    },
    # BMW i8 2016 Coupe. Combined 357 hp (170 hp 1.5L turbo-3 + 141 hp e-motor). Curb 3,455 lb US.
    "WBY2Z2C52GV906292": {
        "horsepower": 357,
        "curb_weight_lb": 3455,
        "source": "BMW USA 2016 i8 Coupe specs; combined 357 hp (170 hp ICE + 141 hp motor); 3,455 lb curb",
        "confidence": "high",
        "check_me": False,
    },
    # Nissan GT-R Premium 2009 (R35). 480 hp for MY09; curb ~3,836 lb per Nissan.
    "JN1AR54F59M287205": {
        "horsepower": 480,
        "curb_weight_lb": 3836,
        "source": "Nissan 2009 GT-R Premium press kit; 3.8L twin-turbo V6, 480 hp @ 6400 rpm; 3,836 lb curb",
        "confidence": "high",
        "check_me": False,
    },
    # Ford F-150 Raptor 2019 (gen 2). 3.5L EcoBoost HO V6: 450 hp. Curb 5,525 lb (SuperCrew 4x4).
    "1FTFW1RG3KFA52883": {
        "horsepower": 450,
        "curb_weight_lb": 5525,
        "source": "Ford 2019 F-150 Raptor SuperCrew spec sheet; 3.5L EcoBoost HO, 450 hp @ 5000 rpm; 5,525 lb curb",
        "confidence": "high",
        "check_me": False,
    },
    # VW Beetle TDI 2013. 2.0L TDI: 140 hp. Curb ~3,034 lb (MY13 coupe DSG).
    "3VWJL7AT4DM874624": {
        "horsepower": 140,
        "curb_weight_lb": 3034,
        "source": "VW USA 2013 Beetle TDI specs; 2.0L TDI, 140 hp @ 4000 rpm; 3,034 lb curb (DSG coupe)",
        "confidence": "medium",
        "check_me": True,
    },
    # VW ID. Buzz 1st Edition 2025 (NA). This VIN's vPIC decode (Spike 2 #08)
    # reports DriveType=RWD and EngineHP=282, so this is the single-motor
    # RWD 1st Edition, not the AWD 4Motion. Curb ~5,988 lb for RWD per VW.
    "WVG5WVEB2SH609456": {
        "horsepower": 282,
        "curb_weight_lb": 5988,
        "source": "VW USA 2025 ID. Buzz Pro S 1st Edition RWD specs; 282 hp (201 kW) single-motor; ~5,988 lb curb. Drivetrain confirmed from this VIN's vPIC decode (RWD).",
        "confidence": "medium",
        "check_me": False,
    },
    # Audi A4 allroad 2024 (B9.5). 2.0T 261 hp; ~3,847 lb curb per Audi press.
    "WA18AAF46RA982022": {
        "horsepower": 261,
        "curb_weight_lb": 3847,
        "source": "Audi USA 2024 A4 allroad quattro Premium Plus specs; 2.0T, 261 hp; 3,847 lb curb",
        "confidence": "medium",
        "check_me": True,
    },
    # Ferrari 360 Challenge Stradale 2004. Ferrari publishes 425 PS = 419 hp SAE.
    # We store SAE net horsepower (US convention) across the catalog.
    # Dry weight 2,822 lb; curb ~3,064 lb with fluids+fuel.
    "ZFFDU57A640620134": {
        "horsepower": 419,
        "curb_weight_lb": 3064,
        "source": "Ferrari 360 Challenge Stradale press kit; 3.6L V8, 425 PS = 419 hp SAE net; 2,822 lb dry / ~3,064 lb curb",
        "confidence": "medium",
        "check_me": True,
    },
    # Dodge Viper SRT-10 2008. 600 hp 8.4L V10 (MY08 uprate). Curb ~3,454 lb coupe.
    "1B3JZ65Z58V312254": {
        "horsepower": 600,
        "curb_weight_lb": 3460,
        "source": "Dodge SRT 2008 Viper SRT-10 press kit; 8.4L V10, 600 hp @ 6100 rpm; ~3,460 lb curb",
        "confidence": "medium",
        "check_me": True,
    },
    # Toyota Supra 2.0 2023. B48 2.0L turbo: 255 hp. Curb 3,181 lb per Toyota.
    "WZ1DB2G08PW367900": {
        "horsepower": 255,
        "curb_weight_lb": 3181,
        "source": "Toyota 2023 GR Supra 2.0 specs; B48 2.0T, 255 hp; 3,181 lb curb",
        "confidence": "high",
        "check_me": False,
    },
    # Porsche Cayman S 2006 (987.1). M97 3.4L flat-6: 295 hp. Curb ~2,998 lb.
    "WP0AB298X6U484859": {
        "horsepower": 295,
        "curb_weight_lb": 2998,
        "source": "Porsche 2006 Cayman S (987.1) specs; 3.4L flat-6, 295 hp @ 6250 rpm; ~2,998 lb curb (manual)",
        "confidence": "medium",
        "check_me": True,
    },
    # Lexus LS 400 1997 (UCF20). 1UZ-FE 4.0L V8: 260 hp SAE (290 hp came in 1998).
    # Curb 3,726 lb per the Cars.com 1997 LS 400 sedan spec page; an
    # owners' reference lists 3,650. We store the published spec (3,726).
    "JT8BH28FXV0856921": {
        "horsepower": 260,
        "curb_weight_lb": 3726,
        "source": "Lexus 1997 LS 400 sedan; 1UZ-FE 4.0L V8, 260 hp SAE; curb 3,726 lb (Cars.com 1997 LS 400 spec page; owners' reference lists 3,650)",
        "confidence": "medium",
        "check_me": False,
    },
}
