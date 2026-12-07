// Canonical body mapping for the Dream Garage catalog (v0.2).
//
// vPIC's BodyClass strings are turned into a short canonical enum that
// eligibility (per prompt) reads directly off the variant row. A small
// per-generation override table pins known shape-ambiguous cars to a
// single canonical value. 987 Cayman: pinned to coupe. It has a rear
// hatch and has shown up as a hatchback in listings; the override
// guarantees eligibility filters treat it as a coupe.
//
// Eligibility must read `variants.body`, never raw vPIC BodyClass
// (docs/game-design.md 6.6). Migration 0003's CHECK constraint keeps
// `variants.body` restricted to these values plus NULL.
//
// The full vPIC BodyClass value list (71 values, fetched 2026-11-14 from
// GetVehicleVariableValuesList/body%20class) is covered below: passenger
// forms map to their canonical value, every non-passenger form (bus,
// motorcycle, trailer, incomplete chassis, off-road, emergency, etc.)
// maps to 'unknown'. An unmapped vPIC string also falls back to
// 'unknown' (the catalog carries the fact we don't have a canonical
// body for it; it does not become null).

export type CanonicalBody =
  | 'coupe'
  | 'convertible'
  | 'sedan'
  | 'hatchback'
  | 'wagon'
  | 'suv'
  | 'truck'
  | 'van'
  | 'minivan'
  | 'unknown';

// vPIC BodyClass -> canonical. Case-insensitive match (see mapBody).
export const VPIC_BODY_MAP: Record<string, CanonicalBody> = {
  // Passenger: coupe / convertible / sedan / hatchback / wagon
  'Sedan/Saloon':                                           'sedan',
  'Limousine':                                              'sedan',
  'Coupe':                                                  'coupe',
  'Convertible/Cabriolet':                                  'convertible',
  'Roadster':                                               'convertible',
  'Hatchback/Liftback/Notchback':                           'hatchback',
  'Wagon':                                                  'wagon',

  // SUV / Crossover
  'Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]': 'suv',
  'Crossover Utility Vehicle [CUV]':                        'suv',

  // Truck
  'Pickup':                                                 'truck',
  'Truck':                                                  'truck',
  'Sport Utility Truck [SUT]':                              'truck',

  // Van / Minivan
  'Minivan':                                                'minivan',
  'Van':                                                    'van',
  'Cargo Van':                                              'van',
  'Step Van/Walk-in Van':                                   'van',

  // Non-passenger: everything below is a real vPIC BodyClass but is not
  // a passenger car. Mapped to 'unknown' so they never squeak through a
  // sedan / wagon / coupe eligibility filter.
  'Low Speed Vehicle [LSV]/Neighborhood Electric Vehicle [NEV]': 'unknown',
  'Bus':                                                      'unknown',
  'Bus - School Bus':                                         'unknown',
  'Streetcar/Trolley':                                        'unknown',
  'Trailer':                                                  'unknown',
  'Truck-Tractor':                                            'unknown',   // semi, not a pickup
  'Motorhome':                                                'unknown',
  'Ambulance':                                                'unknown',
  'Street Sweeper':                                           'unknown',
  'Fire Apparatus':                                           'unknown',

  // Incomplete chassis (upfit later)
  'Incomplete':                                                        'unknown',
  'Incomplete - Cutaway':                                              'unknown',
  'Incomplete - Chassis Cab (Single Cab)':                             'unknown',
  'Incomplete - Chassis Cab (Double Cab)':                             'unknown',
  'Incomplete - Chassis Cab (Number of Cab Unknown)':                  'unknown',
  'Incomplete - Glider':                                               'unknown',
  'Incomplete - Stripped Chassis':                                     'unknown',
  'Incomplete - School Bus Chassis':                                   'unknown',
  'Incomplete - Commercial Bus Chassis':                               'unknown',
  'Incomplete - Transit Bus Chassis':                                  'unknown',
  'Incomplete - Motor Coach Chassis':                                  'unknown',
  'Incomplete - Shuttle Bus Chassis':                                  'unknown',
  'Incomplete - Motor Home Chassis':                                   'unknown',
  'Incomplete - Bus Chassis':                                          'unknown',
  'Incomplete - Commercial Chassis':                                   'unknown',
  'Incomplete - Trailer Chassis':                                      'unknown',

  // Motorcycles (full vPIC set)
  'Motorcycle - Standard':                                                             'unknown',
  'Motorcycle - Scooter':                                                              'unknown',
  'Motorcycle - Sport':                                                                'unknown',
  'Motorcycle - Touring/Sport Touring':                                                'unknown',
  'Motorcycle - Cruiser':                                                              'unknown',
  'Motorcycle - Three-Wheeled Motorcycle [2 Rear Wheels]':                             'unknown',
  'Motorcycle - Dual-Sport/Adventure/Supermoto/On-Off Road':                           'unknown',
  'Motorcycle - Small/Minibike':                                                       'unknown',
  'Motorcycle - Side Car':                                                             'unknown',
  'Motorcycle - Custom':                                                               'unknown',
  'Motorcycle - Street':                                                               'unknown',
  'Motorcycle - Enclosed Three Wheeled or Enclosed Autocycle [1 Rear Wheel]':          'unknown',
  'Motorcycle - Unenclosed Three Wheeled or Open Autocycle [1 Rear Wheel]':            'unknown',
  'Motorcycle - Moped':                                                                'unknown',
  'Motorcycle - Cross Country':                                                        'unknown',
  'Motorcycle - Underbone':                                                            'unknown',
  'Motorcycle - Competition':                                                          'unknown',
  'Motorcycle - Three Wheeled, Unknown Enclosure or Autocycle, Unknown Enclosure':     'unknown',
  'Motorcycle - Unknown Body Class':                                                   'unknown',

  // Off-road / specialty (not a passenger car in the game sense)
  'Off-Road Vehicle - All-Terrain Vehicle [ATV] (Motorcycle-Style)':                   'unknown',
  'Off-Road Vehicle - Dirt Bike/Off-Road':                                             'unknown',
  'Off-Road Vehicle - Enduro (Off-road long distance racing)':                         'unknown',
  'Off-Road Vehicle - Go-Kart':                                                        'unknown',
  'Off-Road Vehicle - Snowmobile':                                                     'unknown',
  'Off-Road Vehicle - Multipurpose Off-Highway Utility Vehicle [MOHUV] or Recreational Off-Highway Vehicle [ROV]': 'unknown',
  'Off-Road Vehicle - Motocross (Off-road short distance, closed track racing)':       'unknown',
  'Off-Road Vehicle - Golf Cart':                                                      'unknown',
  'Off-Road Vehicle - Farm Equipment':                                                 'unknown',
  'Off-Road Vehicle - Construction Equipment':                                         'unknown',
};

// Per-generation overrides, keyed by `${make}|${model_family}|${generation_code}`.
// Applied BEFORE VPIC_BODY_MAP; wins over it. Reasons:
//   - 987 Cayman: pinned to coupe. It has a rear hatch and has shown
//     up as a hatchback in listings; the override guarantees
//     eligibility filters treat it as a coupe.
//   - B9 A4 allroad: vPIC labels it SUV/MPV; the allroad is a lifted wagon.
export const GENERATION_BODY_OVERRIDE: Record<string, CanonicalBody> = {
  'PORSCHE|Cayman|987':    'coupe',
  'AUDI|A4 allroad|B9':    'wagon',
};

export function mapBody(
  vpicBodyClass: string | null | undefined,
  make: string,
  modelFamily: string,
  generationCode: string,
): CanonicalBody | null {
  const override = GENERATION_BODY_OVERRIDE[`${make}|${modelFamily}|${generationCode}`];
  if (override) return override;

  // Empty/missing vPIC -> null. We have nothing to canonicalize.
  if (vpicBodyClass == null || vpicBodyClass === '') return null;

  // Case-insensitive match against the vPIC map.
  const key = Object.keys(VPIC_BODY_MAP).find(
    k => k.toLowerCase() === vpicBodyClass.toLowerCase(),
  );
  // Known vPIC string -> canonical. Unknown vPIC string -> 'unknown'
  // (we got a body but it's not something we canonicalize).
  return key ? VPIC_BODY_MAP[key] : 'unknown';
}
