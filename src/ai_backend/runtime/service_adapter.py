"""Adapter bridging FireSmokeCascade (YOLO26 + EfficientNetV2-B0 verifier + TemporalGate) into AgniShakti."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import torch
from ultralytics import YOLO

from .pipeline import DetectionCandidate, FireSmokeCascade
from .verifier_runner import load_verifier_batch


class AgniShaktiDetectorService:
    """Thread-safe / per-camera wrapper around FireSmokeCascade for FastAPI endpoints."""

    def __init__(
        self,
        deliverables_dir: Path,
        temporal_n: int = 4,
        zones_path: Optional[Path] = None,
    ) -> None:
        self.deliverables_dir = Path(deliverables_dir)
        self.device = "cuda" if torch.cuda.is_available() else "cpu"

        thr_file = self.deliverables_dir / "thresholds.json"
        veto_override = None
        min_cls_prob = 0.0
        if thr_file.exists():
            cfg = json.loads(thr_file.read_text(encoding="utf-8"))
            op_key = cfg.get("operating_alpha", "alpha_0.05")
            op_thr = cfg.get("thresholds", {}).get(op_key) or cfg.get("thresholds", {}).get("alpha_0.05") or cfg.get("thresholds", {}).get("alpha_0.01", {})
            t_fire = float(op_thr.get("t_fire", 0.25))
            t_smoke = float(op_thr.get("t_smoke", 0.25))
            imgsz = int(cfg.get("imgsz", 640))
            t_alert_fire = float(cfg.get("t_alert_fire", max(t_fire * 0.65, 0.05)))
            t_alert_smoke = float(cfg.get("t_alert_smoke", max(t_smoke * 0.65, 0.05)))
            hysteresis = float(cfg.get("hysteresis", 0.80))
            if "veto_bg_threshold" in cfg:
                veto_override = float(cfg["veto_bg_threshold"])
            if "min_cls_prob" in cfg:
                min_cls_prob = float(cfg["min_cls_prob"])
        else:
            t_fire, t_smoke, imgsz = 0.30, 0.30, 640
            t_alert_fire, t_alert_smoke, hysteresis = 0.20, 0.20, 0.80

        pt_path = self.deliverables_dir / "detector_fp32.pt"
        if not pt_path.exists():
            pt_path = self.deliverables_dir / "best.pt"
        self.detector = YOLO(str(pt_path))
        if self.device == "cuda":
            self.detector.to(self.device)

        verifier_dir = self.deliverables_dir / "verifier"
        verifier_batch_fn, veto_thr = (None, 0.90)
        if (verifier_dir / "verifier_best.pt").exists():
            verifier_batch_fn, veto_thr = load_verifier_batch(verifier_dir, device=self.device)
        if veto_override is not None:
            veto_thr = veto_override

        self.cascade = FireSmokeCascade(
            detector=self.detector,
            t_fire=t_fire,
            t_smoke=t_smoke,
            imgsz=imgsz,
            verifier_batch_fn=verifier_batch_fn,
            veto_bg_threshold=veto_thr,
            min_cls_prob=min_cls_prob,
            use_half=(self.device == "cuda"),
            temporal_n=temporal_n,
            t_alert_fire=t_alert_fire,
            t_alert_smoke=t_alert_smoke,
            hysteresis=hysteresis,
        )

        self.zones_path = zones_path or (self.deliverables_dir / "zones.json")
        if self.zones_path.exists():
            try:
                zones_data = json.loads(self.zones_path.read_text(encoding="utf-8"))
                for cam_id, polys in zones_data.items():
                    self.cascade.set_zone_masks(cam_id, polys)
            except Exception as ex:
                print(f"[WARN] Failed loading zones.json: {ex}")

    def set_camera_zones(self, camera_id: str, polygons: List[List[Tuple[int, int]]]) -> None:
        self.cascade.set_zone_masks(camera_id, polygons)
        existing: Dict[str, List] = {}
        if self.zones_path.exists():
            try:
                existing = json.loads(self.zones_path.read_text(encoding="utf-8"))
            except Exception:
                existing = {}
        existing[camera_id] = polygons
        self.zones_path.parent.mkdir(parents=True, exist_ok=True)
        self.zones_path.write_text(json.dumps(existing, indent=2), encoding="utf-8")

    def analyze(self, frame_bgr: np.ndarray, camera_id: str = "default", use_temporal: bool = True) -> Dict:
        return self.cascade.process_frame(frame_bgr, camera_id=camera_id, use_temporal=use_temporal)

    @staticmethod
    def draw_candidates(frame_bgr: np.ndarray, out: Dict) -> np.ndarray:
        vis = frame_bgr.copy()
        for c in out.get("candidates", []):
            x1, y1, x2, y2 = [int(round(v)) for v in c.xyxy]
            color = (0, 0, 255) if c.cls_id == 0 else (0, 165, 255)
            cv2.rectangle(vis, (x1, y1), (x2, y2), color, 2)
            lbl = f"{c.cls_name} {c.conf:.2f}"
            if c.verifier_bg_prob is not None:
                lbl += f" bg:{c.verifier_bg_prob:.2f}"
            cv2.putText(vis, lbl, (x1, max(16, y1 - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 2)
        if out.get("alarm"):
            cv2.putText(vis, "ALARM ACTIVE", (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)
        return vis
