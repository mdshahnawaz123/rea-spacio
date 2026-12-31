// Code-based rule sets for the concept checks: Dubai Building Code (DBC 2021, with the UAE Fire and Life Safety Code
// where DBC defers to it) and the International Building Code (IBC 2021). Every value carries its clause and how it
// was read. docs/CODE_RULES_IBC_DBC.md has the full table, the sources and the list of what could NOT be verified.
// These are screening values for early design. They do not replace the code, the plot's affection plan or the
// authority review; apartments and offices are assumed sprinklered.
//
// grade: 'primary' = read in the official code text; 'adoption' = read in an official adoption or reproduction of the
// code (state law based on that IBC edition); 'secondary' = read in an unofficial copy; 'not_code' = not a code value.

const DBC_URL = 'https://u.ae/-/media/Documents-2023/Dubai-Building-Code_English_2021-Edition_compressed-(1).pdf';
const FLS_NOTE = 'UAE Fire and Life Safety Code, read in an unofficial copy of the 2017 text; the 2018 edition was not checked';
const WAC = 'Washington State WAC 51-50 (official adoption of the 2021 IBC, with state amendments)';
const CBC = 'California Building Code 2025 (based on the 2024 IBC, with state amendments)';

export const CODE_BASIS = {
  dbc: {
    max_travel: { value: 61, clause: 'UAE FLS Table 3.16, apartments, sprinklered (30 m if not sprinklered)', grade: 'secondary', source: FLS_NOTE,
      caveat: 'Measured from the home door along the corridor to the nearest stair. Open office floors are measured in a straight line, so the real route is longer. The common path limit is not checked.' },
    max_dead_end: { value: 15, clause: 'UAE FLS Table 3.16, apartments, sprinklered: dead-end corridor 15 m (10.7 m if not sprinklered)', grade: 'secondary', source: FLS_NOTE,
      caveat: 'Measured along the corridor walk graph from any dead-end point back to a two-way branch point or stair core.' },
    min_corridor: { value: 1.8, clause: 'DBC Table B.5, residential common corridor with homes on both sides (1.5 m with homes on one side)', grade: 'primary', source: DBC_URL },
    min_stairs_high: { value: 2, clause: 'UAE FLS Table 3.14: two exits for under 500 occupants (DBC B.4.3.1 refers to FLS Ch. 3)', grade: 'secondary', source: FLS_NOTE,
      caveat: 'A single stair is allowed only for small buildings (FLS Table 3.24: up to 15 m high, 500 m² and 6 homes per floor); the app applies it to homes.' },
    fire_lift_h: { value: 23, clause: 'DBC D.8.3.1: fire-fighting lift in high-rise buildings (23 m and above)', grade: 'primary', source: DBC_URL },
    min_separation: { value: 15, clause: 'DBC Table B.1 and Figure B.12: buildings on one plot keep at least the side setback each would need from a neighbour (7.5 m for G+9 and above)', grade: 'primary', source: DBC_URL,
      caveat: 'Set to 2 × 7.5 m, the cautious reading for G+9 and above; the check uses the storeys of each pair of buildings (Table B.1); Figure B.12 was not checked visually, so it may be 7.5 m. Lower buildings need less (see the setback table). The plot\'s affection plan takes precedence (DBC B.4.2.3).' },
    min_bay_w: { value: 2.5, clause: 'DBC Table B.11, 90° bay', grade: 'primary', source: DBC_URL },
    min_bay_l: { value: 5.5, clause: 'DBC Table B.11, 90° bay', grade: 'primary', source: DBC_URL },
    min_aisle_w: { value: 6, clause: 'DBC Table B.11, two-way aisle for 90° bays (5.5 m one-way)', grade: 'primary', source: DBC_URL },
  },
  ibc: {
    max_travel: { value: 76.2, clause: 'IBC 2021 Table 1017.2, Group R, sprinklered: 250 ft (200 ft / 61 m if not sprinklered; Group B sprinklered 300 ft)', grade: 'adoption', source: WAC,
      caveat: 'Measured from the farthest corner of the home to its door, then along the corridor to the nearest stair. Open office floors are measured in a straight line. The common path limit (125 ft) is not checked.' },
    max_dead_end: { value: 15.2, clause: 'IBC 1020.5 (2021 numbering): dead ends 50 ft in sprinklered R-2 and B (20 ft otherwise)', grade: 'adoption', source: CBC,
      caveat: 'Measured along the corridor walk graph from any dead-end point back to a two-way branch point or stair core.' },
    min_corridor: { value: 1.12, clause: 'IBC Table 1020.3 (2021 numbering): 44 in (1,118 mm); 36 in under 50 occupants', grade: 'adoption', source: CBC },
    min_stairs_high: { value: 2, clause: 'IBC Table 1006.3.3: two exits per storey for 1–500 occupants', grade: 'adoption', source: CBC,
      caveat: 'A single exit is allowed for R-2 up to the 3rd storey with at most 4 homes per storey (Table 1006.3.4(1)); the app applies it to homes.' },
    fire_lift_h: { value: 36.6, clause: 'IBC 403.6.1: fire service access lifts where an occupied floor is more than 120 ft above fire access (two lifts)', grade: 'adoption', source: CBC },
    min_separation: { value: 12.2, clause: 'IBC Table 705.8: unprotected openings are unlimited at a fire separation distance of 20 ft or more in a sprinklered building; two buildings on one lot each measure to an imaginary line between them (2 × 20 ft)', grade: 'adoption', source: WAC,
      caveat: 'This is the distance for unlimited window area. Closer is allowed with limited or protected openings and rated walls. Unsprinklered: 2 × 30 ft (18.3 m). Local zoning sets the actual setbacks.' },
  },
};

/** DBC Table B.1: default side setback from a neighbouring plot, by storeys above ground (G = 1). Road side 0 m. */
export function dbcSideSetback(storeys) {
  const n = Math.max(1, Math.round(storeys));
  return n <= 4 ? 3 : n >= 10 ? 7.5 : 3 + (n - 4) * 0.75;
}

/** Other figures read in the codes, for the user's reference (not all are checked by the app). */
export const CODE_REFERENCE = {
  dbc: [
    ['Apartment parking', 'Studio, 1-bed, 2-bed: 1 bay per home; 3-bed and 4-bed: 2; 5-bed, duplex, penthouse: 3', 'DBC Table B.13', 'primary'],
    ['Office and retail parking', 'Office 1 bay per 50 m² net area; retail shops 1 per 70 m² net area', 'DBC Table B.13', 'primary'],
    ['Room sizes', 'Living room or bedroom 10.5 m² and 3 m wide; studio 21 m²; enclosed kitchen 5.4 m² and 1.8 m wide', 'DBC Table B.3', 'primary'],
    ['Clear ceiling height', 'Living rooms and bedrooms 2.7 m; offices and retail 2.5 m; corridors and parking 2.3 m', 'DBC Table B.4', 'primary'],
    ['Daylight', 'Window area 10% of the room area; room depth at most 3 × the window wall width', 'DBC Table B.8, B.6.5.2.2', 'primary'],
    ['Stair width', '1,200 mm clear', 'DBC B.6.4.1.3', 'primary'],
    ['Lifts', 'Number from DBC Figures D.13 and D.14 (population and floors served); at most 4 lifts per core; lift lobby to home door at most 60 m', 'DBC D.8.8, D.7.3.1, Table D.1', 'primary'],
    ['Refuse chute', 'Required in residential buildings above G+3 where a storey is over 250 m²', 'DBC B.8.5.7', 'primary'],
    ['Accessible parking', '2% of bays (at least 1) for 25–500 bays', 'DBC Tables C.17, C.18', 'primary'],
    ['Setbacks, height, FAR', 'Set per plot by the affection plan / development control regulations, which take precedence over the DBC defaults', 'DBC B.4.1, B.4.2.3', 'primary'],
  ],
  ibc: [
    ['Exit separation', 'Exits at least 1/3 of the floor diagonal apart when sprinklered (1/2 if not)', 'IBC 1007.1.1', 'adoption'],
    ['Stair width', '44 in (1,118 mm); 36 in under 50 occupants', 'IBC 1011.2', 'adoption'],
    ['Occupant load', 'Residential 200 sq ft (18.6 m²) per person; business 150 sq ft (13.9 m²)', 'IBC 2021 Table 1004.5', 'adoption'],
    ['Dead-end corridor', '20 ft; 50 ft in sprinklered R-2 and B', 'IBC 1020.5 (2021 numbering)', 'adoption'],
    ['Room sizes', 'One room of at least 120 sq ft; other habitable rooms 70 sq ft and 7 ft wide', 'IBC 1208 (read in a state document; 2021 numbering not verified)', 'secondary'],
    ['Lift count', 'The IBC has no rule for the number of passenger lifts', '', 'adoption'],
  ],
};

const GRADE = { primary: 'read in the code', adoption: 'read in an official adoption of the code', secondary: 'read in an unofficial copy: verify', not_code: 'not a code value' };
export const gradeLabel = (g) => GRADE[g] || g;

/** Rule-set values for a preset: the code figures, on top of the non-code concept values (daylight, noise, basements). */
export function codePreset(key, conceptBase) {
  const out = { ...conceptBase };
  for (const [k, v] of Object.entries(CODE_BASIS[key] || {})) out[k] = v.value;
  return out;
}

/** Accessible bays the code asks for, or null for a rule set that is no code. Read 31 December 2026: IBC 2021 1106.3 item 1 in a published
 *  extract of the code; DBC Tables C.17 and C.18 as in CODE_REFERENCE. Both: 2% of the bays, at least one. */
export function parkingShares(preset, bays) {
  if (!(bays > 0)) return null;
  const accessible = Math.max(1, Math.ceil(bays * 0.02 - 1e-9));
  if (preset === 'ibc') return { bays, accessible, clause: 'IBC 1106.3, homes: 2%, at least 1', more: 'Bays for shops and visitors follow Table 1106.2 and can need more. Accessible, Type A and Type B homes (IBC 1108) are not counted here.' };
  if (preset !== 'dbc' && preset !== 'dubai') return null;
  return bays < 25 ? null : { bays, accessible, clause: 'Dubai Building Code 2021, Tables C.17 and C.18: 2%, at least 1', more: 'Bays for electric and shared cars and for bicycles are not counted here.' };
}
