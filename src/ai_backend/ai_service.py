import base64
import os
import shutil
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import List, Tuple

import cv2
import numpy as np
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel

# Load environment variables from .env file
load_dotenv()

# Use self-contained runtime package inside src/ai_backend/runtime
AI_BACKEND_ROOT = Path(__file__).resolve().parent
REPO_ROOT = AI_BACKEND_ROOT.parents[1]
FIRE_SMOKE_ROOT = REPO_ROOT / "fire-smoke_Training"
if str(AI_BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_BACKEND_ROOT))

from runtime.service_adapter import AgniShaktiDetectorService  # noqa: E402

# ------------------------------
# Setup
# ------------------------------
TEMP_DIR = "temp_videos"
os.makedirs(TEMP_DIR, exist_ok=True)

SNAPSHOT_DIR = "saved_snapshots"
os.makedirs(SNAPSHOT_DIR, exist_ok=True)

ALERT_THROTTLE_SECONDS = 5
_last_alert_time = {}

_DEFAULT_LOCAL_MODELS = AI_BACKEND_ROOT / "models" / "active"
_FALLBACK_TRAINED_MODELS = FIRE_SMOKE_ROOT / "deliverables" / "active"
_RESOLVED_MODEL_DIR = _DEFAULT_LOCAL_MODELS if (_DEFAULT_LOCAL_MODELS / "detector_fp32.pt").exists() else _FALLBACK_TRAINED_MODELS
DELIVERABLES_DIR = Path(os.getenv("AGNI_DELIVERABLES_DIR", str(_RESOLVED_MODEL_DIR)))
TEMPORAL_N = int(os.getenv("AGNI_TEMPORAL_N", "6"))

try:
    detector_service = AgniShaktiDetectorService(DELIVERABLES_DIR, temporal_n=TEMPORAL_N)
    print(
        f"[INFO] AgniShaktiDetectorService loaded from {DELIVERABLES_DIR} "
        f"(device={detector_service.device}, imgsz={detector_service.cascade.imgsz}, "
        f"t_fire={detector_service.cascade.t_fire:.4f}, t_smoke={detector_service.cascade.t_smoke:.4f})"
    )
except Exception as e:
    print(f"[ERROR] Failed to initialize AgniShaktiDetectorService: {e}")
    raise SystemExit(1)

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ZoneMasksPayload(BaseModel):
    polygons: List[List[Tuple[int, int]]]


# ------------------------------
# Core Inference Logic
# ------------------------------
def _serialize_candidate(cand) -> dict:
    return {
        "class": cand.cls_name,
        "confidence": float(cand.conf),
        "bbox": [float(v) for v in cand.xyxy],
        "verifier_bg_prob": cand.verifier_bg_prob,
        "verifier_cls_prob": getattr(cand, "verifier_cls_prob", None),
    }


def _select_best_detection(cascade_out: dict):
    best = cascade_out.get("best")
    if best is None:
        return None
    return _serialize_candidate(best)


def _post_alert_async(nextjs_url: str, alert_payload: dict, camera_id: str) -> None:
    """Dispatch alert webhook asynchronously so video streams never stall on HTTP timeouts."""
    def _send() -> None:
        try:
            response = requests.post(
                f"{nextjs_url}/api/alerts/client-trigger",
                json=alert_payload,
                headers={"Content-Type": "application/json"},
                timeout=10,
            )
            if response.status_code in (200, 201):
                print(f"[PYTHON] Alert triggered successfully for camera {camera_id}")
            else:
                print(f"[PYTHON] Alert trigger response: {response.status_code} - {response.text}")
        except Exception as e:
            print(f"[PYTHON] Error triggering alert: {e}")

    threading.Thread(target=_send, daemon=True).start()


def infer_and_draw(frame, camera_id=None, notify: bool = True):
    """Run FireSmokeCascade (YOLO26 + Verifier + TemporalGate), draw boxes, and trigger Next.js alerts."""
    safe_camera_id = camera_id or os.getenv("DEFAULT_CAMERA_ID", "demo_camera")
    out = detector_service.analyze(frame, camera_id=safe_camera_id, use_temporal=True)
    annotated = detector_service.draw_candidates(frame, out)
    best_detection = _select_best_detection(out) if (notify and out.get("alarm")) else None

    if best_detection:
        current_time = time.time()
        last_time = _last_alert_time.get(safe_camera_id, 0)
        if current_time - last_time < ALERT_THROTTLE_SECONDS:
            return annotated

        try:
            _last_alert_time[safe_camera_id] = current_time
            _, buffer = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 80])
            image_base64 = base64.b64encode(buffer).decode("utf-8")

            image_id = f"{safe_camera_id}_{uuid.uuid4()}.jpg"
            snapshot_path = os.path.join(SNAPSHOT_DIR, image_id)
            if cv2.imwrite(snapshot_path, annotated):
                print(f"[PYTHON] Fire detected: {best_detection['class']} ({best_detection['confidence']:.2f})")
                nextjs_url = os.getenv("NEXTJS_API_URL", "http://localhost:3000")
                alert_payload = {
                    "cameraId": safe_camera_id,
                    "imageId": image_id,
                    "imageBase64": image_base64,
                    "className": best_detection["class"],
                    "confidence": best_detection["confidence"],
                    "bbox": best_detection["bbox"],
                    "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime()),
                }
                _post_alert_async(nextjs_url, alert_payload, safe_camera_id)
        except Exception as e:
            print(f"[PYTHON] Error preparing alert: {e}")

    return annotated


def process_video_stream(video_source, camera_id=None, notify: bool = True):
    """Open video source, run FireSmokeCascade per frame, and yield MJPEG stream."""
    if camera_id is None and isinstance(video_source, str) and os.path.isfile(video_source):
        filename = os.path.basename(video_source)
        if "_" in filename:
            camera_id = filename.split("_")[0]

    cap = cv2.VideoCapture(video_source)
    if not cap.isOpened():
        print(f"[ERROR] Could not open video source: {video_source}")
        return

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            processed_frame = infer_and_draw(frame, camera_id, notify=notify)
            ok, buffer = cv2.imencode(".jpg", processed_frame)
            if not ok:
                continue
            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + buffer.tobytes() + b"\r\n"
            )
    finally:
        cap.release()
        try:
            if isinstance(video_source, str) and os.path.isfile(video_source):
                os.remove(video_source)
        except Exception as e:
            print(f"[CLEANUP] Failed to delete video file {video_source}: {e}")


# ------------------------------
# API Endpoints
# ------------------------------
@app.get("/health")
def health():
    c = detector_service.cascade
    return {
        "ok": True,
        "device": detector_service.device,
        "imgsz": c.imgsz,
        "t_fire": c.t_fire,
        "t_smoke": c.t_smoke,
        "verifier_enabled": (c.verifier_fn is not None) or (c.verifier_batch_fn is not None),
        "veto_bg_threshold": c.veto_bg_threshold,
        "min_cls_prob": c.min_cls_prob,
        "use_half": c.use_half,
        "temporal_n": c.temporal_n,
    }


@app.post("/zones/{camera_id}")
def set_zones(camera_id: str, payload: ZoneMasksPayload):
    detector_service.set_camera_zones(camera_id, payload.polygons)
    return {"ok": True, "camera_id": camera_id, "num_zones": len(payload.polygons)}


@app.post("/upload_video")
async def upload_video(video: UploadFile = File(...)):
    unique_filename = f"{uuid.uuid4()}_{video.filename}"
    file_path = os.path.join(TEMP_DIR, unique_filename)
    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(video.file, buffer)
        return JSONResponse(content={"filename": unique_filename})
    except Exception as e:
        return JSONResponse(content={"error": f"Failed to save file: {e}"}, status_code=500)


@app.post("/upload_video/{camera_id}")
async def upload_video_for_camera(camera_id: str, video: UploadFile = File(...)):
    unique_filename = f"{camera_id}_{uuid.uuid4()}_{video.filename}"
    file_path = os.path.join(TEMP_DIR, unique_filename)
    try:
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(video.file, buffer)
        return JSONResponse(
            content={
                "filename": unique_filename,
                "camera_id": camera_id,
                "original_filename": video.filename,
                "uploaded_at": None,
            }
        )
    except Exception as e:
        return JSONResponse(content={"error": f"Failed to save file: {e}"}, status_code=500)


@app.get("/video_feed/{video_name}")
def video_feed(video_name: str, diagnostic: bool = False):
    video_path = os.path.join(TEMP_DIR, video_name)
    if not os.path.exists(video_path):
        return JSONResponse(content={"error": "Video not found"}, status_code=404)
    camera_id = video_name.split("_")[0] if "_" in video_name else None
    return StreamingResponse(
        process_video_stream(video_path, camera_id=camera_id, notify=not diagnostic),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.get("/video_feed/{camera_id}/{video_name}")
def video_feed_for_camera(camera_id: str, video_name: str, diagnostic: bool = False):
    video_path = os.path.join(TEMP_DIR, video_name)
    if not os.path.exists(video_path):
        return JSONResponse(content={"error": "Video not found"}, status_code=404)
    if not video_name.startswith(f"{camera_id}_"):
        return JSONResponse(content={"error": "Video does not belong to this camera"}, status_code=403)
    return StreamingResponse(
        process_video_stream(video_path, camera_id, notify=not diagnostic),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.get("/webcam_feed")
def webcam_feed():
    return StreamingResponse(process_video_stream(0), media_type="multipart/x-mixed-replace; boundary=frame")


@app.get("/webcam_feed/{camera_id}")
def webcam_feed_for_camera(camera_id: str):
    return StreamingResponse(
        process_video_stream(0, camera_id=camera_id),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.get("/snapshots/{image_id}")
def get_snapshot(image_id: str):
    snapshot_path = os.path.join(SNAPSHOT_DIR, image_id)
    if not os.path.exists(snapshot_path):
        raise HTTPException(status_code=404, detail="Image not found")
    return FileResponse(snapshot_path, media_type="image/jpeg")


@app.post("/capture_frame/{camera_id}")
async def capture_frame(camera_id: str):
    try:
        cap = cv2.VideoCapture(0)
        ret, frame = cap.read()
        cap.release()
        if not ret or frame is None:
            return JSONResponse(content={"error": "Failed to capture frame from camera"}, status_code=500)
        image_id = f"{camera_id}_{uuid.uuid4()}.jpg"
        snapshot_path = os.path.join(SNAPSHOT_DIR, image_id)
        if not cv2.imwrite(snapshot_path, frame):
            return JSONResponse(content={"error": "Failed to save snapshot"}, status_code=500)
        return JSONResponse(content={"imageId": image_id, "cameraId": camera_id})
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=500)


@app.get("/latest_snapshot/{camera_id}")
async def get_latest_snapshot(camera_id: str):
    try:
        if not os.path.exists(SNAPSHOT_DIR):
            return JSONResponse(content={"error": "Snapshot directory not found", "imageId": None}, status_code=404)
        all_jpgs = [f for f in os.listdir(SNAPSHOT_DIR) if f.endswith(".jpg")]
        cam_jpgs = [f for f in all_jpgs if f.startswith(f"{camera_id}_")]
        snapshot_files = cam_jpgs or all_jpgs
        if not snapshot_files:
            return JSONResponse(content={"error": "No snapshots found", "imageId": None}, status_code=404)
        snapshot_files.sort(key=lambda x: os.path.getmtime(os.path.join(SNAPSHOT_DIR, x)), reverse=True)
        return JSONResponse(content={"imageId": snapshot_files[0], "cameraId": camera_id})
    except Exception as e:
        return JSONResponse(content={"error": str(e), "imageId": None}, status_code=500)


@app.post("/analyze_and_save_frame")
async def analyze_and_save_frame(
    file: UploadFile = File(...),
    camera_id: str = Form(default=None),
    temporal: bool = Form(default=False),
):
    """Run FireSmokeCascade (YOLO26 + Pyronear rule + zone masks + EfficientNetV2-B0 verifier)."""
    try:
        contents = await file.read()
        nparr = np.frombuffer(contents, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if frame is None:
            return JSONResponse(content={"error": "Could not decode image."}, status_code=400)

        fh, fw = frame.shape[:2]
        safe_cam = camera_id or os.getenv("DEFAULT_CAMERA_ID", "demo_camera")
        out = detector_service.analyze(frame, camera_id=safe_cam, use_temporal=bool(temporal))
        detections_list = [_serialize_candidate(c) for c in out.get("candidates", [])]

        best_detection = None
        if out.get("alarm"):
            best_detection = _select_best_detection(out)
        elif not temporal:
            for c in out.get("candidates", []):
                thr = detector_service.cascade.t_fire if c.cls_id == 0 else detector_service.cascade.t_smoke
                if c.conf >= thr and (best_detection is None or c.conf > best_detection["confidence"]):
                    best_detection = _serialize_candidate(c)

        if best_detection:
            annotated = detector_service.draw_candidates(frame, out)
            image_id = f"{safe_cam}_{uuid.uuid4()}.jpg"
            snapshot_path = os.path.join(SNAPSHOT_DIR, image_id)
            _, buffer = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 80])
            image_base64 = base64.b64encode(buffer).decode("utf-8")
            if not cv2.imwrite(snapshot_path, annotated):
                return JSONResponse(content={"error": "Failed to save snapshot."}, status_code=500)
            return JSONResponse(
                content={
                    "detection": best_detection,
                    "detections": detections_list,
                    "frameWidth": fw,
                    "frameHeight": fh,
                    "imageId": image_id,
                    "imageBase64": image_base64,
                }
            )
        return JSONResponse(
            content={
                "detection": None,
                "detections": detections_list,
                "frameWidth": fw,
                "frameHeight": fh,
                "imageId": None,
            }
        )
    except Exception as e:
        return JSONResponse(content={"error": str(e)}, status_code=500)
