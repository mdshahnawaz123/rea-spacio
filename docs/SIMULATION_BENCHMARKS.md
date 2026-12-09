# Simulation benchmarks

REA Spacio's environmental figures are early-design estimates. This page records what they have been checked against.
The checks run in `tests/sim-benchmarks.mjs` with every test run.

| What | Reference | Result (Dubai, 25.2° N 55.27° E) |
|---|---|---|
| Sun altitude, all daylight hours, 8 dates through 2026 | NOAA solar calculator algorithm (Meeus, *Astronomical Algorithms*, ch. 25), written separately in the test | worst difference 0.004° |
| Sun azimuth above 10° altitude | same | worst 0.003° |
| Noon altitude, equinox and solstices | 90° − \|latitude − declination\| | within 0.3° |
| Equation of time | same NOAA / Meeus | within 0.2 min |
| VSC, unobstructed vertical window | BRE 209 (3rd ed. 2022): 39.6% | 39.56% |
| VSC, continuous obstruction 25° above the window | BRE 209: about 27%; fine numerical integration of the CIE overcast sky: 27.31% | 27.05% |

Changes made on 2026-12-08 after these checks:
- **Sun declination.** The sun now uses the NOAA / Meeus declination for the actual year. Before, it used Spencer's
  1971 fit, which had drifted by up to about 0.4°. In practice shadow lengths change by well under 1%.
- **Clock time.** The sun box now shows clock time (e.g. UTC+4) next to solar time. In Dubai the two differ by between
  about 3 and 35 minutes over the year.

Not benchmarked here: the average daylight factor (it uses the BRE simplified formula and depends on assumed room
surfaces), wind (a qualitative screen), energy (monthly estimate) and noise (CRTN basic method). For certified
studies, export the model (Export → OBJ, IFC or Rhino-compatible .3dm via dotBIM) to Ladybug / Honeybee, Radiance or
IES VE.
