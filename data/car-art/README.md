# Image bank

Static image set the game shows for cars the player builds. The
manifest (committed) names each entry; the image files (gitignored)
live under `images/`.

**Status (v0.1): stock photos are tabled.** Cards show body-style
silhouettes by default. The manifest, lookup and `pin` column stay as
the manual-override layer for cars we want illustrated by hand. Real
images will come back later via an on-demand, cached lookup (probably
a paid render service before launch). The Wikimedia Commons search
builder below is **experimental** and no longer part of the v0.1 plan;
use it only as a convenience for pre-populating a few manual entries.

## Files

- `manifest.json` (committed): every entry, enough to look up an image
  for a given year/make/model (+optional trim and color).
- `images/` (gitignored): the image files themselves. Ship them out of
  band; the repo stays small.
- `wishlist.csv` (gitignored, you create it): rows the builder script
  pulls from Wikimedia Commons.

## `manifest.json` shape

```json
{
  "entries": [
    {
      "id": "civic-fk8-2017-2021",
      "make": "Honda",
      "model": "Civic",
      "generation": "FK8 (Type R)",
      "trim": "Type R",
      "yearStart": 2017,
      "yearEnd": 2021,
      "color": "Championship White",
      "file": "civic-fk8-white.jpg",
      "alternates": ["civic-fk8-red.jpg"],
      "source": "https://commons.wikimedia.org/wiki/File:...",
      "author": "Alexander Migl",
      "license": "CC BY-SA 4.0"
    }
  ]
}
```

- `make` / `model` are matched case-insensitive.
- `yearStart` / `yearEnd` are inclusive; a single model year is
  `yearStart == yearEnd`.
- `trim` is optional. When present, lookup prefers an entry whose
  trim matches the listing's decoded trim (case-insensitive contains
  in either direction). A trim-less entry for the same model is the
  fallback.
- `color` is optional. When set and matching the listing color, this
  entry wins the color tiebreaker. The same can be done by naming an
  alternate file with the color token (e.g. `civic-fk8-red.jpg`);
  the lookup picks that file for a red listing.

## `wishlist.csv` shape

Header row, then one line per entry you want built:

```csv
make,model,generation,trim,yearStart,yearEnd,color,pin
Ford,Mustang,S197,Shelby GT500,2010,2014,Grabber Blue,
Honda,Civic,FK8,Type R,2017,2021,Championship White,https://commons.wikimedia.org/wiki/File:2018_Honda_Civic_Type_R_front.jpg
```

- `generation`, `trim`, `color` and `pin` may be empty. Column order
  does not matter; the parser indexes by header name.
- One CSV row produces one entry in the manifest.
- `pin` (optional) locks the primary image to a specific Wikimedia
  Commons file. Accepted forms: a `File:...` title, the file's
  `/wiki/File:...` page URL, or a `Special:FilePath/...` URL. When
  set, the builder skips search, fetches that file (resized to
  1600px wide), writes its attribution to the manifest, and records
  no alternates. Clear the column to go back to search-based picks.

## Building (experimental)

> The Wikimedia search path is experimental and parked for v0.1.
> Prefer hand-adding entries, or use `pin` to lock a specific file.
> No further work is planned on the search ranker.


```powershell
cd web
npm run bank:build -- --dry-run
npm run bank:build
```

- `--dry-run` prints the planned filenames and chosen Wikimedia files
  without downloading or touching the manifest.
- `--limit=N` caps rows processed per invocation.
- Rate limit is one request every two seconds (Wikimedia asks for
  responsible bot behavior).
- The user agent is `DreamGarage/0.1 image-bank (personal project)`,
  optionally extended with `WIKIMEDIA_CONTACT` from `web/.env.local`.
- Attribution (`author`, `license`, `source`) is written to the
  manifest entry.

## Adding an image by hand

- Drop `my-car.jpg` into `images/`.
- Append an entry to `manifest.json`.
- Refresh localhost; the Card picks it up on next page load.

The lookup is pure, so any change to `manifest.json` is picked up as
soon as the client re-fetches `/api/images/manifest`.
