# CareLens — Easy Full-Stack Healthcare Navigator

CareLens is a portfolio healthcare platform built by **Sabahat Atta** for comparing sample medical-service prices, finding nearby healthcare facilities in Pakistan, booking demo appointments, and using a privacy-minded **Care Guide Agent** to identify a suitable care level and specialist category.

This version stays easy to run. **Docker is optional**: you can use the simple Node.js method with no npm install, or run the same project in Docker. No Java or external database server is required.

## Run on Windows

1. Install **Node.js LTS (18 or newer)** if it is not already installed.
2. Download this repository (green **Code** button → **Download ZIP**) and extract it, or `git clone` it.
3. Double-click `START-WINDOWS.bat`.
4. The launcher waits for the server and opens `http://localhost:3000`.

Or run manually:

```bash
node server.js
```

## Run with Docker

### Easiest Windows Docker method

1. Install and start **Docker Desktop**.
2. Download this repository (green **Code** button → **Download ZIP**) and extract it, or `git clone` it.
3. Double-click `START-DOCKER-WINDOWS.bat`.
4. CareLens builds in a container and opens at `http://localhost:3000`.

To stop it, double-click `STOP-DOCKER-WINDOWS.bat`.

### Terminal method

```bash
docker compose up --build -d
```

Open:

```text
http://localhost:3000
```

Check container status:

```bash
docker compose ps
```

View logs:

```bash
docker compose logs -f
```

Stop CareLens:

```bash
docker compose down
```

The Compose setup uses a named Docker volume called `carelens-data`, so demo bookings and payment records can survive container recreation. To also remove that demo data, run `docker compose down -v`.

## Demo login

- Email: `demo@carelens.health`
- Password: `CareLens123!`

## Main features

### Live Pakistan healthcare locator
- Browser location access or city/area search
- Live hospitals, clinics, doctor practices, pharmacies, dentists and laboratories
- Distance, mapped specialty, emergency tag, opening hours, phone, website and address when the source contains them
- Google Maps directions link
- PM&DC verification link for checking individual practitioner registration/qualifications
- Search radius and facility-type filters
- Graceful local fallback if the live mapping service is temporarily unavailable

### Care Guide Agent
The guide collects:
- current symptoms/problem
- age
- duration
- severity (1–10)
- medical history
- current medicines/allergies
- pregnancy/postpartum information when relevant
- pasted report/lab findings
- optional TXT/CSV/JSON report upload

It returns:
- care level (routine / prompt / urgent / emergency)
- a specialist category to consider
- explanation of the routing factors
- nearby facilities matched by specialty, emergency capability tags and distance
- emergency warning when red flags or very high severity are detected

**It does not diagnose, prescribe medicines, or create a treatment plan.** A qualified clinician must assess the person before treatment decisions.

Health information entered into the Care Guide is processed for the response and is **not written to the CareLens JSON data files**.

### Existing CareLens portfolio features
- sample healthcare price comparison
- sample bookable providers
- demo patient login
- appointment booking
- patient dashboard
- simulated card / mobile wallet / bank payment
- receipt IDs

## Data sources

The easy version intentionally avoids paid API keys:

- **OpenStreetMap / Overpass API** — live nearby healthcare facilities
- **OpenStreetMap Nominatim** — Pakistan city/area geocoding
- **PM&DC** (`https://pmdc.pk/`) — external practitioner verification link
- **Google Maps URL links** — open a facility coordinate in Maps

There is not a single public nationwide Pakistan API in this project that reliably provides every hospital, every individual doctor, live schedules, credentials, ratings and prices together. Live map data can be incomplete, so the UI explicitly asks users to verify practitioner details with PM&DC and contact facilities directly.

## Simple stack

- Frontend: HTML5, CSS3, JavaScript
- Backend: Node.js built-in HTTP server
- Local data: JSON
- Live location: OpenStreetMap / Overpass
- Geocoding: Nominatim
- Maps: Google Maps coordinate links
- Payments: simulated portfolio/demo flow
- Containerization: Docker + Docker Compose (optional)

> GitHub Pages cannot run this project because it needs the Node.js server for its API. Run it locally with the steps above.

## Important healthcare notice

CareLens is a **portfolio/demo healthcare navigation application**, not a medical device or emergency service. The Care Guide provides routing guidance only. It does not diagnose disease, interpret reports as a doctor, prescribe treatment, or guarantee that a listed facility is clinically appropriate or “best.” For emergencies, users are told to seek immediate local emergency care / Rescue 1122 where available.
