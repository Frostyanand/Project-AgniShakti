"""
Ensure AgniShakti detection weights exist at src/ai_backend/models/active.
Supports:
  1. Skipping download if already present.
  2. Copying from local fire-smoke_Training/deliverables/active if available.
  3. Downloading & extracting from AGNI_MODELS_GDRIVE_URL (env or CLI arg) via gdown.
"""
import argparse
import os
from pathlib import Path
import shutil
import tempfile
import zipfile

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[1]
TARGET_DIR = REPO_ROOT / "src" / "ai_backend" / "models" / "active"
LOCAL_TRAIN_DIR = REPO_ROOT / "fire-smoke_Training" / "deliverables" / "active"


DEFAULT_GDRIVE_URL = "https://drive.google.com/file/d/1t8Q2bFq-4tDUew1JUjG7c0x5_4N2s-hb/view?usp=sharing"


def has_models(directory: Path) -> bool:
    return (
        (directory / "detector_fp32.pt").exists()
        and (directory / "verifier" / "verifier_best.pt").exists()
    )


def main() -> None:
    load_dotenv(REPO_ROOT / ".env.local")
    load_dotenv(REPO_ROOT / ".env")

    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=os.getenv("AGNI_MODELS_GDRIVE_URL") or DEFAULT_GDRIVE_URL)
    args = parser.parse_args()

    if has_models(TARGET_DIR):
        print(f"[OK] Model weights already present at {TARGET_DIR}")
        return

    if has_models(LOCAL_TRAIN_DIR):
        print(f"[COPY] Copying local trained weights from {LOCAL_TRAIN_DIR} -> {TARGET_DIR}")
        shutil.copytree(LOCAL_TRAIN_DIR, TARGET_DIR, dirs_exist_ok=True)
        print("[OK] Local model weights ready.")
        return

    gdrive_url = (args.url or "").strip()
    if not gdrive_url or "YOUR_GDRIVE" in gdrive_url:
        raise SystemExit(
            "[ERROR] Model weights not found and AGNI_MODELS_GDRIVE_URL is not configured.\n"
            "Set AGNI_MODELS_GDRIVE_URL in .env.local to the Google Drive link of agnishakti_models.zip."
        )

    try:
        import gdown
    except ImportError as exc:
        raise SystemExit("gdown package missing. Install requirements.txt first.") from exc

    TARGET_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        zip_path = Path(tmp) / "agnishakti_models.zip"
        print(f"[DOWNLOAD] Fetching model weights from Google Drive...")
        downloaded = gdown.download(gdrive_url, str(zip_path), quiet=False, fuzzy=True)
        if not downloaded or not zip_path.exists():
            raise SystemExit("[ERROR] Google Drive download failed.")

        print(f"[EXTRACT] Unpacking weights to {TARGET_DIR}...")
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(TARGET_DIR)

    if not has_models(TARGET_DIR):
        raise SystemExit(f"[ERROR] Extraction completed, but expected weights missing in {TARGET_DIR}")

    print("[OK] AgniShakti model weights installed successfully.")


if __name__ == "__main__":
    main()
