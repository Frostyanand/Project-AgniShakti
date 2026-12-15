"""Phase N runtime cascade: detector floor + Pyronear rule + zone masks + verifier + temporal gate."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np


def box_iou(a: Tuple[float, float, float, float], b: Tuple[float, float, float, float]) -> float:
    x1 = max(a[0], b[0])
    y1 = max(a[1], b[1])
    x2 = min(a[2], b[2])
    y2 = min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union > 0.0 else 0.0


def expand_and_crop(frame: np.ndarray, xyxy: Tuple[float, float, float, float], scale: float = 1.5, out_size: int = 224) -> np.ndarray:
    """Expand bbox by `scale`, square-pad to context, and resize to out_size x out_size RGB."""
    h, w = frame.shape[:2]
    x1, y1, x2, y2 = xyxy
    bw, bh = max(x2 - x1, 1.0), max(y2 - y1, 1.0)
    cx, cy = 0.5 * (x1 + x2), 0.5 * (y1 + y2)
    side = max(bw, bh) * scale
    nx1 = max(0, int(round(cx - 0.5 * side)))
    ny1 = max(0, int(round(cy - 0.5 * side)))
    nx2 = min(w, int(round(cx + 0.5 * side)))
    ny2 = min(h, int(round(cy + 0.5 * side)))
    crop = frame[ny1:ny2, nx1:nx2]
    if crop.size == 0:
        crop = frame
    crop_rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
    return cv2.resize(crop_rgb, (out_size, out_size), interpolation=cv2.INTER_LINEAR)


class TemporalGate:
    """Pyronear-style N-of-M temporal vote with hysteresis per class."""

    def __init__(self, n: int = 8, t_alert: float = 0.30, hysteresis: float = 0.80) -> None:
        self.n = max(int(n), 1)
        self.t = float(t_alert)
        self.h = float(hysteresis)
        self.buf: deque[List[Tuple[Tuple[float, float, float, float], float]]] = deque(maxlen=self.n)
        self.active: bool = False

    def update(self, boxes: List[Tuple[Tuple[float, float, float, float], float]]) -> bool:
        """Update with current frame boxes [(xyxy, conf), ...]; return alarm active state."""
        self.buf.append(boxes)
        if len(self.buf) < self.n:
            return False
        anchor = max((b for f in self.buf for b in f), key=lambda b: b[1], default=None)
        if anchor is None:
            self.active = False
            return False
        hits = 0
        conf_sum = 0.0
        for f in self.buf:
            ov = [c for (xy, c) in f if box_iou(xy, anchor[0]) > 0.0]
            if ov:
                hits += 1
                conf_sum += max(ov)
        thr = self.t * (self.h if self.active else 1.0)
        self.active = hits >= (self.n + 1) // 2 and (conf_sum / self.n) >= thr
        return self.active


@dataclass
class DetectionCandidate:
    cls_id: int
    cls_name: str
    conf: float
    xyxy: Tuple[float, float, float, float]
    verifier_bg_prob: Optional[float] = None
    verifier_cls_prob: Optional[float] = None
    vetoed: bool = False


@dataclass
class CameraRuntimeState:
    fire_gate: TemporalGate
    smoke_gate: TemporalGate
    zone_polygons: List[np.ndarray] = field(default_factory=list)


class FireSmokeCascade:
    """End-to-end runtime inference cascade: YOLO26 detector + rules + verifier + temporal gate."""

    def __init__(
        self,
        detector,
        t_fire: float,
        t_smoke: float,
        imgsz: int = 640,
        verifier_fn=None,
        verifier_batch_fn=None,
        veto_bg_threshold: float = 0.90,
        min_cls_prob: float = 0.0,
        use_half: bool = False,
        temporal_n: int = 8,
        t_alert_fire: Optional[float] = None,
        t_alert_smoke: Optional[float] = None,
        hysteresis: float = 0.80,
    ) -> None:
        self.detector = detector
        self.t_fire = float(t_fire)
        self.t_smoke = float(t_smoke)
        self.conf_frame = min(self.t_fire, self.t_smoke)
        self.imgsz = int(imgsz)
        self.verifier_fn = verifier_fn
        self.verifier_batch_fn = verifier_batch_fn
        self.veto_bg_threshold = float(veto_bg_threshold)
        self.min_cls_prob = float(min_cls_prob)
        self.use_half = bool(use_half)
        self.temporal_n = int(temporal_n)
        self.t_alert_fire = float(t_alert_fire) if t_alert_fire is not None else max(self.t_fire * 0.65, 0.05)
        self.t_alert_smoke = float(t_alert_smoke) if t_alert_smoke is not None else max(self.t_smoke * 0.65, 0.05)
        self.hysteresis = float(hysteresis)
        self.cameras: Dict[str, CameraRuntimeState] = {}

    def _get_camera(self, camera_id: str) -> CameraRuntimeState:
        if camera_id not in self.cameras:
            self.cameras[camera_id] = CameraRuntimeState(
                fire_gate=TemporalGate(self.temporal_n, self.t_alert_fire, self.hysteresis),
                smoke_gate=TemporalGate(self.temporal_n, self.t_alert_smoke, self.hysteresis),
            )
        return self.cameras[camera_id]

    def set_zone_masks(self, camera_id: str, polygons_xy: List[List[Tuple[int, int]]]) -> None:
        cam = self._get_camera(camera_id)
        cam.zone_polygons = [np.asarray(poly, dtype=np.int32) for poly in polygons_xy if len(poly) >= 3]

    @staticmethod
    def _in_sanctioned_zone(xyxy: Tuple[float, float, float, float], polygons: List[np.ndarray]) -> bool:
        if not polygons:
            return False
        cx = 0.5 * (xyxy[0] + xyxy[2])
        cy = 0.5 * (xyxy[1] + xyxy[3])
        for poly in polygons:
            if cv2.pointPolygonTest(poly, (cx, cy), False) >= 0:
                return True
        return False

    def process_frame(self, frame_bgr: np.ndarray, camera_id: str = "default", use_temporal: bool = True) -> Dict:
        h, w = frame_bgr.shape[:2]
        cam = self._get_camera(camera_id)
        try:
            results = self.detector(frame_bgr, imgsz=self.imgsz, conf=self.conf_frame, half=self.use_half, verbose=False)
        except TypeError:
            results = self.detector(frame_bgr, imgsz=self.imgsz, conf=self.conf_frame, verbose=False)

        pending: List[DetectionCandidate] = []
        kept: List[DetectionCandidate] = []
        fire_boxes: List[Tuple[Tuple[float, float, float, float], float]] = []
        smoke_boxes: List[Tuple[Tuple[float, float, float, float], float]] = []

        for r in results:
            if r.boxes is None:
                continue
            for b in r.boxes:
                cls_id = int(b.cls[0].item())
                conf = float(b.conf[0].item())
                thr = self.t_fire if cls_id == 0 else self.t_smoke
                if conf < thr:
                    continue
                x1, y1, x2, y2 = [float(v) for v in b.xyxy[0].tolist()]
                cls_name = "fire" if cls_id == 0 else "smoke"

                # Pyronear oversized box rule
                box_w_frac = (x2 - x1) / max(w, 1)
                if box_w_frac > 0.40 and not (cls_id == 1 and conf >= 0.60):
                    continue

                # Sanctioned flame zone masks apply to fire only (Plan Section N1.3)
                if cls_id == 0 and self._in_sanctioned_zone((x1, y1, x2, y2), cam.zone_polygons):
                    continue

                pending.append(DetectionCandidate(cls_id=cls_id, cls_name=cls_name, conf=conf, xyxy=(x1, y1, x2, y2)))

        if pending and self.verifier_batch_fn is not None:
            crops = [expand_and_crop(frame_bgr, c.xyxy, scale=1.5, out_size=224) for c in pending]
            probs_arr = self.verifier_batch_fn(crops)
            for cand, probs in zip(pending, probs_arr):
                cand.verifier_bg_prob = float(probs[2])
                cand.verifier_cls_prob = float(probs[cand.cls_id])
                if cand.verifier_bg_prob >= self.veto_bg_threshold or cand.verifier_cls_prob < self.min_cls_prob:
                    cand.vetoed = True
                    continue
                kept.append(cand)
        else:
            for cand in pending:
                if self.verifier_fn is not None:
                    crop = expand_and_crop(frame_bgr, cand.xyxy, scale=1.5, out_size=224)
                    bg_prob = float(self.verifier_fn(crop))
                    cand.verifier_bg_prob = bg_prob
                    if bg_prob >= self.veto_bg_threshold:
                        cand.vetoed = True
                        continue
                kept.append(cand)

        for cand in kept:
            if cand.cls_id == 0:
                fire_boxes.append((cand.xyxy, cand.conf))
            elif cand.cls_id == 1:
                smoke_boxes.append((cand.xyxy, cand.conf))

        if use_temporal:
            fire_alarm = cam.fire_gate.update(fire_boxes)
            smoke_alarm = cam.smoke_gate.update(smoke_boxes)
        else:
            fire_alarm = len(fire_boxes) > 0
            smoke_alarm = len(smoke_boxes) > 0

        alarmed = [c for c in kept if (c.cls_id == 0 and fire_alarm) or (c.cls_id == 1 and smoke_alarm)]
        best_candidate = max(alarmed or kept, key=lambda c: c.conf, default=None)
        return {
            "fire_alarm": fire_alarm,
            "smoke_alarm": smoke_alarm,
            "alarm": fire_alarm or smoke_alarm,
            "candidates": kept,
            "best": best_candidate,
        }
