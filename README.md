# Weather-Aware Truck Routing

A full-stack starter app for comparing truck routes using weather, load weight, and estimated travel time. The backend is Django REST Framework; the frontend is React + TypeScript + Vite.

## Project layout

- `frontend/` React app and map interface
- `backend/` Django API and route/weather risk logic

## Run locally

1. Create `backend/.env` from `backend/.env.example` and set a random `DJANGO_SECRET_KEY`.
2. Create a virtual environment and install backend dependencies:
   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   python manage.py migrate
   python manage.py runserver
   ```
3. In another terminal, create `frontend/.env` from `frontend/.env.example`, then:
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
4. Open the Vite URL (normally `http://localhost:5173`).

The initial version uses public OpenStreetMap Nominatim geocoding, OSRM routing, Photon place suggestions, and Open-Meteo forecast data. The routing API returns up to three distinct routes; some trips have fewer alternatives in the road network. Set `OPENROUTESERVICE_API_KEY` to use the OpenRouteService truck profile, though alternative counts still depend on the roads available.

Weather risk uses the assessment thresholds and separates hourly rain from snowfall. Winter watches additionally flag forecast snow, potential icing, and low visibility. These are forecast indicators, not live road-condition or closure reports. The app reports an error when a requested checkpoint falls outside the weather provider's forecast window instead of treating missing data as clear weather. The route score sorts by severe miles, high miles, average risk, then travel duration.

## Deploy on Render

The root `render.yaml` defines a Django API web service and a Vite static site. To deploy both:

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint**, connect this repository, and apply the Blueprint.
3. Render generates `DJANGO_SECRET_KEY` and passes the API URL to the frontend build.
4. The Blueprint allows the frontend origin `https://utkarsh-routing-web.onrender.com`. If Render assigns a different frontend URL, update `FRONTEND_ORIGIN` in the API service's environment settings to that exact URL and redeploy the API.

The API health check is available at `/api/health/`. The free API service may spin down after inactivity, so its first request afterward can take longer. The current API does not persist application data; add a managed database if persistent data is introduced later.
