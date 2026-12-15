# AgniSetu - AI-Powered Fire Detection and Alert System

## 🔥 Project Overview

**AgniSetu** (meaning "Fire Bridge" in Sanskrit) is a comprehensive, AI-powered fire safety system that uses computer vision (YOLOv8) and Google Gemini AI to identify fire and smoke in real-time through camera feeds. When fire or smoke is detected, the system automatically verifies with Gemini AI, then alerts property owners and nearby fire stations via email, enabling rapid emergency response.

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** v18+ 
- **Python** 3.8+ with pip
- **Firebase Project** with Firestore enabled
- **Google Gemini API Key**
- **SMTP Email** credentials (Gmail recommended)

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/Shudhanshu9122/AGNISHAKTI-.git
   cd agnishakti
   ```

2. **Install Node.js dependencies**
   ```bash
   npm install
   ```

3. **Set up Python AI Service**
   ```bash
   cd src/ai_backend
   python -m venv venv
   
   # Windows
   venv\Scripts\activate
   
   # macOS/Linux
   source venv/bin/activate
   
   pip install -r requirements.txt
   cd ../..
   ```

4. **Create environment file**
   
   Create a `.env.local` file in the root directory with the following variables:
   
   ```env
   # Firebase Client Config (for frontend)
   NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id
   NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=your_measurement_id
   
   # Firebase Admin SDK (for server-side)
   FIREBASE_PROJECT_ID=your_project_id
   FIREBASE_CLIENT_EMAIL=your_service_account_email
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   
   # Python AI Service
   PYTHON_SERVICE_URL=http://127.0.0.1:8000
   NEXTJS_API_URL=http://localhost:3000/api/alerts/trigger
   DEFAULT_CAMERA_ID=your_default_camera_id
   
   # Email Configuration (Gmail SMTP)
   EMAIL_FROM=your_email@gmail.com
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your_email@gmail.com
   SMTP_PASS=your_app_password
   
   # Gemini AI (comma-separated for multiple keys)
   ENABLE_GEMINI=true
   GEMINI_API_KEYS=your_gemini_api_key_1,your_gemini_api_key_2
   
   # Security Keys
   PROVIDER_SECRET=your_strong_secret_key
   SERVICE_KEY=your_service_key
   
   # Optional: Google Maps API (for LocationPicker)
   NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
   ```

5. **Run the development server**
   ```bash
   npm run dev
   ```
   
   This starts both:
   - **Next.js** frontend on [http://localhost:3000](http://localhost:3000)
   - **Python AI Service** on [http://localhost:8000](http://localhost:8000)

   To run services separately:
   ```bash
   npm run dev:next    # Only Next.js
   npm run dev:python  # Only Python AI
   ```

---

## ✨ Features

### Core Features
| Feature | Description |
|---------|-------------|
| 🎥 **Real-time Fire Detection** | YOLOv8 custom-trained model with >75% confidence threshold |
| 🧠 **AI Verification** | Google Gemini AI double-checks to reduce false positives |
| 🚨 **Automated Alerting** | Email notifications to owners and fire stations |
| 🏠 **Multi-Property Management** | Monitor multiple properties from one account |
| 📹 **Multi-Camera Support** | Each property supports multiple cameras |
| 🔐 **Role-Based Access** | Separate dashboards for owners and fire station providers |
| 🗺️ **Location-Based Response** | Automatic nearest fire station assignment using Haversine formula |
| ⏱️ **Alert Countdown** | 30-second cancellation window for false alarms |
| 🔄 **10-Minute Cooldown** | Prevents alert spam after notifications |

### New Features

| Feature | Description |
|---------|-------------|
| 💬 **AI Chatbot Assistant** | Gemini-powered chatbot with intent classification for fire safety questions |
| 📍 **Responder Location Tracking** | Real-time GPS tracking for fire responders with live status updates |
| 🚒 **Provider Dashboard** | Full-featured dashboard for fire stations with alert management |
| 🧭 **Emergency Routing** | Auto-generated Google Maps navigation with ETA calculation |
| 🔥 **Live Image Updates** | Detection images refresh every 30 seconds during active alerts |
| 🧹 **Stale Alert Cleanup** | Manual and automatic cleanup of stuck/old alerts |
| 🔄 **Demo Mode** | Reset cooldown feature for demonstrations |

---

## 🏗️ System Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  React Frontend │────▶│ Python AI (8000)│     │  Firebase       │
│  (Next.js 3000) │     │ YOLOv8 Detection│     │  Firestore      │
│                 │◀────│                 │     │  Auth           │
└────────┬────────┘     └─────────────────┘     └────────▲────────┘
         │                                                │
         ▼                                                │
┌─────────────────┐                                       │
│  Next.js API    │───────────────────────────────────────┘
│  Routes         │
│  - Alerts       │──────▶ Gemini AI Verification
│  - Houses       │──────▶ Email Notifications
│  - Cameras      │
│  - Responders   │
└─────────────────┘
```

### Components

| Component | Location | Description |
|-----------|----------|-------------|
| **Python AI Service** | `src/ai_backend/ai_service.py` | FastAPI + YOLOv8 for fire detection |
| **Next.js Backend** | `src/app/backend.js` + API routes | Core logic, Firebase, Gemini, Email |
| **Owner Dashboard** | `src/components/OwnerDashboard.jsx` | Property owner interface |
| **Provider Dashboard** | `src/app/provider/dashboard/page.js` | Fire station interface |
| **AI Chatbot** | `src/components/AgniShaktiChat.jsx` | Gemini-powered assistant |
| **Location Picker** | `src/components/LocationPicker.jsx` | GPS coordinate picker |
| **Responder Tracker** | `src/components/ResponderLocationTracker.jsx` | Live location component |
| **Landing Page** | `src/components/LandingPage.jsx` | Public homepage |
| **Sign In** | `src/components/SignIn.js` | Google OAuth authentication |

---

## 📊 Firebase Firestore Schema

### Collections

| Collection | Document ID | Key Fields |
|------------|-------------|------------|
| `users` | Normalized email | `name`, `email`, `role`, `assignedStations[]` |
| `houses` | Auto-generated | `ownerEmail`, `address`, `coords`, `nearestFireStationId` |
| `cameras` | Auto-generated | `houseId`, `label`, `source`, `streamType`, `isMonitoring` |
| `fireStations` | Auto-generated | `name`, `address`, `phone`, `email`, `coords`, `providerEmail` |
| `alerts` | Auto-generated | `cameraId`, `houseId`, `status`, `detectionImage`, `geminiCheck` |
| `responderLocations` | Responder ID/email | `currentLocation`, `status`, `lastUpdated` |

### Alert Status Flow
```
PENDING → CONFIRMED_BY_GEMINI → SENDING_NOTIFICATIONS → NOTIFIED_COOLDOWN → [DELETED]
    ├──→ REJECTED_BY_GEMINI → [DELETED]
    └──→ CANCELLED_BY_USER → [DELETED]
```

---

## 🔌 API Reference

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Authenticate user |

### Houses
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/houses` | Create new property |
| GET | `/api/houses?ownerEmail=` | Get owner's properties |
| GET | `/api/houses/[id]` | Get single property |
| PATCH | `/api/houses/[id]` | Update property |
| DELETE | `/api/houses/[id]` | Delete property (cascade) |
| POST | `/api/houses/verify-password` | Verify monitoring password |

### Cameras
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/cameras` | Add camera to property |
| GET | `/api/cameras?ownerEmail=` | Get owner's cameras |
| DELETE | `/api/cameras` | Delete camera |

### Monitoring
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/monitoring/start` | Start camera monitoring |
| POST | `/api/monitoring/stop` | Stop camera monitoring |

### Alerts
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/alerts?ownerEmail=` | Get all alerts for owner |
| GET | `/api/alerts/active?ownerEmail=` | Get active alerts only |
| POST | `/api/alerts/trigger` | Trigger alert (Python service) |
| POST | `/api/alerts/client-trigger` | Trigger alert (frontend) |
| POST | `/api/alerts/cancel` | Cancel active alert |
| POST | `/api/alerts/confirm-and-send` | Confirm and send notifications |
| POST | `/api/alerts/verify` | Verify image with Gemini AI |
| POST | `/api/alerts/delete` | Delete/respond to alert |
| POST | `/api/alerts/cleanup-stale` | Clean up stuck alerts |
| POST | `/api/alerts/reset-cooldown` | Reset alerts for demo |
| POST | `/api/alerts/update-image` | Update single alert image |
| POST | `/api/alerts/update-images` | Batch update all alert images |
| GET | `/api/alerts/cleanup` | Cleanup expired alerts |

### Fire Stations
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/stations/register` | Register fire station (requires secret) |

### Provider Dashboard
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/provider/dashboard?providerEmail=` | Get provider dashboard data |

### Responder Location
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/responder/heartbeat` | Send responder heartbeat |
| POST | `/api/responder/update-location` | Update responder location |
| GET | `/api/responder/update-location?responderId=` | Get responder location |

### Location & Routing
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/location` | Location actions (find_nearest, assign_responder, get_routing, reassign) |

### AI Chatbot
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat` | Send chat message to AI assistant |

### Utilities
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/snapshots/[imageId]` | Proxy to Python snapshot service |
| GET | `/api/test-firebase` | Test Firebase connection |
| POST | `/api/test-register` | Test user registration |

---

## 🔐 Security

### Authentication
- Google OAuth via Firebase Authentication
- Role-based access control (owner/provider)

### API Security
- `SERVICE_KEY` header for Python service → Next.js communication
- `PROVIDER_SECRET` header for fire station registration
- Monitoring password protection for properties

### Data Protection
- Sensitive images excluded from email attachments
- Private keys stored in environment variables
- Email normalization prevents duplicate accounts

---

## 🎯 Fire Detection Pipeline

```
1. Frontend captures frame (1 FPS)
   ↓
2. Python YOLO detects fire/smoke (>75% confidence)
   ↓
3. Alert created with PENDING status
   ↓
4. Gemini AI verifies detection (background)
   ↓
5. Status → CONFIRMED_BY_GEMINI or REJECTED_BY_GEMINI
   ↓
6. 30-second countdown modal (user can cancel)
   ↓
7. Gatekeeper checks status → Sends emails
   ↓
8. Status → NOTIFIED_COOLDOWN (10 min)
   ↓
9. Cleanup after cooldown expires
```

---

## 📁 Project Structure

```
agnishakti/
├── src/
│   ├── ai_backend/              # Python AI Service
│   │   ├── ai_service.py        # FastAPI + YOLOv8
│   │   ├── best.pt              # YOLO model weights
│   │   └── saved_snapshots/     # Detection images
│   │
│   ├── app/
│   │   ├── api/                 # Next.js API routes
│   │   │   ├── alerts/          # Alert management
│   │   │   ├── auth/            # Authentication
│   │   │   ├── cameras/         # Camera CRUD
│   │   │   ├── chat/            # AI Chatbot
│   │   │   ├── houses/          # Property management
│   │   │   ├── location/        # Emergency routing
│   │   │   ├── monitoring/      # Start/stop monitoring
│   │   │   ├── provider/        # Provider dashboard data
│   │   │   ├── responder/       # Responder tracking
│   │   │   ├── snapshots/       # Image proxy
│   │   │   └── stations/        # Fire station registration
│   │   │
│   │   ├── owner-dashboard/     # Owner dashboard page
│   │   ├── provider/dashboard/  # Provider dashboard page
│   │   ├── signin/              # Sign in page
│   │   ├── backend.js           # Core backend logic
│   │   ├── responderAssignment.js # Responder matching
│   │   └── alertDispatch.js     # Alert dispatching
│   │
│   ├── components/
│   │   ├── OwnerDashboard.jsx   # Owner UI
│   │   ├── AgniShaktiChat.jsx   # AI Chatbot
│   │   ├── LocationPicker.jsx   # GPS picker
│   │   ├── ResponderLocationTracker.jsx
│   │   ├── LandingPage.jsx
│   │   └── SignIn.js
│   │
│   ├── context/
│   │   └── AuthContext.js       # Firebase auth context
│   │
│   └── lib/
│       ├── firebase.js          # Firebase client config
│       └── firebaseAdmin.js     # Firebase admin config
│
├── public/                      # Static assets
├── .env.local                   # Environment variables
├── package.json
└── README.md
```

---

## 🚀 Deployment

### Python Service
- Requires CUDA GPU for optimal performance (falls back to CPU)
- YOLO model file: `best.pt` in `src/ai_backend/`
- Runs on port 8000

### Next.js Application
- Runs on port 3000
- Requires all Firebase and SMTP credentials
- Deploy to Vercel, AWS, or any Node.js host

### Database
- Firebase Firestore (NoSQL)
- Collections auto-created on first write
- No migrations needed

---

## 🐛 Known Issues

1. **isAlertPending State**: May block new detections until page reload after rejection
2. **Monitoring Stops After Alert**: Auto-stops after first detection
3. **Gemini Rate Limits**: Model fallback handles 429 errors
4. **Cron Job**: Alert cleanup function exists but requires manual trigger

---

## 📚 Tech Stack

| Category | Technologies |
|----------|-------------|
| Frontend | React 19, Next.js 15, Framer Motion, Tailwind CSS |
| Backend | Next.js API Routes, Firebase Admin SDK |
| AI/ML | YOLOv8 (Ultralytics), Google Gemini AI |
| Database | Firebase Firestore |
| Auth | Firebase Authentication (Google OAuth) |
| Email | Nodemailer (SMTP) |
| Icons | Lucide React, React Icons |
| Styling | Tailwind CSS 4 |

---

## 📄 API Testing (Postman)

Import `AgniSetu.postman_collection.json` for pre-configured API requests.

### Quick Tests
```bash
# Trigger Alert
curl -X POST http://localhost:3000/api/alerts/client-trigger \
  -H "Content-Type: application/json" \
  -d '{"cameraId": "cam_id", "imageId": "uuid.jpg", "className": "fire", "confidence": 0.9}'

# Get Active Alerts  
curl "http://localhost:3000/api/alerts/active?ownerEmail=user@example.com"

# Health Check
curl http://localhost:3000/api/health
```

---

## 📝 License & Credits

Built with:
- [YOLOv8](https://github.com/ultralytics/ultralytics) by Ultralytics
- [Google Gemini AI](https://ai.google.dev/)
- [Firebase](https://firebase.google.com/)
- [Next.js](https://nextjs.org/)
- [React](https://react.dev/)

---

*Last Updated: January 2026*
