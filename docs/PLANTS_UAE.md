# UAE plant palette (reference for the design team)

Data file: `web/js/plants-uae.js`. Test: `node tests/plants-uae.mjs`.

## Plants

24 plants, 22 native and 2 adapted. Heights come from sources (midpoint of a range, or the stated upper value for "up to"). **Crown spread is a planning estimate, not sourced, for every plant except date palm and neem**; see Limits. Arabic names are blank where not verified.

| Id | Common | Arabic | Botanical | Form | Origin | Crown (m) | Height (m) | Water class | Salt tolerance |
|---|---|---|---|---|---|---|---|---|---|
| ghaf | Ghaf | غاف | Prosopis cineraria | tree | native | 6 (est.) | 10 | very_low | high |
| sidr | Sidr | سدر | Ziziphus spina-christi | tree | native | 5 (est.) | 4 | low | high |
| samr | Samr (umbrella thorn) | سمر | Vachellia tortilis | tree | native | 6 (est.) | 3 | very_low | high |
| shua | Shua (wild drumstick tree) | شوع | Moringa peregrina | tree | native | 3 (est.) | 8 | very_low | low |
| qurm | Qurm (grey mangrove) | قرم | Avicennia marina | tree | native | 3 (est.) | 3.25 | medium | high |
| date_palm | Date palm | نخيل التمر | Phoenix dactylifera | palm | native | 6 | 12 | medium | high |
| neem | Neem | نيم | Azadirachta indica | tree | adapted | 22.5 | 17.5 | medium | low |
| salam | Salam | سلم | Vachellia ehrenbergiana | shrub | native | 2.5 (est.) | 2 | very_low | medium |
| arak | Arak (toothbrush tree) | أراك | Salvadora persica | shrub | native | 3 (est.) | 3 | low | high |
| markh | Markh (broom bush) | مرخ | Leptadenia pyrotechnica | shrub | native | 2 (est.) | 3 | very_low | high |
| dodonaea | Hopbush (Meshrass) | - | Dodonaea viscosa | shrub | native | 1.5 (est.) | 2 | low | high |
| lycium | Awsaj (boxthorn) | عوسج | Lycium shawii | shrub | native | 2 (est.) | 2 | very_low | high |
| suaeda | Suaeda (seablite) | - | Suaeda vermiculata | shrub | native | 1.2 (est.) | 1 | low | high |
| plumeria | Frangipani | - | Plumeria alba | shrub | adapted | 3 (est.) | 4 | medium | medium |
| arta | Arta | أرطى | Calligonum comosum | shrub | native | 1.5 (est.) | 1 | very_low | high |
| harm | Harm | حرم | Zygophyllum hamiense | shrub | native | 0.7 (est.) | 0.7 | very_low | high |
| aerva | Aerva (ara) | - | Aerva javanica | shrub | native | 1 (est.) | 1.2 | very_low | medium |
| atriplex | Atriplex (saltbush) | - | Atriplex leucoclada | shrub | native | 1.2 (est.) | 0.9 | low | high |
| sesuvium | Western sea-purslane | - | Sesuvium verrucosum | groundcover | native | 1 (est.) | 0.35 | low | high |
| aeluropus | Rabbit foot grass | - | Aeluropus lagopoides | groundcover | native | 0.5 (est.) | 0.2 | low | high |
| thumam | Thumam (desert grass) | ثمام | Panicum turgidum | grass | native | 1 (est.) | 1 | low | high |
| cenchrus_ciliaris | Buffel grass | - | Cenchrus ciliaris | grass | native | 0.6 (est.) | 0.9 | low | high |
| sporobolus | Spike grass (halfa) | - | Sporobolus spicatus | grass | native | 0.4 (est.) | 0.4 | low | high |
| cyperus | Cyperus sedge | - | Cyperus conglomeratus | grass | native | 0.5 (est.) | 0.45 | low | high |

Per-plant notes and source keys are in the data file.

## Irrigation figures (concept stage)

| Class | Litres per tree per day | Source | Litres per m2 per day | Source |
|---|---|---|---|---|
| very_low (Very low (established natives)) | 53 | Al Yamani W. et al. (2018) Water use of Al Ghaf (Prosopis cineraria) and Al Sidr (Ziziphus spina-christi) forests irrigated with saline groundwater in the hyper-arid deserts of Abu Dhabi. Agricultural Water Management 203:105-114 | null | - |
| low (Low (native or salt-tolerant, light irrigation)) | 80 | The National: How native plants can save millions of gallons of water in the UAE (figures quoted from Dr Nanduri Rao, ICBA) | null | - |
| medium (Medium (palms, adapted trees, shrub beds)) | 180 | ICBA (2023) How much water do date palms need? Irrigation requirements in arid and saline environments | 6 | The National: UAE green-fingered residents are wasting huge amounts of water (shrub and turf figures; Dubai Municipality and Sustainable City spokespeople; shrub figure unattributed) |
| high (High (turf and large exotic trees)) | 300 | The National: How native plants can save millions of gallons of water in the UAE (figures quoted from Dr Nanduri Rao, ICBA) | 12 | Pedersen B. (Sharjah Investment and Development Authority): Think local, use of native plant species in the UAE. Landscape Middle East |

Lawn (turf): 12 L/m2/day in midsummer, about 8 L/m2/day in cooler months. Source: Pedersen B. (Sharjah Investment and Development Authority): Think local, use of native plant species in the UAE. Landscape Middle East. The National also reports a Dubai Municipality target of cutting turf watering from 10 to 12 L/m2 to about 6 L/m2 (Dubai Municipality official quoted in the press, not a published standard).

How the tree figures were set: very_low is the peak-month figure for ghaf and sidr measured in Abu Dhabi forest plots (includes a 25% safety factor and a 25% leaching allowance, saline groundwater, 7 m by 7 m spacing). low is the upper end of the ICBA sidr range (60 to 80). medium is the ICBA date palm peak (about 180; 90 to 180 across the year). high is the ICBA figure for a large exotic tree (about 300). The shrub value of 6 L/m2/day is stated in a newspaper article without attribution and is the weakest figure here.

## Mixes

### Desert garden (lowest water) (`desert_garden`)

- trees: Ghaf 50%, Samr (umbrella thorn) 30%, Sidr 20%
- shrubs: Arta 25%, Aerva (ara) 25%, Awsaj (boxthorn) 20%, Salam 15%, Harm 15%
- ground: Thumam (desert grass) 40%, Buffel grass 30%, Spike grass (halfa) 30%

### Oasis court (shade and palms) (`oasis_court`)

- trees: Date palm 50%, Sidr 30%, Ghaf 20%
- shrubs: Arak (toothbrush tree) 40%, Hopbush (Meshrass) 30%, Frangipani 30%
- ground: Rabbit foot grass 50%, Spike grass (halfa) 30%, Western sea-purslane 20%

### Wadi park (naturalistic) (`wadi_park`)

- trees: Sidr 40%, Samr (umbrella thorn) 30%, Shua (wild drumstick tree) 15%, Ghaf 15%
- shrubs: Salam 25%, Awsaj (boxthorn) 25%, Hopbush (Meshrass) 20%, Markh (broom bush) 15%, Arak (toothbrush tree) 15%
- ground: Thumam (desert grass) 40%, Buffel grass 30%, Cyperus sedge 30%

Mixes are natives except frangipani in the oasis court (a common adapted courtyard ornamental). Neem is in the palette but not in any mix.

## Restrictions found

- Conocarpus (damas) was left out. Ras Al Khaimah EPDA removed over 4,000 trees from November 2018 on instruction from the Ministry of Climate Change and Environment, and damas seeds and seedlings are reported banned in the UAE (Khaleej Times (24 Dec 2018): Over 4,000 Damas trees uprooted in UAE (Ras Al Khaimah EPDA, on Ministry of Climate Change and Environment instruction); Zawya: Ras Al Khaimah authority bans Damas seedlings). The press reports describe the ban as national; no primary legal text was found. Check with the authority before any use.
- Neem is listed as a weed in parts of the Middle East (Wikipedia). Buffel grass is invasive in some countries. Confirm both with the authority.
- Mangrove (qurm) planting is probably permit controlled; not verified.
- The Dubai Municipality Greenery and Plantation Manual 2026 was launched on 3 September 2026. Only a news release was read; it publishes no irrigation numbers and no species list on that page. The full manual should be checked before design freeze.

## Limits

- Sizes are typical mature values from the cited sources, not guaranteed for any site or irrigation regime. Municipal ghaf, for example, is reported to grow much faster than wild trees.
- Crown spread is estimated for 22 of 24 plants (no source gave it). Replace with nursery or manual values when available.
- Irrigation figures are concept-stage indications. They must be confirmed by the landscape architect and the authority (Dubai Municipality, Abu Dhabi DMT and ADM) before any water budget is relied on. Establishment-period irrigation is higher than the figures above.
- Water class, shade, evergreen and use tags are the researcher classification, not published values.
- No credible figure found (null): litres per m2 per day for the very_low and low classes (a conversion from per-tree figures was calculated by the reviewer at roughly 0.5 to 1.1 L/m2/day for ghaf and sidr at 49 m2 per tree, but is not a published value and was not used). No Estidama, Dubai Municipality or Abu Dhabi standard irrigation rate could be read: the Estidama protocol, DEWA garden booklet and DM manual page contained none. A 312 m3/day Abu Dhabi Municipality figure seen in a case study had inconsistent area basis and was not used.
- Dropped for lack of a sourced size: Tecomella undulata, Senna italica, Rhanterium epapposum (arfaj), Haloxylon salicornicum (rimth), Sesuvium portulacastrum (replaced by S. verrucosum), Pennisetum divisum (replaced by Panicum turgidum, also called thumam), bougainvillea. Salt tolerance for shua and neem is not sourced.

## Sources

- Karim F.M., Dakheel A.J. (2006) Salt-tolerant Plants of the United Arab Emirates. ICBA, Dubai - https://dev.biosaline.org/sites/default/files/publicationsfile/salttolerantsplantsoftheuae_english.pdf
- Al Yamani W. et al. (2018) Water use of Al Ghaf (Prosopis cineraria) and Al Sidr (Ziziphus spina-christi) forests irrigated with saline groundwater in the hyper-arid deserts of Abu Dhabi. Agricultural Water Management 203:105-114 - https://econpapers.repec.org/RePEc:eee:agiwat:v:203:y:2018:i:c:p:105-114
- The National: How native plants can save millions of gallons of water in the UAE (figures quoted from Dr Nanduri Rao, ICBA) - https://www.thenationalnews.com/uae/how-native-plants-can-save-millions-of-gallons-of-water-in-the-uae-1.479888
- The National: UAE green-fingered residents are wasting huge amounts of water (shrub and turf figures; Dubai Municipality and Sustainable City spokespeople; shrub figure unattributed) - https://www.thenationalnews.com/uae/environment/uae-s-green-fingered-residents-are-wasting-huge-amounts-of-water-1.944080
- Pedersen B. (Sharjah Investment and Development Authority): Think local, use of native plant species in the UAE. Landscape Middle East - https://issuu.com/landscapemiddleeast/docs/november_final/s/11307714
- Alam H. et al. (2017) Landscaping with native plants in the UAE: a review. Emirates Journal of Food and Agriculture 29(10):729-741 - https://research.uaeu.ac.ae/en/publications/landscaping-with-native-plants-in-the-uae-a-review/
- ICBA (2023) How much water do date palms need? Irrigation requirements in arid and saline environments - https://iiqp.biosaline.org/sites/default/files/2023-11/date-palm-guideline.pdf
- Shahid S.A. (2014) The ICBA Educational Landscape Design Philosophy. Landscape Middle East, August 2014 - https://ramsap.biosaline.org/sites/default/files/publicationsfile/icba_landscape_philosophy-2014.pdf
- Emirates Nature-WWF: Beginners Guide to Wild Plants of the UAE (habitat information) - https://www.emiratesnaturewwf.ae/sites/default/files/doc-2021-03/Beginners-guide-to-wild-plants-of-the-UAE.pdf
- UAE Year of Sustainability (2024) A Guide to Planting Wisely, 5th edition - https://api.uaeyearof.ae/uploads/YOS_53_A_GUIDE_TO_PLANTING_WISELY_EN_26_NOV_abe3bf65b3.pdf
- Department of Health Abu Dhabi: Encyclopedia of Medicinal Plants of the UAE, Moringa peregrina - https://medicinalplants.doh.gov.ae/Encyclopedia-of-medicine-plant-of-UAE/Moringa-peregrina
- World Plants (worldplants.ca): Phoenix dactylifera (secondary compendium, no citations given) - https://www.worldplants.ca/display.php?id=3731
- Wikipedia: Azadirachta indica (secondary source; height and crown width) - https://en.wikipedia.org/wiki/Azadirachta_indica
- Dubai Municipality: Greenery and Plantation Manual 2026 (news release; no irrigation figures published on the page) - https://www.dm.gov.ae/greenery-and-plantation-manual-2026-launched/
- Khaleej Times (24 Dec 2018): Over 4,000 Damas trees uprooted in UAE (Ras Al Khaimah EPDA, on Ministry of Climate Change and Environment instruction) - https://khaleejtimes.com/uae/over-4000-damas-trees-uprooted-in-uae-find-out-why?amp=1
- Zawya: Ras Al Khaimah authority bans Damas seedlings - https://www.zawya.com/en/legal/ras-al-khaimah-authority-bans-damas-seedlings-rhbha6j2
