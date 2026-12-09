# Map tile access fix — 26 October 2026

The reported screenshot displayed repeated OpenStreetMap 403 Access blocked tiles. The app sent a global Referrer-Policy: same-origin response header, suppressing the referrer on cross-origin tile requests. OSM requires valid browser referrers and documents a canonical tile URL. This was a concrete integration defect consistent with the block message; the fixed browser session now renders normal Dubai map tiles.

## Changes

- `web/js/sitemap.js`: uses https://tile.openstreetmap.org/{z}/{x}/{y}.png and sets referrerPolicy: origin specifically on tile images. Only the app origin is sent, not its project path/query. The server's stricter global policy remains unchanged.
- Retained linked OpenStreetMap attribution and normal browser tile caching. No proxy, cache-busting, bulk fetching, alternate identities or provider-block bypass was added.
- Added an error status for failed tile requests and a reversible Hide/Show basemap button. Plot coordinates and drawing overlays remain available without the basemap.
- `web/css/app.css`: map mode hides the design dashboard to give the map room at narrow window widths, and wraps its toolbar. Closing the map restores the dashboard.
- `tests/map-tiles.mjs`: verifies tile URL/referrer/attribution, failed and mixed tile loads, recovery, hide/show and map-mode restoration.
- This report, README link and `docs/map-tiles-fixed.png` capture verification. No project data changed.

## Verification

The map regression test and sitemap.js syntax check passed. Browser verification confirmed canonical tile URLs, origin-only image referrer policy and loaded tiles. Visual inspection showed normal Dubai map content instead of 403 panels. Hide/Show basemap worked; Back to 3D restored the dashboard. [Verified map](map-tiles-fixed.png).

The local preview server was restarted on localhost port 8779. Refresh existing app tabs to load the new code.

OSM is an external best-effort tile service. A provider can still reject requests for other reasons. An error image served with HTTP 200 cannot be recognized by the standard image-error event; the manual basemap toggle remains available. This change does not add offline map caching or guarantee external-service availability.

Reference: [OpenStreetMap Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/), particularly canonical URL, browser referrer, attribution and caching requirements.
