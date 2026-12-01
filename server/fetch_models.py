"""Download the ASR + translation models through the hf-mirror endpoint."""

import os
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
# the default user cache is not writable inside the sandbox: keep everything local
os.environ.setdefault("HF_HOME", str(HERE / ".hf"))
os.environ.setdefault("HUGGINGFACE_HUB_CACHE", str(HERE / ".hf" / "hub"))
os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")

from huggingface_hub import snapshot_download  # noqa: E402

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
MODELS.mkdir(parents=True, exist_ok=True)


def fetch(repo: str, target: str, allow: list[str] | None = None) -> None:
    dest = MODELS / target
    started = time.time()
    print(f"[{target}] downloading {repo} ...", flush=True)
    snapshot_download(
        repo_id=repo,
        local_dir=str(dest),
        allow_patterns=allow,
        endpoint=os.environ["HF_ENDPOINT"],
    )
    total = sum(item.stat().st_size for item in dest.rglob("*") if item.is_file())
    print(f"[{target}] done in {time.time() - started:.0f}s, {total / 1e6:.0f} MB", flush=True)


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"

    if which in ("all", "mt"):
        fetch("JustFrederik/nllb-200-distilled-600M-ct2-int8", "nllb-600m-int8")

    if which in ("all", "asr"):
        fetch("Systran/faster-whisper-medium", "faster-whisper-medium")

    if which in ("all", "asrbest"):
        fetch("dropbox-dash/faster-whisper-large-v3-turbo", "faster-whisper-large-v3-turbo")

    if which in ("all", "mtbig"):
        fetch("JustFrederik/nllb-200-distilled-1.3B-ct2-int8", "nllb-1.3b-int8")

    print("models ready:", [p.name for p in MODELS.iterdir() if p.is_dir()])