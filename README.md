# AgniShakti

**Visual Fire & Smoke Detection, Verification, and Multi-Tenant Emergency Dispatch Platform**

AgniShakti turns existing USB webcams, IP/RTSP streams, and local video feeds into an active fire and early-smoke early-warning network. It runs computer-vision inference locally on your hardware while coordinating organizations, property sites, and responder dispatch teams through Firebase.

---

## Architecture Overview

AgniShakti operates in two modes depending on where it runs:

1. **Hosted Product Site (Vercel)**
   - When deployed on Vercel (`VERCEL=1` or `NEXT_PUBLIC_SITE_MODE=marketing`), AgniShakti serves only the public product landing page (`/`).
   - Protected app routes (`/login`, `/setup`, `/admin`, `/owner-dashboard`, `/provider/*`) redirect to `/`, and the **Get AgniShakti** CTA links directly to this repository.
2. **Local Organization Node (Self-Hosted)**
   - Cloned locally and launched via `setup.bat` / `agnishakti.exe` (Windows) or `setup.sh` (macOS/Linux).
   - Runs both the **Next.js web console** (`http://127.0.0.1:3000`) and the **Python FastAPI AI service** (`http://127.0.0.1:8000`) locally, connected to your organization's Firebase project.

### Detection & Escalation Pipeline

1. **Local Cascade Inference (`src/ai_backend/ai_service.py` + `src/ai_backend/runtime/`)**
   - **Stage 1 — Detector (`detector_fp32.pt`)**: Scans camera frames for `fire` and `smoke` regions with bounding boxes and confidence scores.
   - **Stage 2 — Verifier (`verifier/verifier_best.pt`)**: Re-evaluates candidate crops to suppress false positives (e.g., orange lighting, reflections, steam).
   - **Temporal & Safe-Zone Filtering**: Supports excluding controlled burn zones (stoves, hearths) and requires sustained detections before triggering.
2. **30-Second Property Verification Countdown**
   - When a hazard is confirmed, the property monitor displays a 30-second countdown modal with the captured evidence frame and monitor PIN abort option (to cancel false alarms).
   - Includes a **Mock Drill** mode (live or video-fed) that runs the full escalation flow labeled clearly as a simulated drill for responder training, plus an offline **Test Video** analyzer that does not dispatch responders.
3. **Multi-Channel Alerting & Responder Dispatch**
   - Escalated incidents are persisted to Firestore under the organization, emailed via SMTP, optionally sent via WhatsApp (Twilio), and routed immediately to organization responders.
   - Responders view the captured snapshot, an interactive site map (OpenStreetMap + bundled offline `world-atlas` fallback), unit GPS tracking, owner contact details, and a 5-stage response workflow (`Dispatched`, `En Route`, `On Scene`, `Resolved`, `False Alarm`) with an audit trail.

---

## Multi-Tenant Organization Roles

| Role | Portal Route | Responsibilities |
| :--- | :--- | :--- |
| **Organization Admin** | `/admin` | Creates the organization via `/setup`, configures Public vs. Private network access, provisions Responder & Property User accounts, monitors organization-wide alerts, and exports safe Connect JSON profiles. |
| **Property User** | `/owner-dashboard` | Manages one protected property (GPS coordinates via interactive world map, WhatsApp contact, monitor abort PIN), auto-discovers connected cameras, toggles live monitoring, tests video feeds, and runs mock drills. |
| **Organization Responder** | `/provider/dashboard` | Monitors all real incidents and mock drills across the organization's sites, inspects evidence snapshots and embedded site maps, shares live unit GPS, and updates dispatch status + field notes. |

---

## Quick Start (Fresh Clone on Windows)

### Prerequisites
- **Node.js** 18+
- **Python** 3.10+
- **Firebase Project** with **Authentication (Email/Password enabled)** and **Firestore Database**

### One-Step Setup
```bat
git clone https://github.com/Frostyanand/Project-AgniShakti.git
cd Project-AgniShakti
setup.bat
```

`setup.bat` automatically:
1. Creates `.env.local` from `.env.example` if missing.
2. Installs Node.js dependencies (`npm install`).
3. Creates `src/ai_backend/venv` and installs Python dependencies (`src/ai_backend/requirements.txt`).
4. Runs `scripts/download_models.py` to fetch detection weights from `AGNI_MODELS_GDRIVE_URL` into `src/ai_backend/models/active/`.
5. Compiles `agnishakti.exe` (if not present) and launches both Next.js and FastAPI with a live terminal window for logs.

> **macOS / Linux:** Run `chmod +x setup.sh && ./setup.sh`.

### First-Time Organization Setup (`/setup`)
1. Once the app opens in Chrome, navigate to `/setup` (or click **Set Up Organization** from `/login`).
2. Upload or paste your **Firebase Web SDK** config and **Firebase Admin Service Account JSON** (saved locally in `config/` and ignored by git), or populate `.env.local`.
3. Create your Organization Admin account and choose **Private** (admin-provisioned users only) or **Public** (users can join via organization code).
4. From `/admin`, provision Responder and Property User accounts, or export a safe **Connect JSON** file (which never exposes your Admin Service Account key) for remote desktop nodes.

---

## Model Weights Configuration

Large model weights (`*.pt`, `*.onnx`, `*.engine`) and training datasets (`fire-smoke_Training/`) are excluded from Git via `.gitignore`.

To enable automatic weight download during `setup.bat`, set `AGNI_MODELS_GDRIVE_URL` in `.env.local` (or `.env.example`) to a public Google Drive link containing `agnishakti_models.zip` with the following structure:
```text
src/ai_backend/models/active/
├── detector_fp32.pt
└── verifier/
    └── verifier_best.pt
```

---

## Repository Structure

```text
agnishakti/
├── src/
│   ├── app/
│   │   ├── page.js                 # Landing page (marketing + local entry)
│   │   ├── login/                  # Unified role-routed login & public org join
│   │   ├── setup/                  # Local organization & Firebase setup wizard
│   │   ├── admin/                  # Organization Admin workspace
│   │   ├── owner-dashboard/        # Property User monitoring & camera console
│   │   ├── provider/dashboard/     # Responder Dispatch Console
│   │   └── api/                    # Next.js API routes (auth, admin, alerts, orgs)
│   ├── components/
│   │   ├── LandingPage.jsx         # Commercial product landing page
│   │   ├── LocationPicker.jsx      # Keyless OSM + offline vector world map modal
│   │   ├── IncidentMap.jsx         # Embedded responder site & unit map
│   │   └── owner/                  # Camera discovery, feed tile, countdown, mock drill
│   ├── ai_backend/
│   │   ├── ai_service.py           # FastAPI inference & video analysis service
│   │   ├── runtime/                # Cascade detector + verifier inference pipeline
│   │   └── requirements.txt
│   └── lib/                        # Firebase adapters, runtime config, deployment mode
├── scripts/
│   ├── download_models.py          # Fetches/copies model weights into models/active
│   ├── package_models.py           # Packages trained weights into agnishakti_models.zip
│   └── launcher/                   # C# source for agnishakti.exe Windows launcher
├── setup.bat / setup.sh            # Cross-platform local bootstrap scripts
└── .env.example                    # Environment template
```

---

## Tech Stack
- **Frontend:** Next.js 15 (App Router), React 19, Tailwind CSS v4, Lucide Icons, Leaflet + OpenStreetMap + `world-atlas`
- **AI Service:** Python, FastAPI, Uvicorn, Ultralytics YOLO, PyTorch, OpenCV
- **Auth & Data:** Firebase Auth + Firestore (multi-tenant organization scoping)
- **Notifications:** Nodemailer (SMTP) & Twilio (WhatsApp, optional)
