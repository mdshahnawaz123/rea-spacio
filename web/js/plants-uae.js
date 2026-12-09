// UAE plant palette for concept-stage landscape design (REA Spacio).
// Plain data, no imports, no DOM.
//
// How to read the numbers:
//  - height_m comes from the cited source. Where a source gives a range the midpoint is used;
//    where it says "up to X" the value X is used (the note says so).
//  - canopy_m: crown spread is rarely published. Values are marked in `note` as either
//    sourced or "planning estimate (not sourced)". Treat estimates as placeholders.
//  - Qualitative fields (shade, evergreen, use, water class) are the researcher's
//    classification from the cited sources and general horticultural knowledge.
//  - Irrigation figures are concept-stage indications only. Confirm with the landscape
//    architect and the authority (Dubai Municipality, Abu Dhabi DMT / ADM).

export const SOURCES = {
  icba_salt_tolerant: {
    title: 'Karim F.M., Dakheel A.J. (2006) Salt-tolerant Plants of the United Arab Emirates. ICBA, Dubai',
    url: 'https://dev.biosaline.org/sites/default/files/publicationsfile/salttolerantsplantsoftheuae_english.pdf',
  },
  alyamani_2018: {
    title: 'Al Yamani W. et al. (2018) Water use of Al Ghaf (Prosopis cineraria) and Al Sidr (Ziziphus spina-christi) forests irrigated with saline groundwater in the hyper-arid deserts of Abu Dhabi. Agricultural Water Management 203:105-114',
    url: 'https://econpapers.repec.org/RePEc:eee:agiwat:v:203:y:2018:i:c:p:105-114',
  },
  national_native_water: {
    title: 'The National: How native plants can save millions of gallons of water in the UAE (figures quoted from Dr Nanduri Rao, ICBA)',
    url: 'https://www.thenationalnews.com/uae/how-native-plants-can-save-millions-of-gallons-of-water-in-the-uae-1.479888',
  },
  national_garden_water: {
    title: 'The National: UAE green-fingered residents are wasting huge amounts of water (shrub and turf figures; Dubai Municipality and Sustainable City spokespeople; shrub figure unattributed)',
    url: 'https://www.thenationalnews.com/uae/environment/uae-s-green-fingered-residents-are-wasting-huge-amounts-of-water-1.944080',
  },
  pedersen_landscape_me: {
    title: 'Pedersen B. (Sharjah Investment and Development Authority): Think local, use of native plant species in the UAE. Landscape Middle East',
    url: 'https://issuu.com/landscapemiddleeast/docs/november_final/s/11307714',
  },
  alam_2017: {
    title: 'Alam H. et al. (2017) Landscaping with native plants in the UAE: a review. Emirates Journal of Food and Agriculture 29(10):729-741',
    url: 'https://research.uaeu.ac.ae/en/publications/landscaping-with-native-plants-in-the-uae-a-review/',
  },
  icba_date_palm_2023: {
    title: 'ICBA (2023) How much water do date palms need? Irrigation requirements in arid and saline environments',
    url: 'https://iiqp.biosaline.org/sites/default/files/2023-11/date-palm-guideline.pdf',
  },
  icba_landscape_2014: {
    title: 'Shahid S.A. (2014) The ICBA Educational Landscape Design Philosophy. Landscape Middle East, August 2014',
    url: 'https://ramsap.biosaline.org/sites/default/files/publicationsfile/icba_landscape_philosophy-2014.pdf',
  },
  ewwf_beginners: {
    title: 'Emirates Nature-WWF: Beginners Guide to Wild Plants of the UAE (habitat information)',
    url: 'https://www.emiratesnaturewwf.ae/sites/default/files/doc-2021-03/Beginners-guide-to-wild-plants-of-the-UAE.pdf',
  },
  planting_wisely_2024: {
    title: 'UAE Year of Sustainability (2024) A Guide to Planting Wisely, 5th edition',
    url: 'https://api.uaeyearof.ae/uploads/YOS_53_A_GUIDE_TO_PLANTING_WISELY_EN_26_NOV_abe3bf65b3.pdf',
  },
  doh_moringa: {
    title: 'Department of Health Abu Dhabi: Encyclopedia of Medicinal Plants of the UAE, Moringa peregrina',
    url: 'https://medicinalplants.doh.gov.ae/Encyclopedia-of-medicine-plant-of-UAE/Moringa-peregrina',
  },
  worldplants_phoenix: {
    title: 'World Plants (worldplants.ca): Phoenix dactylifera (secondary compendium, no citations given)',
    url: 'https://www.worldplants.ca/display.php?id=3731',
  },
  wiki_neem: {
    title: 'Wikipedia: Azadirachta indica (secondary source; height and crown width)',
    url: 'https://en.wikipedia.org/wiki/Azadirachta_indica',
  },
  dm_greenery_2026: {
    title: 'Dubai Municipality: Greenery and Plantation Manual 2026 (news release; no irrigation figures published on the page)',
    url: 'https://www.dm.gov.ae/greenery-and-plantation-manual-2026-launched/',
  },
  khaleej_damas: {
    title: 'Khaleej Times (24 Dec 2018): Over 4,000 Damas trees uprooted in UAE (Ras Al Khaimah EPDA, on Ministry of Climate Change and Environment instruction)',
    url: 'https://khaleejtimes.com/uae/over-4000-damas-trees-uprooted-in-uae-find-out-why?amp=1',
  },
  zawya_damas: {
    title: 'Zawya: Ras Al Khaimah authority bans Damas seedlings',
    url: 'https://www.zawya.com/en/legal/ras-al-khaimah-authority-bans-damas-seedlings-rhbha6j2',
  },
};

// Concept-stage irrigation classes.
// lpd_tree = litres per tree per day (source); lpm2d = litres per m2 per day for planted area
// (source in lpm2d_source). null = no credible figure found.
export const WATER_CLASSES = {
  very_low: {
    label: 'Very low (established natives)',
    lpd_tree: 53, // Ghaf 52.8 and Sidr 53.5 L/tree/day in peak month, incl. 25% safety and 25% leaching allowance
    lpm2d: null,
    source: 'alyamani_2018',
    lpm2d_source: null,
  },
  low: {
    label: 'Low (native or salt-tolerant, light irrigation)',
    lpd_tree: 80, // ICBA: Sidr 60 to 80 L per day, upper value used
    lpm2d: null,
    source: 'national_native_water',
    lpm2d_source: null,
  },
  medium: {
    label: 'Medium (palms, adapted trees, shrub beds)',
    lpd_tree: 180, // ICBA: date palm up to about 180 L per palm per day at fruit growth stage
    lpm2d: 6, // shrubs, bushes and flower beds about 6 L/m2/day (unattributed in the article: weak)
    source: 'icba_date_palm_2023',
    lpm2d_source: 'national_garden_water',
  },
  high: {
    label: 'High (turf and large exotic trees)',
    lpd_tree: 300, // ICBA: a large exotic tree needs about 300 L per day
    lpm2d: 12, // turf in midsummer about 12 mm/day = 12 L/m2/day
    source: 'national_native_water',
    lpm2d_source: 'pedersen_landscape_me',
  },
};

// Turf grass, litres per m2 per day. Midsummer value; about 8 mm/day in cooler months (same source).
export const LAWN_LPM2D = { value: 12, source: 'pedersen_landscape_me' };

export const PLANTS = [
  // ---------- Trees ----------
  { id: 'ghaf', common: 'Ghaf', arabic: 'غاف', botanical: 'Prosopis cineraria',
    form: 'tree', origin: 'native', canopy_m: 6, height_m: 10, water: 'very_low', salt: 'high',
    shade: 'filtered', evergreen: true, use: ['shade', 'street', 'wildlife'],
    note: 'UAE national tree; ICBA gives height up to 10 m and high salt tolerance (up to half seawater); crown spread is a planning estimate (not sourced); Al Yamani 2018 measured 24 to 53 L per tree per day.',
    sources: ['icba_salt_tolerant', 'alyamani_2018', 'ewwf_beginners'] },
  { id: 'sidr', common: 'Sidr', arabic: 'سدر', botanical: 'Ziziphus spina-christi',
    form: 'tree', origin: 'native', canopy_m: 5, height_m: 4, water: 'low', salt: 'high',
    shade: 'filtered', evergreen: true, use: ['shade', 'street', 'wildlife', 'coastal'],
    note: 'ICBA gives 2 to 6 m (midpoint used) and high salt tolerance; crown spread is a planning estimate (not sourced); ICBA quotes 60 to 80 L per day, Al Yamani 2018 measured 34 to 54 L per tree per day.',
    sources: ['icba_salt_tolerant', 'alyamani_2018', 'national_native_water'] },
  { id: 'samr', common: 'Samr (umbrella thorn)', arabic: 'سمر', botanical: 'Vachellia tortilis',
    form: 'tree', origin: 'native', canopy_m: 6, height_m: 3, water: 'very_low', salt: 'high',
    shade: 'filtered', evergreen: false, use: ['shade', 'slope', 'wildlife'],
    note: 'ICBA gives 2 to 4 m (midpoint used; a field guide says 4 to 6 m); highly salt tolerant and highly drought tolerant; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'planting_wisely_2024', 'ewwf_beginners'] },
  { id: 'shua', common: 'Shua (wild drumstick tree)', arabic: 'شوع', botanical: 'Moringa peregrina',
    form: 'tree', origin: 'native', canopy_m: 3, height_m: 8, water: 'very_low', salt: 'low',
    shade: 'light', evergreen: false, use: ['accent', 'slope', 'wildlife'],
    note: 'Source range is up to 6 m or up to about 10 m (midpoint used); salt tolerance is not sourced and is set to low as a precaution; crown spread is a planning estimate (not sourced); naturally a wadi and mountain species.',
    sources: ['doh_moringa', 'ewwf_beginners'] },
  { id: 'qurm', common: 'Qurm (grey mangrove)', arabic: 'قرم', botanical: 'Avicennia marina',
    form: 'tree', origin: 'native', canopy_m: 3, height_m: 3.25, water: 'medium', salt: 'high',
    shade: 'light', evergreen: true, use: ['coastal', 'wildlife'],
    note: 'ICBA gives 1.5 to 5 m (midpoint used); intertidal species needing tidal or seawater supply, not normal irrigation, and likely subject to coastal and mangrove permits (not verified); crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'ewwf_beginners'] },

  // ---------- Palms ----------
  { id: 'date_palm', common: 'Date palm', arabic: 'نخيل التمر', botanical: 'Phoenix dactylifera',
    form: 'palm', origin: 'native', canopy_m: 6, height_m: 12, water: 'medium', salt: 'high',
    shade: 'light', evergreen: true, use: ['accent', 'street', 'shade'],
    note: 'ICBA gives 6 to 18 m (midpoint used) and high salt tolerance; crown spread 5 to 7 m (midpoint, secondary source); ICBA irrigation guide gives about 90 to 180 L per palm per day depending on season.',
    sources: ['icba_salt_tolerant', 'worldplants_phoenix', 'icba_date_palm_2023'] },

  // ---------- Adapted trees ----------
  { id: 'neem', common: 'Neem', arabic: 'نيم', botanical: 'Azadirachta indica',
    form: 'tree', origin: 'adapted', canopy_m: 22.5, height_m: 17.5, water: 'medium', salt: 'low',
    shade: 'dense', evergreen: true, use: ['shade', 'street'],
    note: 'Adapted shade tree with 15 to 20 m height and 20 to 25 m crown (midpoints, Wikipedia, secondary source); salt tolerance and UAE water demand not sourced; listed as a weed in parts of the Middle East, so check authority acceptance before use.',
    sources: ['wiki_neem', 'icba_landscape_2014'] },

  // ---------- Large shrubs ----------
  { id: 'salam', common: 'Salam', arabic: 'سلم', botanical: 'Vachellia ehrenbergiana',
    form: 'shrub', origin: 'native', canopy_m: 2.5, height_m: 2, water: 'very_low', salt: 'medium',
    shade: 'light', evergreen: false, use: ['screen', 'wildlife'],
    note: 'ICBA gives a large desert shrub up to 2 m and moderate salt tolerance; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'arak', common: 'Arak (toothbrush tree)', arabic: 'أراك', botanical: 'Salvadora persica',
    form: 'shrub', origin: 'native', canopy_m: 3, height_m: 3, water: 'low', salt: 'high',
    shade: 'light', evergreen: true, use: ['screen', 'coastal', 'street'],
    note: 'ICBA gives a straggling evergreen shrub of 2 to 4 m (midpoint used), extremely salt tolerant; takes clipping as a hedge; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'pedersen_landscape_me', 'ewwf_beginners'] },
  { id: 'markh', common: 'Markh (broom bush)', arabic: 'مرخ', botanical: 'Leptadenia pyrotechnica',
    form: 'shrub', origin: 'native', canopy_m: 2, height_m: 3, water: 'very_low', salt: 'high',
    shade: 'none', evergreen: false, use: ['accent', 'slope'],
    note: 'ICBA gives an erect shrub up to 3 m, highly salt tolerant, used for dune stabilisation; nearly leafless, so no shade; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'pedersen_landscape_me'] },
  { id: 'dodonaea', common: 'Hopbush (Meshrass)', arabic: '', botanical: 'Dodonaea viscosa',
    form: 'shrub', origin: 'native', canopy_m: 1.5, height_m: 2, water: 'low', salt: 'high',
    shade: 'light', evergreen: true, use: ['screen', 'coastal'],
    note: 'ICBA gives a compact evergreen shrub up to 2 m, highly salt tolerant; the Planting Wisely guide calls it a halophyte widely used in saline landscapes; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'planting_wisely_2024'] },
  { id: 'lycium', common: 'Awsaj (boxthorn)', arabic: 'عوسج', botanical: 'Lycium shawii',
    form: 'shrub', origin: 'native', canopy_m: 2, height_m: 2, water: 'very_low', salt: 'high',
    shade: 'light', evergreen: false, use: ['screen', 'wildlife'],
    note: 'ICBA gives a rigid spiny shrub of 1 to 3 m (midpoint used), highly salt tolerant, used for landscaping and fencing; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'suaeda', common: 'Suaeda (seablite)', arabic: '', botanical: 'Suaeda vermiculata',
    form: 'shrub', origin: 'native', canopy_m: 1.2, height_m: 1, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'accent'],
    note: 'ICBA gives a large fleshy shrub up to 1 m, extremely salt tolerant (up to seawater) and ornamental in coastal areas; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'plumeria', common: 'Frangipani', arabic: '', botanical: 'Plumeria alba',
    form: 'shrub', origin: 'adapted', canopy_m: 3, height_m: 4, water: 'medium', salt: 'medium',
    shade: 'light', evergreen: false, use: ['accent'],
    note: 'Adapted ornamental used in courtyards; ICBA gives a shrub or small semi-deciduous tree up to 4 m, moderate salt tolerance; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'icba_landscape_2014'] },

  // ---------- Small shrubs ----------
  { id: 'arta', common: 'Arta', arabic: 'أرطى', botanical: 'Calligonum comosum',
    form: 'shrub', origin: 'native', canopy_m: 1.5, height_m: 1, water: 'very_low', salt: 'high',
    shade: 'none', evergreen: false, use: ['accent', 'slope'],
    note: 'ICBA gives a deciduous shrub of 50 to 150 cm (midpoint used), highly salt tolerant; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'pedersen_landscape_me'] },
  { id: 'harm', common: 'Harm', arabic: 'حرم', botanical: 'Zygophyllum hamiense',
    form: 'shrub', origin: 'native', canopy_m: 0.7, height_m: 0.7, water: 'very_low', salt: 'high',
    shade: 'none', evergreen: false, use: ['coastal', 'accent'],
    note: 'ICBA gives a woody-based shrublet up to 70 cm, extremely salt tolerant; may now be filed under Tetraena (not verified against Kew); the brief named Z. qatarense, for which no size was found; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'aerva', common: 'Aerva (ara)', arabic: '', botanical: 'Aerva javanica',
    form: 'shrub', origin: 'native', canopy_m: 1, height_m: 1.2, water: 'very_low', salt: 'medium',
    shade: 'none', evergreen: true, use: ['screen', 'accent'],
    note: 'ICBA gives a grey dwarf shrub up to 120 cm and moderate to high salt tolerance (set to medium); suited to clipped hedges per Pedersen; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'pedersen_landscape_me'] },
  { id: 'atriplex', common: 'Atriplex (saltbush)', arabic: '', botanical: 'Atriplex leucoclada',
    form: 'shrub', origin: 'native', canopy_m: 1.2, height_m: 0.9, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'slope'],
    note: 'ICBA gives a prostrate to erect shrub up to 90 cm, highly salt tolerant, valued as forage; crown spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },

  // ---------- Groundcovers ----------
  { id: 'sesuvium', common: 'Western sea-purslane', arabic: '', botanical: 'Sesuvium verrucosum',
    form: 'groundcover', origin: 'native', canopy_m: 1, height_m: 0.35, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'slope'],
    note: 'ICBA gives a low succulent up to 35 cm, extremely salt tolerant (up to seawater); S. portulacastrum is used in the ICBA halophyte garden but no size was found, so this native relative is listed; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'icba_landscape_2014', 'ewwf_beginners'] },
  { id: 'aeluropus', common: 'Rabbit foot grass', arabic: '', botanical: 'Aeluropus lagopoides',
    form: 'groundcover', origin: 'native', canopy_m: 0.5, height_m: 0.2, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'slope'],
    note: 'ICBA gives a prostrate perennial grass up to 20 cm, extremely salt tolerant, a low turf-like cover for saline sites; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'ewwf_beginners'] },

  // ---------- Grasses ----------
  { id: 'thumam', common: 'Thumam (desert grass)', arabic: 'ثمام', botanical: 'Panicum turgidum',
    form: 'grass', origin: 'native', canopy_m: 1, height_m: 1, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['accent', 'slope', 'wildlife'],
    note: 'ICBA gives a shrubby desert grass up to 1 m, highly salt tolerant; Pennisetum divisum (also called thumam) was named in the brief but no size was found; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'cenchrus_ciliaris', common: 'Buffel grass', arabic: '', botanical: 'Cenchrus ciliaris',
    form: 'grass', origin: 'native', canopy_m: 0.6, height_m: 0.9, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['slope', 'wildlife'],
    note: 'ICBA gives a tufted perennial grass up to 90 cm, highly salt tolerant; widely seen as a forage grass and invasive in some countries, so confirm authority acceptance; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant'] },
  { id: 'sporobolus', common: 'Spike grass (halfa)', arabic: '', botanical: 'Sporobolus spicatus',
    form: 'grass', origin: 'native', canopy_m: 0.4, height_m: 0.4, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'slope'],
    note: 'ICBA gives a perennial rhizomatous grass up to 40 cm, highly salt tolerant; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'ewwf_beginners'] },
  { id: 'cyperus', common: 'Cyperus sedge', arabic: '', botanical: 'Cyperus conglomeratus',
    form: 'grass', origin: 'native', canopy_m: 0.5, height_m: 0.45, water: 'low', salt: 'high',
    shade: 'none', evergreen: true, use: ['coastal', 'wildlife'],
    note: 'ICBA gives a perennial sedge of 20 to 70 cm (midpoint used), highly salt tolerant; spread is a planning estimate (not sourced).',
    sources: ['icba_salt_tolerant', 'ewwf_beginners'] },
];

// Species mixes for the three concept themes. Shares in each list add up to 1.
export const MIXES = {
  desert_garden: {
    label: 'Desert garden (lowest water)',
    trees: [['ghaf', 0.5], ['samr', 0.3], ['sidr', 0.2]],
    shrubs: [['arta', 0.25], ['aerva', 0.25], ['lycium', 0.2], ['salam', 0.15], ['harm', 0.15]],
    ground: [['thumam', 0.4], ['cenchrus_ciliaris', 0.3], ['sporobolus', 0.3]],
  },
  oasis_court: {
    label: 'Oasis court (shade and palms)',
    trees: [['date_palm', 0.5], ['sidr', 0.3], ['ghaf', 0.2]],
    shrubs: [['arak', 0.4], ['dodonaea', 0.3], ['plumeria', 0.3]], // plumeria is adapted, a standard courtyard ornamental
    ground: [['aeluropus', 0.5], ['sporobolus', 0.3], ['sesuvium', 0.2]],
  },
  wadi_park: {
    label: 'Wadi park (naturalistic)',
    trees: [['sidr', 0.4], ['samr', 0.3], ['shua', 0.15], ['ghaf', 0.15]],
    shrubs: [['salam', 0.25], ['lycium', 0.25], ['dodonaea', 0.2], ['markh', 0.15], ['arak', 0.15]],
    ground: [['thumam', 0.4], ['cenchrus_ciliaris', 0.3], ['cyperus', 0.3]],
  },
};
