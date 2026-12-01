"""Local render backend for the NexAD prototype (multi-aspect extension).

Dependency-free HTTP server (Python standard library only) + FFmpeg.

    POST   /api/jobs/upload      raw video body, filename in X-Filename header
    POST   /api/jobs/import      {"url": "http…", "filename": "a.mp4"}  fetch a video the host already serves
    POST   /api/jobs/{id}/translate {"languages": [...], "script": "参考原文"}
    POST   /api/jobs/{id}/timeline  {"cues": [{"index","start","end"}], "languages": [...]}
    POST   /api/jobs/{id}/style     {"style": {...}, "language": "en"}  (omit language = every version)
    POST   /api/jobs/{id}/align-source  line the cues up with the footage's own captions
    POST   /api/jobs/{id}/render {"ratios": [...], "quality": "preview"|"master"}
    GET    /api/jobs/{id}        status + outputs
    POST   /api/jobs/{id}/cancel
    DELETE /api/jobs/{id}
    GET    /api/health           ffmpeg availability
    GET    /media/...            rendered files (with Range support)
    GET    /...                  the static frontend

Run:  python server/app.py [--port 8123] [--host 127.0.0.1]
"""

from __future__ import annotations

import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

import translate as i18n

ROOT = Path(__file__).resolve().parent.parent          # .../2
JOBS = ROOT / "server" / "data"
JOBS.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD = 4 * 1024 * 1024 * 1024                     # 4 GB
QUALITY = {
    "preview": {"long": 1920},
    "master": {"long": 3840},
}
RATIOS = {
    "16:9": (16, 9),
    "9:16": (9, 16),
    "4:3": (4, 3),
    "3:4": (3, 4),
    "1:1": (1, 1),
}


# --------------------------------------------------------------------------- #
# FFmpeg discovery
# --------------------------------------------------------------------------- #
def _imageio_ffmpeg() -> str | None:
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def _from_tools() -> str | None:
    for hit in (ROOT / "tools").glob("**/bin/ffmpeg.exe"):
        return str(hit)
    return None


def _resolve_ffmpeg() -> str:
    return (
        os.environ.get("FFMPEG_BIN")
        or _from_tools()
        or _imageio_ffmpeg()
        or shutil.which("ffmpeg")
        or "ffmpeg"
    )


FFMPEG = _resolve_ffmpeg()
FFPROBE = os.environ.get("FFPROBE_BIN") or shutil.which("ffprobe")
if not FFPROBE:
    sibling = Path(FFMPEG).with_name("ffprobe.exe")
    FFPROBE = str(sibling) if sibling.exists() else None


def _run(cmd: list[str], timeout: int | None = None) -> subprocess.CompletedProcess:
    # no console window: the server itself runs under pythonw, so a console child
    # would flash its own black window on every ffmpeg call
    flags = {"creationflags": 0x08000000} if os.name == "nt" else {}
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                          encoding="utf-8", errors="replace", **flags)


def ffmpeg_info() -> dict:
    if not Path(FFMPEG).exists() and shutil.which(FFMPEG) is None:
        return {"ok": False, "path": FFMPEG, "version": None, "nvenc": False}
    version = _run([FFMPEG, "-version"]).stdout.splitlines()[:1]
    encoders = _run([FFMPEG, "-hide_banner", "-encoders"]).stdout
    return {
        "ok": True,
        "path": FFMPEG,
        "version": version[0] if version else None,
        "nvenc": "h264_nvenc" in encoders,
        "encoder": "h264_nvenc" if os.environ.get("NEXAD_NVENC") == "1" else "libx264",
        "compute": "cpu",
    }


_ENCODER: list[str] | None = None


def pick_encoder() -> list[str]:
    """Software x264 by default: this project targets CPU-only rendering.

    Hardware encoding stays available behind NEXAD_NVENC=1 for machines that
    actually have a working CUDA/NVENC stack (this sandbox does not).
    """
    global _ENCODER
    if _ENCODER is not None:
        return _ENCODER

    if os.environ.get("NEXAD_NVENC") == "1" and ffmpeg_info()["nvenc"]:
        probe_cmd = [
            FFMPEG, "-y", "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", "testsrc2=size=256x256:rate=30:duration=0.2",
            "-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr",
            "-cq", "21", "-b:v", "0", "-f", "null", "-",
        ]
        try:
            if _run(probe_cmd, timeout=30).returncode == 0:
                _ENCODER = ["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr",
                            "-cq", "21", "-b:v", "0"]
                print("encoder: h264_nvenc (hardware)")
                return _ENCODER
        except Exception:
            pass

    _ENCODER = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "0"]
    print("encoder: libx264 (software)")
    return _ENCODER


DURATION_RE = re.compile(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)")
VIDEO_RE = re.compile(r"Video:\s*([A-Za-z0-9_]+).*?(\d{2,5})x(\d{2,5})")
FPS_RE = re.compile(r"([\d.]+) fps")


def probe(path: Path) -> dict:
    """Read stream basics; uses ffprobe when present, else parses `ffmpeg -i`."""
    if FFPROBE:
        out = _run([
            FFPROBE, "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=width,height,r_frame_rate,codec_name:format=duration,size",
            "-of", "json", str(path),
        ])
        try:
            data = json.loads(out.stdout or "{}")
        except json.JSONDecodeError:
            data = {}
        stream = (data.get("streams") or [{}])[0]
        fmt = data.get("format") or {}
        if stream.get("width"):
            fps = stream.get("r_frame_rate") or "0/1"
            try:
                num, den = fps.split("/")
                fps_value = round(float(num) / float(den), 2) if float(den) else 0.0
            except Exception:
                fps_value = 0.0
            return {
                "width": stream.get("width"),
                "height": stream.get("height"),
                "fps": fps_value,
                "codec": stream.get("codec_name"),
                "duration": round(float(fmt.get("duration") or 0), 2),
                "bytes": int(fmt.get("size") or path.stat().st_size),
            }

    text = _run([FFMPEG, "-hide_banner", "-i", str(path)]).stderr or ""
    video = VIDEO_RE.search(text)
    if not video:
        raise RuntimeError("没有找到视频轨道")
    duration = 0.0
    match = DURATION_RE.search(text)
    if match:
        duration = int(match.group(1)) * 3600 + int(match.group(2)) * 60 + float(match.group(3))
    fps_match = FPS_RE.search(text)
    return {
        "width": int(video.group(2)),
        "height": int(video.group(3)),
        "fps": round(float(fps_match.group(1)), 2) if fps_match else 0.0,
        "codec": video.group(1),
        "duration": round(duration, 2),
        "bytes": path.stat().st_size,
    }


class Job:
    def __init__(self, job_id: str, filename: str):
        self.id = job_id
        self.filename = filename
        self.dir = JOBS / job_id
        self.dir.mkdir(parents=True, exist_ok=True)
        self.input = self.dir / "source.mp4"
        self.thumb = self.dir / "source.jpg"
        self.status = "uploaded"
        self.stage = ""
        self.progress = 0
        self.error: str | None = None
        self.probe: dict = {}
        self.outputs: dict[str, dict] = {}
        self.requested: list[str] = []
        self.quality = "preview"
        self.track = True
        self.track_points: list[tuple[float, float, float]] = []
        self.track_coverage = 0.0
        self.track_detector = "none"
        self.previews: dict[str, dict] = {}
        self.translations: dict[str, dict] = {}
        self.i18n_status = "idle"          # idle | running | done | failed
        self.i18n_stage = ""
        self.i18n_progress = 0
        self.i18n_error: str | None = None
        self.i18n_cancel = threading.Event()
        self.script_hint = ""
        self.glossary = ""            # 术语表: one source=target per line
        self.glossary_missing: list[str] = []
        self.subtitle_style = dict(i18n.DEFAULT_STYLE)
        self.subtitle_style_by_lang: dict[str, dict] = {}
        self.burned_subtitles: bool | None = None   # None = not measured yet
        self.subtitle_detect: dict = {}
        self.aligned_to_source: dict = {}
        self.cancel = threading.Event()

    STATE_FILE = "job.json"

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "filename": self.filename,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "error": self.error,
            "probe": self.probe,
            "requested": self.requested,
            "quality": self.quality,
            "track": self.track,
            "track_coverage": self.track_coverage,
            "track_detector": self.track_detector,
            "previews": self.previews,
            "translations": self.translations,
            "i18n_status": self.i18n_status,
            "i18n_stage": self.i18n_stage,
            "i18n_progress": self.i18n_progress,
            "i18n_error": self.i18n_error,
            "script_hint": self.script_hint,
            "glossary": self.glossary,
            "glossary_missing": self.glossary_missing,
            "subtitle_style": self.subtitle_style,
            "subtitle_style_by_lang": self.subtitle_style_by_lang,
            "burned_subtitles": self.burned_subtitles,
            "subtitle_detect": self.subtitle_detect,
            "aligned_to_source": self.aligned_to_source,
            "outputs": self.outputs,
            "track_points": self.track_points,
        }

    def save(self) -> None:
        try:
            payload = json.dumps(self.to_dict(), ensure_ascii=False, indent=1)
            tmp = self.dir / (self.STATE_FILE + ".tmp")
            tmp.write_text(payload, encoding="utf-8")
            tmp.replace(self.dir / self.STATE_FILE)
        except Exception:                            # noqa: BLE001 - never break a render
            pass

    @classmethod
    def load(cls, job_id: str) -> "Job | None":
        job_dir = JOBS / job_id
        state = job_dir / cls.STATE_FILE
        if not state.exists():
            return None
        try:
            data = json.loads(state.read_text(encoding="utf-8"))
        except Exception:                            # noqa: BLE001
            return None
        job = cls(job_id, data.get("filename") or "upload.mp4")
        job.status = data.get("status") or "uploaded"
        job.stage = data.get("stage") or ""
        job.progress = int(data.get("progress") or 0)
        job.error = data.get("error")
        job.probe = data.get("probe") or {}
        job.requested = data.get("requested") or []
        job.quality = data.get("quality") or "preview"
        job.track = bool(data.get("track", True))
        job.track_coverage = float(data.get("track_coverage") or 0.0)
        job.track_detector = data.get("track_detector") or "none"
        job.previews = data.get("previews") or {}
        job.translations = data.get("translations") or {}
        job.i18n_status = data.get("i18n_status") or "idle"
        job.i18n_stage = data.get("i18n_stage") or ""
        job.i18n_progress = int(data.get("i18n_progress") or 0)
        job.i18n_error = data.get("i18n_error")
        job.script_hint = data.get("script_hint") or ""
        job.glossary = data.get("glossary") or ""
        job.glossary_missing = data.get("glossary_missing") or []
        job.subtitle_style = i18n.normalize_style(data.get("subtitle_style"))
        job.burned_subtitles = data.get("burned_subtitles")
        job.subtitle_detect = data.get("subtitle_detect") or {}
        job.aligned_to_source = data.get("aligned_to_source") or {}
        raw_by_lang = data.get("subtitle_style_by_lang") or {}
        job.subtitle_style_by_lang = {
            lang: i18n.normalize_style(value)
            for lang, value in raw_by_lang.items() if lang in i18n.LANGS
        }
        job.outputs = data.get("outputs") or {}
        job.track_points = [tuple(point) for point in (data.get("track_points") or [])]
        if job.status in ("rendering", "queued"):
            job.status = "failed"
            job.error = "服务重启，渲染已中断"
            job.stage = "已中断"
            job.save()
        if job.i18n_status == "running":
            # a crash leaves the job looking busy forever; any later request would be
            # refused with 409, so clear it here and let the user retry
            job.i18n_status = "failed"
            job.i18n_error = "服务重启，上一次翻译/重烧已中断，可重新生成"
            job.i18n_stage = "已中断"
            job.i18n_progress = 0
            job.save()
        return job

    def public(self) -> dict:
        return {
            "id": self.id,
            "filename": self.filename,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "error": self.error,
            "probe": self.probe,
            "requested": self.requested,
            "quality": self.quality,
            "track": self.track,
            "track_coverage": self.track_coverage,
            "track_detector": self.track_detector,
            "thumb": f"/media/{self.id}/source.jpg" if self.thumb.exists() else None,
            "source": f"/media/{self.id}/source.mp4",
            "previews": [{"ratio": ratio, **info} for ratio, info in self.previews.items()],
            "translations": [{"lang": lang, **info} for lang, info in self.translations.items()],
            "i18n_status": self.i18n_status,
            "i18n_stage": self.i18n_stage,
            "i18n_progress": self.i18n_progress,
            "i18n_error": self.i18n_error,
            "script_hint": self.script_hint,
            "glossary": self.glossary,
            "glossary_missing": self.glossary_missing,
            "subtitle_style": self.subtitle_style,
            "subtitle_style_by_lang": self.subtitle_style_by_lang,
            "burned_subtitles": self.burned_subtitles,
            "subtitle_detect": self.subtitle_detect,
            "aligned_to_source": self.aligned_to_source,
            "outputs": [{"ratio": ratio, **info} for ratio, info in self.outputs.items()],
        }


def _i18n_base_video(job: Job) -> Path:
    """Prefer the rendered 16:9 master; fall back to the raw upload."""
    main = job.outputs.get("16:9")
    if main and main.get("url"):
        candidate = job.dir / "16x9" / "out.mp4"
        if candidate.exists():
            return candidate
    return job.input


def _render_language(job: Job, lang: str, segments: list[dict], texts: list[str], base: Path) -> dict:
    """Burn one language's subtitles and describe the result.

    Shared by the translate job and the timeline editor, so an edited timeline
    produces exactly the same out.mp4 / sub.srt / poster as a fresh translation.
    """
    _code, font, label = i18n.LANGS[lang]
    folder = job.dir / "i18n" / lang
    folder.mkdir(parents=True, exist_ok=True)
    video_out = folder / "out.mp4"
    poster = folder / "poster.jpg"
    srt = folder / "sub.srt"

    look = job.subtitle_style_by_lang.get(lang) or job.subtitle_style
    mode = look.get("bilingual", "auto")
    bilingual = mode == "on" or (mode == "auto" and job.burned_subtitles is False)
    i18n.build_ass(segments, texts, folder / "sub.ass", font, style=look,
                   sources=[segment.get("text") or "" for segment in segments],
                   bilingual=bilingual)
    i18n.burn(base, folder / "sub.ass", video_out, FFMPEG, pick_encoder())
    i18n.write_srt(segments, texts, srt)

    # Take the poster from the middle of the longest cue: a fixed early timestamp
    # can land in a gap between subtitles, and then the card looks untranslated.
    duration = float((job.probe or {}).get("duration") or 0)
    pick = None
    for segment in segments:
        span = float(segment["end"]) - float(segment["start"])
        middle = (float(segment["start"]) + float(segment["end"])) / 2
        if span > 0 and middle > 0 and (pick is None or span > pick[1]):
            pick = (middle, span)
    if pick:
        stamp = round(pick[0], 2)
        if duration:
            stamp = min(stamp, max(0.1, duration - 0.05))
    else:
        stamp = max(0.1, min(duration * 0.25, 4.0))
    _run([FFMPEG, "-y", "-ss", f"{stamp:.2f}", "-i", str(video_out),
          "-frames:v", "1", "-q:v", "3", "-vf", "scale=960:-2", str(poster)])

    size = probe(video_out)
    width, height = int(size.get("width") or 0), int(size.get("height") or 0)
    return {
        "status": "done",
        "label": label,
        "url": f"/media/{job.id}/i18n/{lang}/out.mp4",
        "poster": f"/media/{job.id}/i18n/{lang}/poster.jpg",
        "srt": f"/media/{job.id}/i18n/{lang}/sub.srt",
        "preview": texts[0] if texts else "",
        "segments": len(segments),
        "lines": [
            {
                "start": segment["start"],
                "end": segment["end"],
                "src": segment["text"],
                "tgt": (texts[index] if index < len(texts) else ""),
            }
            for index, segment in enumerate(segments[:400])
        ],
        "width": width,
        "height": height,
        "res_label": "4K" if max(width, height) >= 3200 else ("1080p" if max(width, height) >= 1000 else f"{max(width, height)}p"),
    }


def _translate_job(job: Job, languages: list[str]) -> None:
    with SEMAPHORE:
        job.i18n_status = "running"
        job.i18n_error = None
        job.i18n_progress = 0
        try:
            base = job.input
            job.i18n_stage = "识别语音"
            job.save()
            transcript = i18n.transcribe(job.dir, base, FFMPEG, hotwords=job.script_hint or None)
            segments = transcript.get("segments") or []
            if not segments:
                raise RuntimeError("没有识别到语音内容，无法翻译")

            texts = [segment["text"] for segment in segments]

            if job.burned_subtitles is None:
                job.i18n_stage = "检测原片是否自带字幕"
                job.save()
                found = i18n.detect_burned_subtitles(
                    job.input, float((job.probe or {}).get("duration") or 0), FFMPEG)
                job.burned_subtitles = found.get("burned")
                job.subtitle_detect = found
                job.save()

            for index, lang in enumerate(languages, start=1):
                if job.i18n_cancel.is_set():
                    job.i18n_status = "idle"
                    job.i18n_stage = "已取消"
                    job.save()
                    return

                meta = i18n.LANGS.get(lang)
                if not meta:
                    continue
                nllb_code, _font, label = meta
                job.i18n_stage = f"翻译 {label}（{index}/{len(languages)}）"
                job.save()

                try:
                    pairs = i18n.parse_glossary(job.glossary)
                    translated = i18n.translate(texts, nllb_code, glossary=pairs)
                    if pairs:
                        job.glossary_missing = i18n.glossary_missing(texts, translated, pairs)
                    job.translations[lang] = _render_language(job, lang, segments, translated, base)
                except Exception as exc:                # noqa: BLE001 - one language failing is fine
                    job.translations[lang] = {
                        "status": "failed",
                        "label": label,
                        "error": str(exc)[:200],
                    }

                job.i18n_progress = round(index / len(languages) * 100)
                job.save()

            done = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            job.i18n_status = "done" if done else "failed"
            if not done:
                job.i18n_error = "所有语言都翻译失败"
            job.i18n_stage = "完成"
            job.i18n_progress = 100
        except Exception as exc:                        # noqa: BLE001
            job.i18n_status = "failed"
            job.i18n_error = str(exc)[:400]
            job.i18n_stage = "失败"
        finally:
            job.save()


def _apply_timeline(job: Job, cues: list[dict], languages: list[str] | None,
                    edit_lang: str | None = None) -> None:
    """Save edited cue times (and text) and re-render every finished language.

    `cues` carries the original cue index with each new start/end, so the already
    translated text follows the cue it belongs to even when some were dropped.
    An optional `src` replaces the source line for every language; an optional
    `tgt` replaces the wording of `edit_lang` alone, because a translation is
    per-language while the timeline is shared.
    """
    with SEMAPHORE:
        job.i18n_status = "running"
        job.i18n_error = None
        job.i18n_progress = 0
        job.i18n_stage = "应用时间轴"
        job.save()
        try:
            payload = json.loads((job.dir / "transcript.json").read_text(encoding="utf-8"))
            segments = payload.get("segments") or []
            if not segments:
                raise RuntimeError("还没有字幕轨，请先生成一次译本")

            duration = float((job.probe or {}).get("duration") or 0)
            entries = []
            for cue in cues:
                index = int(cue.get("index"))
                if not 0 <= index < len(segments):
                    raise RuntimeError(f"字幕序号越界：{index}")
                start = round(float(cue.get("start")), 2)
                end = round(float(cue.get("end")), 2)
                if start < 0 or end <= start:
                    raise RuntimeError(f"第 {index + 1} 条的起止时间不合法（{start} → {end}）")
                if duration and end > duration + 0.05:
                    raise RuntimeError(f"第 {index + 1} 条超出片长 {duration:.2f}s")
                source_text = cue.get("src")
                source_text = source_text.strip() if isinstance(source_text, str) else ""
                entries.append({
                    "index": index,
                    "start": start,
                    "end": end,
                    "text": source_text or segments[index]["text"],
                    "tgt": cue.get("tgt") if isinstance(cue.get("tgt"), str) else None,
                })
            if not entries:
                raise RuntimeError("没有要应用的字幕时间")
            entries.sort(key=lambda item: item["start"])

            new_segments = [{"start": e["start"], "end": e["end"], "text": e["text"]} for e in entries]

            targets = [
                lang for lang, info in job.translations.items()
                if info.get("status") == "done" and (not languages or lang in languages)
            ]
            if not targets:
                raise RuntimeError("没有可重新渲染的语言版本")

            payload["segments"] = new_segments
            payload["edited"] = True
            (job.dir / "transcript.json").write_text(
                json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")

            for position, lang in enumerate(targets, start=1):
                _code, _font, label = i18n.LANGS[lang]
                job.i18n_stage = f"重烧 {label}（{position}/{len(targets)}）"
                job.save()
                old_lines = job.translations[lang].get("lines") or []
                texts = []
                for e in entries:
                    if edit_lang == lang and e["tgt"] is not None:
                        texts.append(e["tgt"])       # the wording this edit typed
                    elif e["index"] < len(old_lines):
                        texts.append(old_lines[e["index"]].get("tgt") or "")
                    else:
                        texts.append("")
                try:
                    job.translations[lang] = _render_language(job, lang, new_segments, texts, job.input)
                except Exception as exc:                # noqa: BLE001 - one language failing is fine
                    job.translations[lang] = {"status": "failed", "label": label, "error": str(exc)[:200]}
                job.i18n_progress = round(position / len(targets) * 100)
                job.save()

            done = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            job.i18n_status = "done" if done else "failed"
            if not done:
                job.i18n_error = "重新渲染全部失败"
            job.i18n_stage = "完成"
            job.i18n_progress = 100
        except Exception as exc:                        # noqa: BLE001
            job.i18n_status = "failed"
            job.i18n_error = str(exc)[:400]
            job.i18n_stage = "失败"
        finally:
            job.save()


def _apply_style(job: Job) -> None:
    """Re-burn every finished language with the job's current subtitle style."""
    with SEMAPHORE:
        job.i18n_status = "running"
        job.i18n_error = None
        job.i18n_progress = 0
        job.i18n_stage = "应用字幕样式"
        job.save()
        try:
            payload = json.loads((job.dir / "transcript.json").read_text(encoding="utf-8"))
            segments = payload.get("segments") or []
            if not segments:
                raise RuntimeError("还没有字幕轨，请先生成一次译本")

            targets = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            if not targets:
                raise RuntimeError("没有可重新渲染的语言版本")

            if job.burned_subtitles is None:
                job.i18n_stage = "检测原片是否自带字幕"
                job.save()
                found = i18n.detect_burned_subtitles(
                    job.input, float((job.probe or {}).get("duration") or 0), FFMPEG)
                job.burned_subtitles = found.get("burned")
                job.subtitle_detect = found
                job.save()

            for position, lang in enumerate(targets, start=1):
                _code, _font, label = i18n.LANGS[lang]
                job.i18n_stage = f"重烧 {label}（{position}/{len(targets)}）"
                job.save()
                old_lines = job.translations[lang].get("lines") or []
                texts = [(line.get("tgt") or "") for line in old_lines[:len(segments)]]
                try:
                    job.translations[lang] = _render_language(job, lang, segments, texts, job.input)
                except Exception as exc:                # noqa: BLE001 - one language failing is fine
                    job.translations[lang] = {"status": "failed", "label": label, "error": str(exc)[:200]}
                job.i18n_progress = round(position / len(targets) * 100)
                job.save()

            done = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            job.i18n_status = "done" if done else "failed"
            if not done:
                job.i18n_error = "重新渲染全部失败"
            job.i18n_stage = "完成"
            job.i18n_progress = 100
        except Exception as exc:                        # noqa: BLE001
            job.i18n_status = "failed"
            job.i18n_error = str(exc)[:400]
            job.i18n_stage = "失败"
        finally:
            job.save()


def _align_to_source(job: Job) -> None:
    """Line the cues up with the captions already burned into the footage."""
    with SEMAPHORE:
        job.i18n_status = "running"
        job.i18n_error = None
        job.i18n_progress = 0
        job.i18n_stage = "采样原片字幕"
        job.save()
        try:
            payload = json.loads((job.dir / "transcript.json").read_text(encoding="utf-8"))
            segments = payload.get("segments") or []
            if not segments:
                raise RuntimeError("还没有字幕轨，请先生成一次译本")
            if job.burned_subtitles is not True:
                raise RuntimeError("原片没有检测到自带字幕，没有可对齐的目标")

            duration = float((job.probe or {}).get("duration") or 0)
            presence = i18n.caption_presence(job.input, duration, FFMPEG)

            job.i18n_stage = "计算最优偏移"
            job.save()
            shift = i18n.align_offset(segments, presence)
            aligned = i18n.snap_cues_to_captions(segments, shift, presence)
            coverage = i18n.used_share(aligned, presence, 0.0)

            payload["segments"] = aligned
            payload["edited"] = True
            payload["aligned_to_source"] = {"shift": shift, "coverage": coverage}
            (job.dir / "transcript.json").write_text(
                json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
            job.aligned_to_source = {"shift": shift, "coverage": coverage}

            targets = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            if not targets:
                raise RuntimeError("没有可重新渲染的语言版本")

            for position, lang in enumerate(targets, start=1):
                _code, _font, label = i18n.LANGS[lang]
                job.i18n_stage = f"重烧 {label}（{position}/{len(targets)}）"
                job.save()
                old_lines = job.translations[lang].get("lines") or []
                texts = [(line.get("tgt") or "") for line in old_lines[:len(aligned)]]
                try:
                    job.translations[lang] = _render_language(job, lang, aligned, texts, job.input)
                except Exception as exc:                # noqa: BLE001 - one language failing is fine
                    job.translations[lang] = {"status": "failed", "label": label, "error": str(exc)[:200]}
                job.i18n_progress = round(position / len(targets) * 100)
                job.save()

            done = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
            job.i18n_status = "done" if done else "failed"
            job.i18n_stage = "完成"
            job.i18n_progress = 100
        except Exception as exc:                        # noqa: BLE001
            job.i18n_status = "failed"
            job.i18n_error = str(exc)[:400]
            job.i18n_stage = "失败"
        finally:
            job.save()


LOCK = threading.Lock()
STORE: dict[str, Job] = {}
ALLOW_ORIGIN = ""      # --cors <origin>: emit CORS headers for that origin
ACCESS_TOKEN = ""      # --token <secret>: require X-NexAD-Token on /api/*
SEMAPHORE = threading.Semaphore(2)                      # two renders at a time


def _zip_i18n(job: Job) -> Path | None:
    """Zip every finished language (video + SRT + poster) for one material."""
    done = [lang for lang, info in job.translations.items() if info.get("status") == "done"]
    if not done:
        return None
    target = job.dir / f"nexad-{job.id}-i18n.zip"

    newest = 0.0
    root = job.dir / "i18n"
    if root.is_dir():
        for item in root.rglob("*"):
            if item.is_file():
                newest = max(newest, item.stat().st_mtime)
    if target.exists() and target.stat().st_mtime >= newest:
        return target

    import zipfile

    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as bundle:
        if job.thumb.exists():
            bundle.write(job.thumb, "source-cover.jpg")
        for lang in done:
            folder = root / lang
            for name in ("out.mp4", "sub.srt", "poster.jpg"):
                path = folder / name
                if path.exists():
                    bundle.write(path, f"{lang}/{name}")
    return target


def _restore_jobs() -> None:
    if not JOBS.exists():
        return
    for entry in sorted(JOBS.iterdir()):
        if not entry.is_dir():
            continue
        job = Job.load(entry.name)
        if job:
            STORE[job.id] = job


def _prune_jobs(keep: int = 24) -> None:
    """Keep the newest few jobs, drop the rest (rendering jobs are never touched)."""
    if not JOBS.exists():
        return
    active = {job.id for job in STORE.values() if job.status in ("rendering", "queued")}
    entries = [entry for entry in JOBS.iterdir() if entry.is_dir()]
    entries.sort(key=lambda item: item.stat().st_mtime, reverse=True)
    removed = 0
    for entry in entries[keep:]:
        if entry.name in active:
            continue
        shutil.rmtree(entry, ignore_errors=True)
        STORE.pop(entry.name, None)
        removed += 1
    if removed:
        print(f"pruned {removed} old job(s)")


def _cover_timestamp(duration: float) -> float:
    """Frame chosen as the material's cover: ~25% in, kept inside the clip."""
    duration = duration or 0.0
    return max(0.1, min(duration * 0.25, max(0.1, duration - 0.2)))


def _source_thumb(job: Job) -> None:
    ts = _cover_timestamp(job.probe.get("duration") or 0)
    _run([FFMPEG, "-y", "-ss", f"{ts:.2f}", "-i", str(job.input), "-frames:v", "1",
          "-q:v", "3", "-vf", "scale=960:-2", str(job.thumb)])


class Server(ThreadingHTTPServer):
    """Threading server that ignores the browser's constant aborted video requests.

    This must live on the server: socketserver catches handler exceptions in
    ThreadingMixIn.process_request_thread and calls the *server's* handle_error,
    so an override on the Handler class never runs.
    """

    daemon_threads = True

    def handle_error(self, request, client_address) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, TimeoutError)):
            return
        super().handle_error(request, client_address)


class Handler(BaseHTTPRequestHandler):
    server_version = "NexADRender/1.0"
    protocol_version = "HTTP/1.1"

    def end_headers(self) -> None:
        # When the host page lives on another origin (its own dev server, another
        # port, a reverse proxy), the browser needs these on every response.
        if ALLOW_ORIGIN:
            self.send_header("Access-Control-Allow-Origin", ALLOW_ORIGIN)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
            self.send_header("Access-Control-Allow-Headers",
                             "Content-Type, X-Filename, X-NexAD-Token")
            self.send_header("Access-Control-Max-Age", "600")
        super().end_headers()

    def do_OPTIONS(self) -> None:                          # noqa: N802 - CORS preflight
        if not ALLOW_ORIGIN:
            self.send_response(405)
            self.end_headers()
            return
        self.send_response(204)
        self.end_headers()

    def _authorised(self, path: str) -> bool:
        if not ACCESS_TOKEN or not path.startswith("/api/"):
            return True
        return self.headers.get("X-NexAD-Token") == ACCESS_TOKEN

    def handle_error(self, request, client_address) -> None:
        """The browser aborts video requests all the time (seek, reload, close).

        Those are not server faults, and printing a traceback for each one floods
        the console until the log is useless; keep the log for real problems.
        """
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionAbortedError, ConnectionResetError, BrokenPipeError, TimeoutError)):
            return
        super().handle_error(request, client_address)

    # -- helpers ------------------------------------------------------------
    def _json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if getattr(self, "_head_only", False):
            return
        self.wfile.write(body)

    def _error(self, status: int, message: str) -> None:
        self._json({"detail": message}, status)

    def _file(self, path: Path, cache: bool = True, download: bool = False) -> None:
        if not path.is_file():
            self._error(404, "文件不存在")
            return

        size = path.stat().st_size
        ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        start, end = 0, size - 1

        range_header = self.headers.get("Range")
        if range_header and range_header.startswith("bytes="):
            raw = range_header.split("=", 1)[1].split(",")[0].strip()
            first, _, last = raw.partition("-")
            try:
                if first:
                    start = int(first)
                    end = int(last) if last else size - 1
                elif last:
                    start = max(0, size - int(last))
            except ValueError:
                start, end = 0, size - 1
            start = max(0, min(start, size - 1))
            end = max(start, min(end, size - 1))
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)

        length = end - start + 1
        suffix = path.suffix.lower()
        if suffix in {".html", ".js", ".css"}:
            cache_control = "no-store"          # always take the newest build
        elif cache and "i18n" not in path.parts:
            cache_control = "max-age=60"
        else:
            # burned versions and subtitle files are overwritten in place by a
            # re-render (timeline edits), so a cached copy would show the old cut
            cache_control = "no-cache"

        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(length))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", cache_control)
        if download:
            self.send_header("Content-Disposition", f'attachment; filename="{path.name}"')
        self.end_headers()
        if getattr(self, "_head_only", False):
            return
        with path.open("rb") as handle:
            handle.seek(start)
            remaining = length
            while remaining > 0:
                chunk = handle.read(min(256 * 1024, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
                    return
                remaining -= len(chunk)

    def _body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    # -- routing ------------------------------------------------------------
    def do_HEAD(self) -> None:                             # noqa: N802
        self._head_only = True
        self.do_GET()

    def do_GET(self) -> None:                              # noqa: N802
        path = unquote(urlparse(self.path).path)
        if not self._authorised(path):
            self._error(401, "缺少或错误的访问令牌")
            return

        if path == "/api/health":
            self._json({"ffmpeg": ffmpeg_info(), "ai": i18n.compute_info(), "jobs": len(STORE)})
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                # files were removed underneath us (manual cleanup, crash, ...)
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            self._json(job.public())
            return

        i18n_zip = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/i18n\.zip", path)
        if i18n_zip:
            job = STORE.get(i18n_zip.group(1))
            if not job or not job.input.exists():
                STORE.pop(i18n_zip.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            bundle = _zip_i18n(job)
            if not bundle:
                self._error(409, "还没有可打包的多语版本")
                return
            self._file(bundle, cache=False, download=True)
            return

        if path.startswith("/media/"):
            rel = Path(path[len("/media/"):])
            target = (JOBS / rel).resolve()
            if JOBS.resolve() not in target.parents:
                self._error(403, "非法路径")
                return
            query = parse_qs(urlparse(self.path).query)
            self._file(target, download="1" in query.get("download", []))
            return

        if path in ("", "/"):
            target = ROOT / "index.html"
        else:
            target = (ROOT / path.lstrip("/")).resolve()
            if ROOT.resolve() not in target.parents:
                self._error(403, "非法路径")
                return
        self._file(target)

    def do_POST(self) -> None:                             # noqa: N802
        path = unquote(urlparse(self.path).path)
        if not self._authorised(path):
            self._error(401, "缺少或错误的访问令牌")
            return

        if path == "/api/jobs/upload":
            self._handle_upload()
            return

        if path == "/api/jobs/import":
            self._handle_import()
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/translate", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            ready = i18n.models_ready()
            if not (ready["asr"] and ready["mt"]):
                self._error(503, "翻译模型未就绪，请先运行 server/fetch_models.py")
                return
            if job.i18n_status == "running":
                self._error(409, "正在生成多语版本")
                return
            try:
                payload = json.loads(self._body() or b"{}")
            except json.JSONDecodeError:
                self._error(400, "请求体不是合法 JSON")
                return
            languages = [code for code in (payload.get("languages") or []) if code in i18n.LANGS]
            if not languages:
                self._error(400, "没有指定有效语言")
                return
            job.translations = {lang: {"status": "queued", "label": i18n.LANGS[lang][2]} for lang in languages}
            job.i18n_status = "running"
            job.i18n_progress = 0
            job.i18n_error = None
            job.i18n_stage = "准备中"
            job.script_hint = str(payload.get("script") or "").strip()[:2000]
            job.glossary = str(payload.get("glossary") or "").strip()[:4000]
            job.glossary_missing = []
            job.i18n_cancel.clear()
            job.save()
            threading.Thread(target=_translate_job, args=(job, languages), daemon=True).start()
            self._json(job.public())
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/align-source", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            if job.i18n_status == "running":
                self._error(409, "正在渲染，请稍后再试")
                return
            if job.burned_subtitles is not True:
                self._error(400, "原片没有检测到自带字幕，没有可对齐的目标")
                return
            job.i18n_status = "running"
            job.i18n_stage = "采样原片字幕"
            job.i18n_progress = 0
            job.i18n_error = None
            job.save()
            threading.Thread(target=_align_to_source, args=(job,), daemon=True).start()
            self._json(job.public())
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/style", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            if job.i18n_status == "running":
                self._error(409, "正在渲染，请稍后再试")
                return
            try:
                payload = json.loads(self._body() or b"{}")
            except json.JSONDecodeError:
                self._error(400, "请求体不是合法 JSON")
                return
            style = i18n.normalize_style(payload.get("style"))
            scope = payload.get("language")
            if payload.get("reset") and scope in i18n.LANGS:
                job.subtitle_style_by_lang.pop(scope, None)
            elif scope in i18n.LANGS:
                job.subtitle_style_by_lang[scope] = style
            else:
                # a global style is uniform: drop the per-language overrides
                job.subtitle_style = style
                job.subtitle_style_by_lang = {}
            job.i18n_status = "running"
            job.i18n_stage = "应用字幕样式"
            job.i18n_progress = 0
            job.i18n_error = None
            job.save()
            threading.Thread(target=_apply_style, args=(job,), daemon=True).start()
            self._json(job.public())
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/timeline", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            if job.i18n_status == "running":
                self._error(409, "正在渲染，请稍后再试")
                return
            try:
                payload = json.loads(self._body() or b"{}")
            except json.JSONDecodeError:
                self._error(400, "请求体不是合法 JSON")
                return
            cues = payload.get("cues")
            if not isinstance(cues, list) or not cues:
                self._error(400, "没有要应用的字幕时间")
                return
            languages = [code for code in (payload.get("languages") or []) if code in i18n.LANGS] or None
            edit_lang = payload.get("language")
            edit_lang = edit_lang if edit_lang in i18n.LANGS else None
            job.i18n_status = "running"
            job.i18n_stage = "应用时间轴"
            job.i18n_progress = 0
            job.i18n_error = None
            job.save()
            threading.Thread(target=_apply_timeline, args=(job, cues, languages, edit_lang), daemon=True).start()
            self._json(job.public())
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/translate/cancel", path)
        if match:
            job = STORE.get(match.group(1))
            if not job:
                self._error(404, "任务不存在")
                return
            job.i18n_cancel.set()
            job.save()
            self._json(job.public())
            return

        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)/cancel", path)
        if match:
            job = STORE.get(match.group(1))
            if not job or not job.input.exists():
                STORE.pop(match.group(1), None)
                self._error(404, "任务不存在（素材文件已丢失）")
                return
            job.cancel.set()
            job.save()
            self._json(job.public())
            return

        self._error(404, "未知接口")

    def do_DELETE(self) -> None:                           # noqa: N802
        match = re.fullmatch(r"/api/jobs/([0-9a-zA-Z]+)", unquote(urlparse(self.path).path))
        if not match:
            self._error(404, "未知接口")
            return
        job = STORE.pop(match.group(1), None)
        if not job:
            self._error(404, "任务不存在")
            return
        job.cancel.set()
        shutil.rmtree(job.dir, ignore_errors=True)
        self._json({"deleted": job.id})

    # -- upload -------------------------------------------------------------
    def _handle_import(self) -> None:
        """Create a job from a video URL the host platform already serves.

        The host calls this right after it generates a video, so the user never has to
        download and re-upload it. Only http/https is accepted and the body is streamed
        to disk under the same cap as a browser upload.
        """
        try:
            payload = json.loads(self._body().decode("utf-8") or "{}")
        except Exception:                               # noqa: BLE001
            self._error(400, "请求体不是合法 JSON")
            return

        url = str(payload.get("url") or "").strip()
        if not url:
            self._error(400, "缺少 url")
            return
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https"):
            self._error(400, "只接受 http/https 地址")
            return

        filename = os.path.basename(unquote(str(payload.get("filename") or parsed.path or "")))
        filename = filename or "import.mp4"

        job_id = uuid.uuid4().hex[:12]
        job = Job(job_id, filename)
        received = 0
        try:
            with urllib.request.urlopen(url, timeout=30) as response, job.input.open("wb") as out:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    received += len(chunk)
                    if received > MAX_UPLOAD:
                        raise ValueError("文件超过 4 GB")
                    out.write(chunk)
        except Exception as exc:                        # noqa: BLE001
            shutil.rmtree(job.dir, ignore_errors=True)
            self._error(400, f"下载失败：{exc}")
            return

        if received == 0:
            shutil.rmtree(job.dir, ignore_errors=True)
            self._error(400, "下载到的文件是空的")
            return

        try:
            job.probe = probe(job.input)
        except Exception as exc:                        # noqa: BLE001
            shutil.rmtree(job.dir, ignore_errors=True)
            self._error(400, f"无法解析视频：{exc}")
            return

        _source_thumb(job)
        job.save()
        with LOCK:
            STORE[job_id] = job
        self._json(job.public())

    def _handle_upload(self) -> None:
        filename = unquote(self.headers.get("X-Filename") or "upload.mp4")
        filename = os.path.basename(filename) or "upload.mp4"
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            self._error(400, "空文件")
            return
        if length > MAX_UPLOAD:
            self._error(413, "文件超过 4 GB")
            return

        job_id = uuid.uuid4().hex[:12]
        job = Job(job_id, filename)
        received = 0
        with job.input.open("wb") as out:
            while received < length:
                chunk = self.rfile.read(min(1024 * 1024, length - received))
                if not chunk:
                    break
                out.write(chunk)
                received += len(chunk)

        if received == 0:
            shutil.rmtree(job.dir, ignore_errors=True)
            self._error(400, "空文件")
            return

        try:
            job.probe = probe(job.input)
        except Exception as exc:                        # noqa: BLE001
            shutil.rmtree(job.dir, ignore_errors=True)
            self._error(400, f"无法解析视频：{exc}")
            return

        _source_thumb(job)
        job.save()
        with LOCK:
            STORE[job_id] = job
        self._json(job.public())

    def log_message(self, fmt: str, *args) -> None:
        if os.environ.get("NEXAD_QUIET"):
            return
        sys.stderr.write("%s - %s\n" % (self.log_date_time_string(), fmt % args))


def main() -> None:
    # Under pythonw.exe there is no console: sys.stdout/stderr are None and the first
    # print() would raise. With NEXAD_LOG=1 keep a file trace either way, so a crash
    # leaves something to read.
    if sys.stdout is None or sys.stderr is None or os.environ.get("NEXAD_LOG"):
        try:
            stream = open(ROOT / "server" / "_server.log", "a", encoding="utf-8", buffering=1)
        except Exception:                            # noqa: BLE001 - logging is best effort
            stream = sys.stdout or open(os.devnull, "w", encoding="utf-8")
        if sys.stdout is None or os.environ.get("NEXAD_LOG"):
            sys.stdout = stream
        if sys.stderr is None or os.environ.get("NEXAD_LOG"):
            sys.stderr = stream

    port = 8123
    host = "127.0.0.1"
    argv = sys.argv[1:]
    global ALLOW_ORIGIN, ACCESS_TOKEN
    if "--cors" in argv:
        ALLOW_ORIGIN = argv[argv.index("--cors") + 1]
    if "--token" in argv:
        ACCESS_TOKEN = argv[argv.index("--token") + 1]

    for flag, setter in (("--port", "port"), ("--host", "host")):
        if flag in argv:
            value = argv[argv.index(flag) + 1]
            if setter == "port":
                port = int(value)
            else:
                host = value

    info = ffmpeg_info()
    if not info["ok"]:
        print("!! 未找到 ffmpeg，请设置 FFMPEG_BIN 或在 2/tools 放置 ffmpeg")
    else:
        print(f"ffmpeg: {info['path']}  nvenc={info['nvenc']}")

    _restore_jobs()
    _prune_jobs()
    print(f"restored {len(STORE)} job(s) from disk")

    httpd = Server((host, port), Handler)
    print(f"compute: CPU only (set NEXAD_CUDA=1 / NEXAD_NVENC=1 to change)")
    print(f"NexAD render server -> http://{host}:{port}/  (jobs: {JOBS})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")


if __name__ == "__main__":
    main()