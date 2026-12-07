// Stat-tile values for the garage card (HP, miles, gearbox). Pure, so
// the card renders from CardView.tiles and the rules are testable.
// With a catalog hit, HP and gearbox come from the catalog variant
// (horsepower, transmissions_available); otherwise from the car's own
// fields. A null tile means "no value"; the card hides it.

export interface Gearbox {
  value: string;   // "MT", "AT", "DCT", "CVT", or "MT/AT"
  sub: string;     // "6-SPEED" or "GEARBOX"
}

// EPA transmission codes (D43): M=manual, A=automatic, SA=semi-auto
// planetary (an automatic), AM=automated manual / dual-clutch, AV=CVT.
const CODE_RE = /^(AM|SA|AV|A|M)(\d*)$/i;
const KIND: Record<string, string> = { M: "MT", A: "AT", SA: "AT", AM: "DCT", AV: "CVT" };

export function gearboxFromCodes(codes: readonly string[] | null | undefined): Gearbox | null {
  const kinds: string[] = [];
  const speeds = new Set<string>();
  for (const raw of codes ?? []) {
    const m = CODE_RE.exec(raw.trim());
    if (!m) continue;
    const kind = KIND[m[1].toUpperCase()];
    if (!kinds.includes(kind)) kinds.push(kind);
    if (m[2]) speeds.add(m[2]);
  }
  if (kinds.length === 0) return null;
  const speed = speeds.size === 1 ? [...speeds][0] : null;
  return { value: kinds.join("/"), sub: speed ? `${speed}-SPEED` : "GEARBOX" };
}

// Free-text transmission ("Manual 6-spd", "Automatic (S6)") -> tile.
export function gearboxFromText(raw: string | null | undefined): Gearbox | null {
  if (!raw) return null;
  const s = raw.toLowerCase();
  const speed = raw.match(/(\d+)\s*[- ]?\s*(?:speed|spd)/i)?.[1] ?? raw.match(/\(\s*[A-Z]*(\d+)\s*\)/)?.[1];
  let kind = raw.toUpperCase();
  if (/manual|\bmt\b/.test(s)) kind = "MT";
  else if (/cvt|continuously/.test(s)) kind = "CVT";
  else if (/dct|dsg|dual.?clutch|automated manual/.test(s)) kind = "DCT";
  else if (/automatic|\bat\b/.test(s)) kind = "AT";
  return { value: kind, sub: speed ? `${speed}-SPEED` : "GEARBOX" };
}

// 9589 -> "9.6K", 128450 -> "128K", null -> null.
export function shortMiles(n: number | null | undefined): string | null {
  if (n === null || n === undefined || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 100_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}K`;
  return String(Math.round(n));
}

export interface Tiles {
  hp: string | null;
  miles: string | null;
  gearbox: Gearbox | null;
}

export interface TileInputs {
  catalogVariant: { horsepower: number | null; transmissions_available: string[] | null } | null;
  carHorsepower: number | null;
  carTransmission: string | null;
  miles: number | null;
}

export function buildTiles(i: TileInputs): Tiles {
  if (i.catalogVariant) {
    return {
      hp: i.catalogVariant.horsepower != null ? String(i.catalogVariant.horsepower) : null,
      miles: shortMiles(i.miles),
      gearbox: gearboxFromCodes(i.catalogVariant.transmissions_available),
    };
  }
  return {
    hp: i.carHorsepower != null ? String(i.carHorsepower) : null,
    miles: shortMiles(i.miles),
    gearbox: gearboxFromText(i.carTransmission),
  };
}
