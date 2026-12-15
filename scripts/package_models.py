"""
Package active AgniShakti detection & verification model weights into a single zip archive
suitable for public Google Drive hosting.

Usage:
    python scripts/package_models.py
"""
from pathlib import Path
import zipfile

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "fire-smoke_Training" / "deliverables" / "active"
OUT_ZIP = REPO_ROOT / "dist" / "agnishakti_models.zip"

INCLUDE_PATTERNS = [
    "detector_fp32.pt",
    "thresholds.json",
    "verifier/verifier_best.pt",
    "verifier/verifier_thresholds.json",
]


def main() -> None:
    if not SRC_DIR.exists():
        raise SystemExit(f"Source model directory not found: {SRC_DIR}")

    OUT_ZIP.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT_ZIP, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in INCLUDE_PATTERNS:
            src = SRC_DIR / rel
            if not src.exists():
                raise SystemExit(f"Missing required artifact: {src}")
            zf.write(src, arcname=rel)
            print(f"[PACK] Added {rel} ({src.stat().st_size / 1e6:.2f} MB)")

    print(f"[DONE] Archive written to: {OUT_ZIP} ({OUT_ZIP.stat().st_size / 1e6:.2f} MB)")
    print("Upload this zip to Google Drive (Anyone with link -> Viewer), then set AGNI_MODELS_GDRIVE_URL in .env.example.")


if __name__ == "__main__":
    main()
