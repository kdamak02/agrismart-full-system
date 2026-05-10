# AgriSmart

AgriSmart is a full-stack smart agriculture platform for farm monitoring, crop planning, irrigation management, disease detection, satellite field analysis, resource tracking, alerts, and AI-assisted decision support.

The repository is organized as a multi-service project:

- `agrismart-web-react` - React + Vite frontend application.
- `agrismart-web-express` - Express API backend with Prisma and PostgreSQL.
- `agrismart-ai` - FastAPI inference service for field, plant, livestock, and fertilizer AI models.
- `irrigation_agent` - Optional Streamlit/Jetson irrigation control demo.

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Environment Variables](#environment-variables)
- [Quick Start](#quick-start)
- [Run Each Service Manually](#run-each-service-manually)
- [Database Setup](#database-setup)
- [Default Seed Accounts](#default-seed-accounts)
- [API Documentation](#api-documentation)
- [Mobile and Responsive Testing](#mobile-and-responsive-testing)
- [Useful Scripts](#useful-scripts)
- [Troubleshooting](#troubleshooting)
- [GitHub Notes](#github-notes)

## Features

- Authentication with JWT-protected routes.
- Farm and field management with map-based field polygons.
- Dashboard statistics and recent activity.
- Smart irrigation zones, schedules, logs, sensors, and hardware simulation.
- Crop planning by season, crop type, field area, dates, status, and notes.
- Climate and weather views with forecasts and climate alerts.
- Drone flight monitoring and anomaly tracking.
- Resource and cost management for fertilizer, water, fuel, labor, equipment, and more.
- Plant disease detection from uploaded images.
- Satellite patch analysis and AI-generated NDVI, NDWI, and soil-health maps.
- Fertilizer recommendation through the AI inference service.
- AI chat assistant with RAG-style knowledge-base support, voice features, OCR, plant image analysis, and cow body-condition video analysis.
- Optional Jetson/ESP32 irrigation control interface.
- French and English frontend language resources.

## Tech Stack

### Frontend

- React
- Vite
- React Router
- Zustand
- Axios
- Tailwind CSS
- Leaflet / React Leaflet
- Recharts
- Lucide React icons

### Backend

- Node.js
- Express
- Prisma
- PostgreSQL
- JWT authentication
- Groq SDK for assistant features
- ChromaDB integration for vector-store features
- Swagger/OpenAPI docs

### AI Service

- Python
- FastAPI
- Uvicorn
- TensorFlow / Keras
- PyTorch / TorchVision
- OpenCV
- scikit-learn
- Ultralytics YOLO

### Optional Irrigation Agent

- Python
- Streamlit
- PySerial
- Jetson/ESP32 HTTP bridge

## Project Structure

```text
agrismart/
  agrismart-web-react/
    src/
      api/
      components/
      i18n/
      pages/
      services/
      stores/
    package.json
    vite.config.js

  agrismart-web-express/
    prisma/
      schema.prisma
      seed.js
    src/
      ai/
      config/
      middleware/
      routes/
      index.js
      swagger.js
    .env.example
    package.json

  agrismart-ai/
    app/
      main.py
      config.py
      model_loader.py
      plant_disease.py
      fertilizer.py
      bcs_video.py
    models/
    .env.example
    requirements.txt

  irrigation_agent/
    src/
    app.py
    requirements.txt
```

## Prerequisites

Install these before running the full project:

- Node.js 20 or newer.
- npm.
- Python 3.10 or newer.
- PostgreSQL.
- Git.

Optional, depending on the features you want to test:

- ChromaDB server for assistant vector-store memory.
- Groq API key for AI assistant chat, voice, and RAG features.
- Sentinel Hub credentials for real satellite imagery.
- Jetson/ESP32 device or compatible local API for hardware irrigation control.

## Environment Variables

Never commit real `.env` files to GitHub. Use the provided `.env.example` files as templates.

### Backend Environment

Create `agrismart-web-express/.env` from `agrismart-web-express/.env.example`.

```env
DATABASE_URL="postgresql://postgres:password@localhost:5432/agrismart?schema=public"
JWT_SECRET="change-this-secret"
PORT=5000
CORS_ORIGINS=http://localhost:5173

GROQ_API_KEY=
CHROMA_URL=http://localhost:8000
AI_INFERENCE_URL=http://localhost:8000
LLM_MODEL=llama-3.3-70b-versatile

SENTINEL_HUB_CLIENT_ID=
SENTINEL_HUB_CLIENT_SECRET=
```

Important backend variables:

- `DATABASE_URL` - PostgreSQL connection string.
- `JWT_SECRET` - secret used to sign and verify JWT tokens.
- `PORT` - backend port, default is `5000`.
- `CORS_ORIGINS` - comma-separated list of allowed frontend URLs.
- `AI_INFERENCE_URL` - FastAPI AI service URL.
- `GROQ_API_KEY` - required for Groq-powered assistant features.
- `CHROMA_URL` - optional vector database URL.
- `SENTINEL_HUB_CLIENT_ID` and `SENTINEL_HUB_CLIENT_SECRET` - optional real satellite imagery credentials.

### Frontend Environment

The frontend can run without a `.env` file in normal local development because Vite proxies `/api` to the backend.

For phone testing or custom service URLs, create `agrismart-web-react/.env.local`:

```env
VITE_API_URL=http://localhost:5000
VITE_ML_API_URL=http://localhost:8000
VITE_JETSON_API_URL=/jetson-irrigation
JETSON_PROXY_TARGET_URL=http://172.20.10.2:5000
```

Important frontend variables:

- `VITE_API_URL` - Express backend URL.
- `VITE_ML_API_URL` - FastAPI AI inference URL.
- `VITE_JETSON_API_URL` - frontend URL for Jetson irrigation requests.
- `JETSON_PROXY_TARGET_URL` - Vite dev-server proxy target for the Jetson API.

### AI Environment

Create `agrismart-ai/.env` from `agrismart-ai/.env.example`.

```env
MODEL_PATH=models/crop planning/u-net_multi_final.h5
BCS_MODEL_PATH=models/lifestock/best_bcs_model_vision_transformer.pt
ANIMAL_CLASSIFIER_PATH=models/lifestock/cattle_breed_results/efficientnet_classifier_production.pt
MULTITASK_MODEL_PATH=models/lifestock/results_multitask/best_densenet.pt
MULTITASK_LABEL_MAP_PATH=models/lifestock/results_multitask/multitask_label_mappings.json
PLANT_CLASSIFIER_PATH=models/plant deseases/plant_classifier_final.keras
DISEASE_CLASSIFIER_PATH=models/plant deseases/disease_classifier_final.keras
PLANT_LABELS_PATH=models/plant deseases/plant_labels.json
DISEASE_LABELS_PATH=models/plant deseases/disease_labels.json
BCS_OUTPUT_DIR=outputs
API_HOST=0.0.0.0
API_PORT=8000
APP_ENV=development
ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

## Quick Start

These commands run the main web application locally.

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd agrismart
```

### 2. Start PostgreSQL and create the database

```bash
createdb agrismart
```

If `createdb` is not available, use `psql`:

```bash
psql -U postgres -c "CREATE DATABASE agrismart;"
```

### 3. Configure the backend

```bash
cd agrismart-web-express
npm install
copy .env.example .env
```

On macOS/Linux:

```bash
cp .env.example .env
```

Edit `.env` and set at least:

```env
DATABASE_URL="postgresql://postgres:password@localhost:5432/agrismart?schema=public"
JWT_SECRET="change-this-secret"
PORT=5000
CORS_ORIGINS=http://localhost:5173
AI_INFERENCE_URL=http://localhost:8000
```

Sync the database schema and seed demo data:

```bash
npx prisma db push
npm run db:seed
```

Start the backend:

```bash
npm run dev
```

Backend URL:

```text
http://localhost:5000
```

### 4. Start the frontend

Open a new terminal:

```bash
cd agrismart-web-react
npm install
npm run dev
```

Frontend URL:

```text
http://localhost:5173
```

### 5. Optional: start the AI inference service

Open a new terminal:

```bash
cd agrismart-ai
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

On macOS/Linux:

```bash
cd agrismart-ai
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

AI service URL:

```text
http://localhost:8000
```

## Run Each Service Manually

### Express Backend

```bash
cd agrismart-web-express
npm install
npx prisma db push
npm run db:seed
npm run dev
```

Health check:

```text
http://localhost:5000/api/health
```

### React Frontend

```bash
cd agrismart-web-react
npm install
npm run dev
```

Local app:

```text
http://localhost:5173
```

### FastAPI AI Service

```bash
cd agrismart-ai
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Health check:

```text
http://localhost:8000/health
```

### Optional Irrigation Agent

```bash
cd irrigation_agent
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

The Streamlit app expects a Jetson API with:

```text
GET  /status
POST /control
```

By default, `irrigation_agent/app.py` points to:

```text
http://172.20.10.2:5000
```

Change that address in `app.py` if your Jetson or local hardware bridge uses another IP.

## Database Setup

The backend uses Prisma with PostgreSQL.

Useful commands:

```bash
cd agrismart-web-express
npx prisma db push
npm run db:seed
```

The seed script creates demo users, farms, fields, sensors, irrigation zones, crop plans, weather records, drone flights, resource usage, disease detections, and alerts.

Warning: `npm run db:reset` resets the database and deletes existing data.

## Default Seed Accounts

After running `npm run db:seed`, you can log in with:

```text
Email: amir@agrismart.tn
Password: password123
Role: FARMER
```

```text
Email: rayen@agrismart.tn
Password: password123
Role: AGRONOMIST
```

## API Documentation

The Express backend exposes Swagger/OpenAPI documentation:

```text
http://localhost:5000/api/docs
```

OpenAPI JSON:

```text
http://localhost:5000/api/docs.json
```

Main API groups:

- Auth
- Farms
- Irrigation
- Crops
- Weather
- Drones
- Resources
- Diseases
- Chat
- Alerts
- Dashboard
- Assistant
- Hardware
- Satellite
- Fertilizer

## Mobile and Responsive Testing

To test the app on a phone connected to the same Wi-Fi as your computer:

### 1. Find your computer IP address

On Windows PowerShell:

```powershell
Get-NetIPAddress -AddressFamily IPv4
```

Look for the `Wi-Fi` IPv4 address, for example:

```text
192.168.1.157
```

### 2. Allow phone access in the backend CORS config

In `agrismart-web-express/.env`, set:

```env
CORS_ORIGINS=http://localhost:5173,http://192.168.1.157:5173
```

Replace `192.168.1.157` with your real Wi-Fi IP.

### 3. Start the backend

```bash
cd agrismart-web-express
npm run dev
```

### 4. Start Vite on the local network

PowerShell:

```powershell
cd agrismart-web-react
$env:VITE_API_URL="http://192.168.1.157:5000"
npm run dev -- --host 0.0.0.0
```

On macOS/Linux:

```bash
cd agrismart-web-react
VITE_API_URL=http://192.168.1.157:5000 npm run dev -- --host 0.0.0.0
```

### 5. Open the app on your phone

```text
http://192.168.1.157:5173
```

When checking responsive behavior, test:

- Login and register screens.
- Sidebar and navigation.
- Dashboard cards and charts.
- Field maps and popups.
- Forms and drawers.
- Tables and lists.
- Image/video upload screens.
- Portrait and landscape rotation.

If the page does not load on your phone, make sure:

- Your phone and computer are on the same Wi-Fi network.
- Windows Firewall allows Node.js on private networks.
- The frontend was started with `--host 0.0.0.0`.
- You are using the computer Wi-Fi IP, not `localhost`.

## Useful Scripts

### Backend Scripts

Run from `agrismart-web-express`:

```bash
npm run dev       # Start Express with nodemon
npm start         # Start Express with node
npm run db:seed   # Seed demo data
npm run db:reset  # Reset database and delete existing data
```

For development schema sync:

```bash
npx prisma db push
```

### Frontend Scripts

Run from `agrismart-web-react`:

```bash
npm run dev      # Start Vite dev server
npm run build    # Build production frontend
npm run preview  # Preview production build
npm run lint     # Run ESLint
```

### AI Scripts

Run from `agrismart-ai`:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

## Troubleshooting

### Backend cannot connect to database

Check:

- PostgreSQL is running.
- The database exists.
- `DATABASE_URL` has the correct username, password, host, port, and database name.
- You ran `npx prisma db push`.

### Login fails after seeding

Check that the backend is running and that you are using:

```text
amir@agrismart.tn / password123
```

or:

```text
rayen@agrismart.tn / password123
```

### Frontend cannot call the backend

Check:

- Backend is running on `http://localhost:5000`.
- Frontend is running on `http://localhost:5173`.
- `CORS_ORIGINS` includes the frontend URL.
- If testing on a phone, `VITE_API_URL` uses the computer IP address, not `localhost`.

### AI features do not work

Check:

- The FastAPI service is running on `http://localhost:8000`.
- `AI_INFERENCE_URL=http://localhost:8000` is set in the backend `.env`.
- Model files exist in `agrismart-ai/models`.
- Python dependencies installed successfully.

### Satellite imagery does not use real provider data

Set these in the backend `.env`:

```env
SENTINEL_HUB_CLIENT_ID=your-client-id
SENTINEL_HUB_CLIENT_SECRET=your-client-secret
```

Without these credentials, only fallback or simulated data may be available, depending on the route.

### Assistant chat or voice features fail

Set:

```env
GROQ_API_KEY=your-groq-api-key
```

If vector-store features are needed, also configure:

```env
CHROMA_URL=http://localhost:8000
```

### Phone cannot open the Vite app

Check:

- Phone and computer are on the same Wi-Fi.
- Vite is running with `--host 0.0.0.0`.
- Windows Firewall allows Node.js.
- You opened `http://<computer-ip>:5173`, not `http://localhost:5173`.

## GitHub Notes

Before pushing to GitHub:

- Commit this root `README.md`.
- Keep `.env` files out of Git.
- Keep only `.env.example` files in Git.
- Consider Git LFS for large model files such as `.pt`, `.h5`, and `.keras`.
- Do not publish real API keys, database passwords, JWT secrets, or private hardware IPs.

Recommended commit flow:

```bash
git status
git add README.md
git commit -m "Add project README"
git push
```
