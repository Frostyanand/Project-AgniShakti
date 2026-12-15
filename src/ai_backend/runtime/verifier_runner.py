"""Inference helpers for the Phase L EfficientNetV2-B0 3-class crop verifier."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable, List, Sequence, Tuple

import numpy as np
import timm
import torch

MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 1, 3)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 1, 3)


def _load_model_and_thr(verifier_dir: Path, device: str) -> Tuple[torch.nn.Module, float]:
    verifier_dir = Path(verifier_dir)
    thr_path = verifier_dir / "verifier_thresholds.json"
    veto_thr = 0.68
    if thr_path.exists():
        veto_thr = float(json.loads(thr_path.read_text(encoding="utf-8")).get("veto_bg_threshold", 0.68))

    model = timm.create_model("tf_efficientnetv2_b0", pretrained=False, num_classes=3)
    ckpt = torch.load(verifier_dir / "verifier_best.pt", map_location=device, weights_only=True)
    model.load_state_dict(ckpt["model"])
    model.to(device).eval()
    return model, veto_thr


def load_verifier(verifier_dir: Path, device: str = "cpu") -> Tuple[Callable[[np.ndarray], float], float]:
    """Load verifier_best.pt and verifier_thresholds.json; return (bg_prob_fn, veto_bg_threshold)."""
    model, veto_thr = _load_model_and_thr(verifier_dir, device)

    @torch.no_grad()
    def bg_prob_fn(crop_rgb_224: np.ndarray) -> float:
        x = (crop_rgb_224.astype(np.float32) / 255.0 - MEAN) / STD
        ten = torch.from_numpy(x.transpose(2, 0, 1)).unsqueeze(0).to(device)
        probs = torch.softmax(model(ten), dim=1)[0]
        return float(probs[2].item())  # index 2 = background

    return bg_prob_fn, veto_thr


def load_verifier_batch(
    verifier_dir: Path,
    device: str = "cpu",
) -> Tuple[Callable[[Sequence[np.ndarray]], np.ndarray], float]:
    """Load verifier_best.pt and return (batch_probs_fn, veto_bg_threshold) returning (N, 3) probs."""
    model, veto_thr = _load_model_and_thr(verifier_dir, device)
    mean_t = torch.tensor([0.485, 0.456, 0.406], device=device, dtype=torch.float32).view(1, 3, 1, 1)
    std_t = torch.tensor([0.229, 0.224, 0.225], device=device, dtype=torch.float32).view(1, 3, 1, 1)

    @torch.no_grad()
    def batch_probs_fn(crops_rgb_224: Sequence[np.ndarray]) -> np.ndarray:
        if not crops_rgb_224:
            return np.zeros((0, 3), dtype=np.float32)
        arr = np.stack(list(crops_rgb_224), axis=0)
        ten = torch.from_numpy(arr).to(device).permute(0, 3, 1, 2).float().div_(255.0)
        ten = (ten - mean_t) / std_t
        probs = torch.softmax(model(ten), dim=1)
        return probs.detach().cpu().numpy()

    return batch_probs_fn, veto_thr
