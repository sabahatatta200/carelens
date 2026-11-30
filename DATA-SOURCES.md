# CareLens Data Sources

## Live facility location data
OpenStreetMap / Overpass API
- https://wiki.openstreetmap.org/wiki/Overpass_API
- Healthcare tags include `amenity=hospital`, `amenity=clinic`, `amenity=doctors`, `healthcare=*` and `healthcare:speciality=*`.

## Pakistan city/area geocoding
OpenStreetMap Nominatim
- https://nominatim.org/
- CareLens restricts typed location searches to Pakistan (`countrycodes=pk`).

## Doctor verification
Pakistan Medical & Dental Council
- https://pmdc.pk/
- Users should verify an individual doctor's license validity and registered qualifications in the PM&DC practitioner register.

## Maps
Google Maps coordinate links are used only to open a selected facility location in the user's browser.

## Important limitation
Open map datasets do not guarantee complete individual-doctor coverage, current specialty rosters, clinical quality, appointment availability or live prices. CareLens therefore labels its facility ranking as a navigation suggestion, not a medical quality ranking.
