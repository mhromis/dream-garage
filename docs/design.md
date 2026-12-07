# Design Direction: Festival, Racing Livery

*Chosen Nov 3, 2026 (D40). Reference markup: `docs/design/livery-reference.html` (a static mock from the design canvas; read it for structure and values, don't run it).*

## The idea

A game screen with the sharpness of a racing-game garage (slanted tabs, italic display type, cut-corner cards, a boost-meter budget) dressed in **classic racing livery colors**: an off-white car with navy trim, a three-stripe band, red for attention, racing yellow for highlights. Punchy, not neon.

## Colors

| Token | Hex | Use |
|---|---|---|
| `ground` | `#F4F6F9` | Page background |
| `panel` | `#FFFFFF` | Cards |
| `ink` | `#0E1B33` | Text, borders, dark panels (budget, bay 1 image) |
| `ink-muted` | `#4A5870` | Labels, secondary text |
| `ink-soft` | `#3A4760` | Body copy on white |
| `stat` | `#EEF1F6` | Stat tiles inside cards |
| `meter-empty` | `#2A3B5C` | Unfilled budget segments (on navy) |
| `gold` | `#F5C518` | Highlights: week banner, class badge, last stretch of budget. Navy text on it |
| Stripes | see below | Top-of-page band and the diagonal band behind each car |

**Livery stripe sets** (stripe 1 / 2 / 3; stripe 3 doubles as the attention red):

| Livery | 1 | 2 | 3 |
|---|---|---|---|
| Martini (default) | `#0A1F44` | `#3B9BD8` | `#D7262E` |
| M Stripe | `#2C8FD6` | `#1D2F6F` | `#E0261B` |
| Le Mans GT | `#0E1B33` | `#1F5FBF` | `#C8202A` |

Keep the livery a single setting so it can be switched later. Light blues are for stripes only, never text.

## Type

- **Display:** Chakra Petch 700, *italic*, uppercase, tight line height (~0.92-1.0). Car names, challenge title, prices, numbers.
- **Labels:** Chakra Petch 500-600, uppercase, letter-spaced ~0.12em, 10-13px.
- **Body:** Barlow 400-600.
- Load via `next/font/google`.

## Shapes and signatures

- **Slant:** tabs, banners, buttons and meter segments use `skewX(-12deg)`, with the text inside counter-skewed so it stays upright.
- **Cut corner:** cards clip the top-right corner (28px); the budget panel clips bottom-right (18px).
- **Borders:** 1.5px solid `ink`. Square corners everywhere (no rounded cards).
- **Livery band:** an 8px three-stripe band across the very top of the page; inside each car's image panel, the same three stripes run diagonally (`skewY(-6deg)`) behind the car.
- **Alternating bays:** odd bays have a navy image panel with a white car; even bays a white panel with a navy car.
- **Budget meter:** 12 slanted segments. Spent = white, the last stretch before the limit = gold, remaining = `meter-empty`. Over budget = segments turn red.

## Card anatomy (filled)

1. Image panel (170px): bay label top-left, livery stripes, car image or silhouette.
2. Header: year + make (small, muted), model (display italic, large), class badge on the right (gold, slanted; shows "?" until scoring exists).
3. Three stat tiles: horsepower, miles, gearbox.
4. Footer rule, then price (display) and status on the right ("UNVERIFIED" in red, "VERIFIED" in ink, "PRICE UNKNOWN" in muted).

## States

| State | Look |
|---|---|
| Empty | Dashed 2px `ink` border, "BAY 0N", paste box ("Paste a listing link or VIN"), slanted ADD button in `ink` |
| Reading | Same frame as filled, image panel shows the livery stripes animating left to right, "READING…" |
| Needs VIN | Dashed border, "LOCKED: VIN NEEDED" (second line in red), plain-language reason, original link shown, VIN input, slanted red UNLOCK button |
| Error | Dashed border, "COULDN'T READ THIS" in red, reason, "TRY VIN" and "RETRY" buttons |
| Filled | As above |

## Don'ts

- No gradients, glows, or neon. No emoji. No rounded "app card" look.
- No marketplace or carmaker logos; no exact copies of real liveries (stripes are inspired, not traced).
- Keep text contrast at 4.5:1 or better; never put text on the light-blue stripe color.
