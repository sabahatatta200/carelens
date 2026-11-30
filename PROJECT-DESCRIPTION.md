# CareLens — Project Description

**CareLens** is a full-stack healthcare navigation and price-transparency portfolio platform focused on Pakistan. It combines sample medical-service price comparison and appointment booking with a live healthcare locator and a rule-based Care Guide Agent.

Users can share their browser location or search a Pakistani city/area to discover mapped hospitals, clinics, doctor practices, pharmacies, dentists and laboratories. Live facility information is retrieved through OpenStreetMap/Overpass and includes distance, specialties, emergency capability, hours, phone, website and address where available. Users can open results in Google Maps and are directed to PM&DC for practitioner verification.

The **Care Guide Agent** collects current symptoms, symptom duration/severity, medical history, medicines/allergies and optional report/lab text. It then suggests an appropriate *care route* (for example emergency department, same-day assessment, or routine appointment) and a specialist category to consider. When location is available, it ranks nearby facilities by mapped specialty match, emergency capability tags and distance. It intentionally does not diagnose conditions or prescribe treatment.

The platform also retains the original CareLens portfolio flow: compare sample prices, review demo providers, sign in as a demo patient, book appointments, view the My Care dashboard, and complete simulated online payments with receipt IDs.

## Stack
HTML5, CSS3, JavaScript, Node.js built-in HTTP server, REST-style JSON APIs, local JSON persistence, OpenStreetMap/Overpass, Nominatim geocoding, Google Maps links, PM&DC verification links.

## Docker support
CareLens can also run as a containerized portfolio application using Docker and Docker Compose. The container exposes port 3000, includes an application health check, runs as a non-root user, and uses a named volume for persistent demo booking/payment JSON data.
