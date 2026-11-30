# CareLens QA Report

Validated on 2026-09-12. Re-checked on 2026-11-27 (see "Fixes 2026-11-27" below).

## Passed
- `server.js` syntax check
- `public/app.js` syntax check
- homepage returns HTTP 200
- `/api/health` reports live locator + care guide enabled
- demo login works
- demo appointment booking works
- demo payment + receipt generation works
- booking/payment test data restored after QA
- Pakistan city geocoding has a local fallback when live internet lookup is unavailable
- nearby facility API has a local fallback when Overpass is unavailable
- Care Guide routes a routine dermatology example correctly
- Care Guide escalates chest pain + shortness of breath to emergency care guidance
- Care Guide inputs are not persisted to CareLens JSON files

## Live-data note
The execution environment used for QA blocks outbound fetches, so OpenStreetMap/Overpass and Nominatim automatically fell back to the local demo data during testing. On an internet-connected computer, the server attempts the live OpenStreetMap endpoints first.

## Fixes 2026-11-27
- Live map: the public Overpass mirrors are now asked in parallel (4 mirrors, first good answer wins, 15 s limit). One mirror being "at capacity" no longer breaks the live search.
- When the live map is busy, the fallback only shows sample facilities inside the chosen radius, and the page says clearly that live data is busy (before, a user in Karachi saw Islamabad sample clinics as "nearby").
- Care Guide now uses the age: children are routed to Pediatrics, a fever in a baby under 1 year is same-day urgent, and older adults get a reminder not to delay.
- Invalid JSON requests return 400 instead of 500; very large requests no longer hang; unknown /api/ routes return 404 JSON instead of the home page.
- Booking buttons use data attributes instead of inline JavaScript (a service name with an apostrophe would have broken the button).
- Provider search shows an error instead of failing silently; Escape closes dialogs; dialog close buttons have an accessible label.
- Tested: API checks, full click-through in headless Chromium (login, booking, demo payment, provider search, Care Guide emergency route), no console errors, no horizontal scroll at 375 px.
