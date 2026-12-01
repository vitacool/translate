"""Multilingual subtitling: Whisper ASR -> NLLB translation -> burned ASS.

Everything runs locally through CTranslate2 (no PyTorch). Models live in
server/models and are downloaded with fetch_models.py via hf-mirror.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
from pathlib import Path

# Spawn ffmpeg without flashing a console window: the server runs under
# pythonw.exe (no console), so every console child would otherwise pop one up.
_SPAWN: dict = {"creationflags": 0x08000000} if os.name == "nt" else {}

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
def _first_existing(candidates: list[str]) -> Path:
    for name in candidates:
        folder = MODELS / name
        if folder.is_dir() and any(folder.iterdir()):
            return folder
    return MODELS / candidates[-1]


# bigger models first: accuracy matters more than speed for subtitles
ASR_DIR = _first_existing([
    "faster-whisper-large-v3-turbo",
    "faster-whisper-large-v3",
    "faster-whisper-medium",
    "faster-whisper-small",
])
MT_DIR = _first_existing(["nllb-1.3b-int8", "nllb-600m-int8"])

SOURCE_NLLB = "zho_Hans"
# the source language is Chinese only; script alignment needs it stated (it never detects)
SOURCE_WHISPER = "zh"

# ui language code -> (nllb code, font, label)
LANGS: dict[str, tuple[str, str, str]] = {
    # id: (NLLB / FLORES-200 code, font for the burn, Chinese label)
    "en": ("eng_Latn", "Segoe UI", "英语"),
    "sw": ("swh_Latn", "Segoe UI", "斯瓦希里语"),
    "ja": ("jpn_Jpan", "Microsoft YaHei", "日语"),
    "ko": ("kor_Hang", "Microsoft YaHei", "韩语"),
    "es": ("spa_Latn", "Segoe UI", "西班牙语"),
    "fr": ("fra_Latn", "Segoe UI", "法语"),
    "de": ("deu_Latn", "Segoe UI", "德语"),
    "pt": ("por_Latn", "Segoe UI", "葡萄牙语"),
    "it": ("ita_Latn", "Segoe UI", "意大利语"),
    "ru": ("rus_Cyrl", "Segoe UI", "俄语"),
    "ar": ("arb_Arab", "Segoe UI", "阿拉伯语"),
    "fa": ("pes_Arab", "Segoe UI", "波斯语"),
    "ur": ("urd_Arab", "Segoe UI", "乌尔都语"),
    "th": ("tha_Thai", "Leelawadee UI", "泰语"),
    "lo": ("lao_Laoo", "Leelawadee UI", "老挝语"),
    "vi": ("vie_Latn", "Segoe UI", "越南语"),
    "id": ("ind_Latn", "Segoe UI", "印尼语"),
    "ms": ("zsm_Latn", "Segoe UI", "马来语"),
    "tl": ("tgl_Latn", "Segoe UI", "菲律宾语"),
    "hi": ("hin_Deva", "Nirmala UI", "印地语"),
    "bn": ("ben_Beng", "Nirmala UI", "孟加拉语"),
    "ta": ("tam_Taml", "Nirmala UI", "泰米尔语"),
    "te": ("tel_Telu", "Nirmala UI", "泰卢固语"),
    "kn": ("kan_Knda", "Nirmala UI", "卡纳达语"),
    "ml": ("mal_Mlym", "Nirmala UI", "马拉雅拉姆语"),
    "gu": ("guj_Gujr", "Nirmala UI", "古吉拉特语"),
    "pa": ("pan_Guru", "Nirmala UI", "旁遮普语"),
    "ne": ("npi_Deva", "Nirmala UI", "尼泊尔语"),
    "si": ("sin_Sinh", "Nirmala UI", "僧伽罗语"),
    "my": ("mya_Mymr", "Myanmar Text", "缅甸语"),
    "km": ("khm_Khmr", "Khmer UI", "高棉语"),
    "tr": ("tur_Latn", "Segoe UI", "土耳其语"),
    "pl": ("pol_Latn", "Segoe UI", "波兰语"),
    "nl": ("nld_Latn", "Segoe UI", "荷兰语"),
    "sv": ("swe_Latn", "Segoe UI", "瑞典语"),
    "da": ("dan_Latn", "Segoe UI", "丹麦语"),
    "nb": ("nob_Latn", "Segoe UI", "挪威语"),
    "fi": ("fin_Latn", "Segoe UI", "芬兰语"),
    "cs": ("ces_Latn", "Segoe UI", "捷克语"),
    "sk": ("slk_Latn", "Segoe UI", "斯洛伐克语"),
    "hu": ("hun_Latn", "Segoe UI", "匈牙利语"),
    "ro": ("ron_Latn", "Segoe UI", "罗马尼亚语"),
    "el": ("ell_Grek", "Segoe UI", "希腊语"),
    "he": ("heb_Hebr", "Segoe UI", "希伯来语"),
    "uk": ("ukr_Cyrl", "Segoe UI", "乌克兰语"),
    "ka": ("kat_Geor", "Sylfaen", "格鲁吉亚语"),
    "kk": ("kaz_Cyrl", "Segoe UI", "哈萨克语"),
    "az": ("azj_Latn", "Segoe UI", "阿塞拜疆语"),
}

_ASR = None
_MT = None
_TOKENIZER = None
_ALIGN = None


def models_ready() -> dict:
    return {
        "asr": ASR_DIR.exists() and any(ASR_DIR.glob("*.bin")),
        "mt": MT_DIR.exists() and (MT_DIR / "model.bin").exists(),
        "asr_model": ASR_DIR.name,
        "mt_model": MT_DIR.name,
    }


def _device() -> tuple[str, str]:
    """CPU-first by design. Set NEXAD_CUDA=1 (with cuBLAS/cuDNN installed) to opt in.

    Reasoning: CTranslate2 needs the CUDA runtime DLLs, and CPU int8 is fast
    enough for subtitle-length clips; CPU also keeps the whole pipeline portable.
    """
    import os

    if os.environ.get("NEXAD_CUDA") == "1":
        return "cuda", "int8_float16"
    return "cpu", "int8"


def compute_info() -> dict:
    import os

    return {
        "device": "cuda" if os.environ.get("NEXAD_CUDA") == "1" else "cpu",
        "asr_model": ASR_DIR.name,
        "mt_model": MT_DIR.name,
        "threads": os.cpu_count(),
    }


def _load_asr():
    global _ASR
    if _ASR is None:
        from faster_whisper import WhisperModel

        device, compute = _device()
        try:
            _ASR = WhisperModel(str(ASR_DIR), device=device, compute_type=compute, local_files_only=True)
        except Exception:                            # noqa: BLE001 - GPU may be unusable
            _ASR = WhisperModel(str(ASR_DIR), device="cpu", compute_type="int8", local_files_only=True)
    return _ASR


def _load_mt():
    global _MT, _TOKENIZER
    if _MT is None:
        import ctranslate2
        from transformers import AutoTokenizer

        device, compute = _device()
        try:
            _MT = ctranslate2.Translator(str(MT_DIR), device=device, compute_type="int8")
        except Exception:                            # noqa: BLE001
            _MT = ctranslate2.Translator(str(MT_DIR), device="cpu", compute_type="int8")
        _TOKENIZER = AutoTokenizer.from_pretrained(str(MT_DIR), local_files_only=True)
    return _MT, _TOKENIZER


# --------------------------------------------------------------------------- #
# ASR
# --------------------------------------------------------------------------- #
def extract_audio(video: Path, out: Path, ffmpeg: str) -> Path:
    subprocess.run(
        [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(video),
         "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(out)],
        check=True, capture_output=True, **_SPAWN,
    )
    return out


CACHE_VERSION = 6          # bump when the decode settings change
MAX_LINE_CHARS = 16
MAX_LINE_SECONDS = 8.0
MIN_LINE_SECONDS = 1.2
PUNCT = "，。！？；、,.!?; "


def _split_segments(rows: list[dict]) -> list[dict]:
    """Break long ASR blocks into readable subtitle lines, keeping the timeline."""
    out: list[dict] = []
    for row in rows:
        text = row["text"]
        span = max(0.4, float(row["end"]) - float(row["start"]))
        if span <= MAX_LINE_SECONDS and len(text) <= MAX_LINE_CHARS:
            out.append(row)
            continue

        # split on punctuation first, then by length
        pieces: list[str] = []
        buffer = ""
        for char in text:
            buffer += char
            if char in PUNCT and len(buffer.strip()) >= 6:
                pieces.append(buffer.strip(" ，。！？；、,.!?;"))
                buffer = ""
        if buffer.strip():
            pieces.append(buffer.strip(" ，。！？；、,.!?;"))

        merged: list[str] = []
        for piece in pieces:
            if merged and len(merged[-1]) + 1 + len(piece) <= MAX_LINE_CHARS:
                merged[-1] = merged[-1] + "，" + piece
            else:
                merged.append(piece)

        final: list[str] = []
        for piece in merged:
            if len(piece) <= MAX_LINE_CHARS:
                final.append(piece)
                continue
            for start in range(0, len(piece), MAX_LINE_CHARS):
                chunk = piece[start:start + MAX_LINE_CHARS]
                if chunk:
                    final.append(chunk)

        if not final:
            out.append(row)
            continue

        total_chars = sum(len(piece) for piece in final) or 1
        cursor = float(row["start"])
        for piece in final:
            share = span * (len(piece) / total_chars)
            length = max(MIN_LINE_SECONDS, share)
            end = min(float(row["end"]), cursor + length)
            out.append({
                "start": round(cursor, 2),
                "end": round(end, 2),
                "text": piece,
            })
            cursor = end
            if cursor >= float(row["end"]):
                break
    return out


def _norm(text: str) -> str:
    """Strip punctuation/spaces so similarity compares content only."""
    return "".join(char for char in text if char not in PUNCT and not char.isspace())


def _script_clauses(script: str) -> list[str]:
    """Split the reference script into short phrases on punctuation, or on whitespace runs."""
    parts = [piece.strip(_TRIM_CHARS) for piece in _SCRIPT_BREAK.split(script)
             for piece in re.split(r"[，。！？；、,.!?;]", piece)]
    return [piece for piece in parts if piece]


def _align_to_script(rows: list[dict], script: str) -> list[dict]:
    """Prefer the user's wording: keep ASR timings, take text from the script."""
    import difflib

    clauses = _script_clauses(script)
    if not clauses or not rows:
        return rows

    aligned: list[dict] = []
    cursor = 0
    for row in rows:
        guess = _norm(row["text"])
        if not guess:
            aligned.append(row)
            continue

        best_ratio, best_span = 0.0, None
        remaining = len(clauses) - cursor
        for size in (1, 2, 3):
            for start_at in range(cursor, max(cursor + 1, len(clauses) - size + 1)):
                span = clauses[start_at:start_at + size]
                candidate = "".join(span)
                ratio = difflib.SequenceMatcher(None, guess, _norm(candidate)).ratio()
                # prefer spans that are close in length to the ASR guess
                length_penalty = abs(len(_norm(candidate)) - len(guess)) / max(1, len(guess))
                score = ratio - 0.12 * length_penalty
                if score > best_ratio:
                    best_ratio, best_span = score, (start_at, span)

        if best_span and best_ratio >= 0.45:
            start_at, span = best_span
            aligned.append({**row, "text": "，".join(span)})
            cursor = min(len(clauses) - 1, start_at + len(span))
        else:
            aligned.append(row)

    return aligned


# --------------------------------------------------------------------------- #
# Script alignment (stable-ts) — used when 参考原文 is supplied
# --------------------------------------------------------------------------- #
ALIGN_MIN_WORD_SECONDS = 0.02      # a word the aligner gave less time than this was not found in the audio
ALIGN_MIN_PLACED_SHARE = 0.5       # a sentence with fewer of its words placed is treated as not spoken
MERGE_MAX_GAP_SECONDS = 0.35       # a longer quiet stretch between two phrases keeps them as separate cues
PAUSE_SPLIT_SECONDS = 0.5          # a pause this long inside one sentence starts a new cue
MIN_SCRIPT_CPS = 2.0               # below this many script chars per spoken second the script is a cue list, not a transcript
_SCRIPT_BREAK = re.compile(r"[\r\n]+|[\t\u3000]+| {2,}")   # newlines, tabs, ideographic space, runs of spaces
_SENTENCE_END = "。！？!?；;"
_TRIM_CHARS = " \t，,。.！!？?；;、"


def _script_sentences(script: str) -> list[str]:
    """Split 参考原文 into sentence-level lines.

    Breaks on newlines, tabs, ideographic spaces and runs of two or more spaces —
    a pasted script is often formatted with whitespace rather than punctuation —
    then on sentence enders. A single comma stays inside the sentence: a fragment
    split at every comma loses the context NLLB needs.
    """
    out: list[str] = []
    for chunk in _SCRIPT_BREAK.split(str(script)):
        buffer = ""
        for char in chunk:
            buffer += char
            if char in _SENTENCE_END:
                piece = buffer.strip(_TRIM_CHARS)
                if piece:
                    out.append(piece)
                buffer = ""
        piece = buffer.strip(_TRIM_CHARS)
        if piece:
            out.append(piece)
    return out


def _load_align():
    """The alignment model: the same CTranslate2 weights as the ASR model."""
    global _ALIGN
    if _ALIGN is None:
        import stable_whisper

        device, compute = _device()
        compute = "float16" if device == "cuda" else "int8"
        try:
            _ALIGN = stable_whisper.load_faster_whisper(str(ASR_DIR), device=device, compute_type=compute)
        except Exception:                            # noqa: BLE001 - GPU may be unusable
            _ALIGN = stable_whisper.load_faster_whisper(str(ASR_DIR), device="cpu", compute_type="int8")
    return _ALIGN


def _assign_words(lines: list[str], words: list[tuple[float, float, str]]) -> list[list[tuple[float, float, str]]]:
    """Give each aligned word to the script line it belongs to, carrying the script's own text.

    Same character walk as transcription-skill's assign_words: whitespace is ignored,
    and a word whose characters are not the script's next characters is dropped. The
    third element of each entry is the slice of the *script* those characters cover,
    so the cue text is the user's wording, never the recogniser's tokens.
    """
    flat: list[tuple[int, str]] = []
    for slot, line in enumerate(lines):
        flat.extend((slot, char) for char in line if not char.isspace())
    chars = "".join(char for _slot, char in flat)
    per_line: list[list[tuple[float, float, str]]] = [[] for _line in lines]
    cursor = 0
    for word in words:
        token = "".join(word[2].split())
        if not token or not chars.startswith(token, cursor):
            continue
        per_line[flat[cursor][0]].append((word[0], word[1], chars[cursor:cursor + len(token)]))
        cursor += len(token)
    return per_line


def _group_words(words: list[tuple[float, float, str]]) -> list[dict]:
    """Turn one sentence's aligned words into cues, cutting at punctuation, never by guesswork.

    Every cue's span is the first and last word's own time, so a cut is placed where
    the speaker actually paused rather than where a character count says. A sentence
    with no punctuation in it stays one cue unless it is far too long to display.
    Neighbouring pieces are only merged when no real pause separates them, so a cue
    never stretches across a gap in the voice (a music bed, a breath).
    """
    pieces: list[list[tuple[float, float, str]]] = []
    current: list[tuple[float, float, str]] = []
    for word in words:
        # a real pause in the voice ends the cue even when the script has no punctuation
        if current and (word[0] - current[-1][1]) > PAUSE_SPLIT_SECONDS:
            pieces.append(current)
            current = []
        current.append(word)
        token = word[2].strip()
        if token and token[-1] in _SENTENCE_END + "，,、":
            pieces.append(current)
            current = []
    if current:
        pieces.append(current)

    # merge neighbouring pieces while the result still fits one subtitle line,
    # and only when the voice runs straight on across the join
    merged: list[list[tuple[float, float, str]]] = []
    for piece in pieces:
        length = sum(len(w[2].strip()) for w in piece)
        if merged:
            previous = sum(len(w[2].strip()) for w in merged[-1])
            gap = piece[0][0] - merged[-1][-1][1]
            if previous + length <= MAX_LINE_CHARS and gap <= MERGE_MAX_GAP_SECONDS:
                merged[-1] = merged[-1] + piece
                continue
        merged.append(piece)

    rows: list[dict] = []
    for piece in merged:
        text = "".join(w[2].strip() for w in piece).strip(_TRIM_CHARS)
        if not text:
            continue
        if len(text) > MAX_LINE_CHARS * 2:           # nothing to break on and too wide to draw
            half = len(text) // 2
            cut, taken = 0, 0
            for index, word in enumerate(piece):
                taken += len(word[2].strip())
                if taken >= half:
                    cut = index + 1
                    break
            for part in (piece[:cut], piece[cut:]):
                part_text = "".join(w[2].strip() for w in part).strip(_TRIM_CHARS)
                if part_text:
                    rows.append({
                        "start": round(part[0][0], 2),
                        "end": round(part[-1][1], 2),
                        "text": _simplify(part_text),
                    })
            continue
        rows.append({
            "start": round(piece[0][0], 2),
            "end": round(piece[-1][1], 2),
            "text": _simplify(text),
        })
    return rows


def _align_rows(audio, script: str) -> list[dict]:
    """Align the script to the audio; one or more cues per sentence, or [] when it cannot."""
    lines = _script_sentences(script)
    if not lines:
        return []
    result = _load_align().align(
        audio, "\n".join(lines), language=SOURCE_WHISPER, verbose=None, regroup=False,
    )
    if result is None:
        return []
    raw = [(float(word.start), float(word.end), str(word.word))
           for segment in result.segments for word in (segment.words or [])]
    rows: list[dict] = []
    for line, words in zip(lines, _assign_words(lines, raw)):
        placed = [w for w in words if (w[1] - w[0]) >= ALIGN_MIN_WORD_SECONDS - 1e-9]
        if not words or len(placed) < ALIGN_MIN_PLACED_SHARE * len(words):
            continue                               # not spoken: no cue, never a guessed time
        rows.extend(_group_words(placed))
    return rows


def _simplify(text: str) -> str:
    """Whisper tends to emit traditional characters for Chinese audio."""
    try:
        import zhconv

        return zhconv.convert(text, "zh-cn")
    except Exception:                                # noqa: BLE001
        return text


def _read_wav(path: Path):
    """Read a 16-bit mono wav into float32 samples (avoids PyAV decoding quirks)."""
    import wave

    import numpy as np

    with wave.open(str(path), "rb") as handle:
        frames = handle.readframes(handle.getnframes())
        channels = handle.getnchannels()
        width = handle.getsampwidth()
        rate = handle.getframerate()

    if width != 2:
        raise RuntimeError(f"unexpected sample width {width}")

    data = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    if rate != 16000:
        raise RuntimeError(f"expected 16 kHz audio, got {rate}")
    return data


def transcribe(job_dir: Path, video: Path, ffmpeg: str, hotwords: str | None = None) -> dict:
    cached = job_dir / "transcript.json"
    if cached.exists():
        try:
            payload = json.loads(cached.read_text(encoding="utf-8"))
            # only reuse when produced by the same decoder settings and script
            same_script = (payload.get("hotwords") or "") == (hotwords or "")
            same_model = payload.get("asr_model") == ASR_DIR.name
            same_version = payload.get("cache_version") == CACHE_VERSION
            if same_script and same_model and same_version:
                return payload
        except Exception:                            # noqa: BLE001
            pass

    work = job_dir / "audio16k.wav"
    extract_audio(video, work, ffmpeg)
    audio = _read_wav(work)

    # With 参考原文, align the known words to the audio instead of recognising it:
    # each cue then starts and ends on the word actually spoken there. Without a
    # script — or if the aligner cannot place it — recognition runs as before.
    rows: list[dict] = []
    method = "asr"
    note = ""
    if hotwords:
        # A 参考原文 is either a verbatim transcript (align it) or a polished, shorter
        # cue list (measured: far fewer characters than the voice actually says). An
        # abbreviated script cannot be aligned — it gets stretched across phrases it
        # does not contain — so that case keeps the recogniser's timing instead.
        script_chars = sum(len(line) for line in _script_sentences(hotwords))
        spoken_seconds = len(audio) / 16000.0
        verbatim = script_chars >= spoken_seconds * MIN_SCRIPT_CPS
        if not verbatim:
            note = (f"参考原文只有 {script_chars} 字，口播约 {spoken_seconds:.1f} 秒，"
                    f"不足逐字稿，已改用识别时间轴并按原文校正文字")
        else:
            try:
                rows = _align_rows(audio, hotwords)
                if rows:
                    method = "align"
            except Exception:                    # noqa: BLE001 - alignment is best-effort
                rows = []

    if rows:
        # already cut at the words' own times by _group_words: no proportional re-splitting
        language, probability = SOURCE_WHISPER, 1.0
    else:
        model = _load_asr()
        segments, info = model.transcribe(
            audio,
            vad_filter=True,
            beam_size=5,
            best_of=5,
            patience=1.0,
            condition_on_previous_text=False,
            temperature=[0.0, 0.2, 0.4],
            initial_prompt="以下是简体中文短视频旁白，使用简体字与标准中文标点。",
            language=None,
            word_timestamps=True,
        )
        # Cue bounds come from the words, not from the segment: one segment can span a
        # music bed, and splitting it by character share puts captions up before the
        # voice and leaves them on screen over silence. Without word times (a decoder
        # that returns none) the old proportional split is still the fallback.
        word_rows: list[dict] = []
        plain_rows: list[dict] = []
        for segment in segments:
            words = [(float(word.start), float(word.end), (word.word or "").strip())
                     for word in (getattr(segment, "words", None) or [])
                     if (word.word or "").strip()]
            if words:
                word_rows.extend(_group_words(words))
                continue
            text = (segment.text or "").strip()
            if text:
                plain_rows.append({
                    "start": round(float(segment.start), 2),
                    "end": round(float(segment.end), 2),
                    "text": _simplify(text),
                })
        if word_rows:
            rows = sorted(word_rows + plain_rows, key=lambda row: row["start"])
        else:
            rows = _split_segments(plain_rows)
        if hotwords:
            # script supplied but not alignable: keep the old fuzzy text correction
            rows = _align_to_script(rows, hotwords)
            method = "asr+script"
        language = getattr(info, "language", "zh") or "zh"
        probability = round(float(getattr(info, "language_probability", 0.0) or 0.0), 3)

    payload = {
        "cache_version": CACHE_VERSION,
        "asr_model": ASR_DIR.name,
        "hotwords": hotwords or "",
        "method": method,
        "note": note,
        "language": language,
        "language_probability": probability,
        "segments": rows,
    }
    cached.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    work.unlink(missing_ok=True)
    return payload


# --------------------------------------------------------------------------- #
# NLLB translation through CTranslate2
# --------------------------------------------------------------------------- #
def _lang_token(tokenizer, code: str) -> str:
    ids = tokenizer.convert_tokens_to_ids([code])
    if isinstance(ids, int):
        ids = [ids]
    return tokenizer.convert_ids_to_tokens(ids)[0]


GLOSSARY_SEPARATORS = ("=>", "->", "→", "＝", "=", "：", ":")


def parse_glossary(raw: str | None) -> list[tuple[str, str]]:
    """Read a glossary from text: one `source=target` per line (# starts a comment).

    Tolerates a leading bullet, an arrow or a full-width colon instead of `=`, and
    quoted terms. A line with no separator cannot map anything and is skipped.
    """
    pairs: list[tuple[str, str]] = []
    for line in str(raw or "").splitlines():
        line = line.strip().lstrip("-*•·").strip()
        if not line or line.startswith("#"):
            continue
        for sep in GLOSSARY_SEPARATORS:
            if sep in line:
                left, _, right = line.partition(sep)
                left = left.strip().strip("\"'“”‘’ ")
                right = right.strip().strip("\"'“”‘’ ")
                if left and right:
                    pairs.append((left, right))
                break
    # longest first: a shorter term inside a longer one must not win
    pairs.sort(key=lambda item: len(item[0]), reverse=True)
    return pairs


def glossary_skipped(raw: str | None) -> list[int]:
    """1-based line numbers that look like a term but carry no separator."""
    skipped = []
    for number, line in enumerate(str(raw or "").splitlines(), start=1):
        text = line.strip().lstrip("-*•·").strip()
        if not text or text.startswith("#"):
            continue
        if not any(sep in text for sep in GLOSSARY_SEPARATORS):
            skipped.append(number)
    return skipped


_CJK_CLASS = r"\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af"


def _space_cjk_latin(text: str) -> str:
    """Keep a Latin term readable next to Chinese: `景田热爱` + `Ganten` must not fuse."""
    text = re.sub(rf"([{_CJK_CLASS}])([A-Za-z0-9])", r"\1 \2", text)
    text = re.sub(rf"([A-Za-z0-9])([{_CJK_CLASS}])", r"\1 \2", text)
    return text


def _apply_glossary_in(text: str, glossary: list[tuple[str, str]]) -> str:
    """Swap each source term for its target form before translating.

    NLLB keeps a foreign word it was handed, so this is how brand and product names
    survive; the same rule subtitle-skill's translate step uses. A Latin replacement
    that lands next to a Latin word gets a space, so `景田热爱前行` with both terms
    mapped does not come out as `Gantenkeep moving forward`.
    """
    for source_term, target_term in glossary:
        if source_term not in text:
            continue
        pattern = re.compile(re.escape(source_term), re.IGNORECASE if source_term.isascii() else 0)
        before_change = text

        def swap(match, target=target_term, original=before_change):
            left = original[match.start() - 1] if match.start() > 0 else ""
            right = original[match.end()] if match.end() < len(original) else ""
            first, last = target[:1], target[-1:]
            pad_left = bool(left) and left.isascii() and left.isalnum() and first.isascii() and first.isalnum()
            pad_right = bool(right) and right.isascii() and right.isalnum() and last.isascii() and last.isalnum()
            return (" " if pad_left else "") + target + (" " if pad_right else "")

        text = pattern.sub(swap, text)
    return _space_cjk_latin(text)


def glossary_missing(sources: list[str], outputs: list[str],
                     glossary: list[tuple[str, str]]) -> list[str]:
    """Terms that were in the source but vanished from the translation."""
    missing = []
    for source_text, output_text in zip(sources, outputs):
        haystack = output_text.lower() if output_text.isascii() else output_text
        for source_term, target_term in glossary:
            present = (source_term.lower() in source_text.lower()) if source_term.isascii() \
                else (source_term in source_text)
            if not present:
                continue
            needle = target_term.lower() if target_term.isascii() else target_term
            if needle not in haystack:
                missing.append(f"{source_term} → {target_term}")
    return sorted(set(missing))


def translate(texts: list[str], target: str, source: str = SOURCE_NLLB,
              glossary: list[tuple[str, str]] | None = None) -> list[str]:
    if not texts:
        return []
    translator, tokenizer = _load_mt()

    prepared = [_apply_glossary_in(text, glossary) if glossary else text for text in texts]

    tokenizer.src_lang = source
    batches = [tokenizer.convert_ids_to_tokens(tokenizer.encode(text)) for text in prepared]
    prefix = _lang_token(tokenizer, target)

    results = translator.translate_batch(
        batches,
        target_prefix=[[prefix]] * len(batches),
        beam_size=5,
        max_batch_size=8,
        max_decoding_length=256,
        repetition_penalty=1.08,
        length_penalty=1.0,
        no_repeat_ngram_size=3,
    )
    out = []
    for result in results:
        tokens = result.hypotheses[0][1:]           # drop the language prefix
        ids = tokenizer.convert_tokens_to_ids(tokens)
        if isinstance(ids, int):
            ids = [ids]
        out.append(tokenizer.decode(ids, skip_special_tokens=True).strip())
    return out


# --------------------------------------------------------------------------- #
# subtitles
# --------------------------------------------------------------------------- #
def _ass_time(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    rest = seconds % 60
    return f"{hours:d}:{minutes:02d}:{rest:05.2f}"


# --------------------------------------------------------------------------- #
# Burned-in subtitle detection
# --------------------------------------------------------------------------- #
DETECT_BAND_Y = (0.70, 0.97)      # where captions sit, as a fraction of the height
DETECT_BAND_X = (0.18, 0.82)      # skip the edges: platform watermarks live there
DETECT_FRAME_W = 320
DETECT_FRAME_H = 180
DETECT_HIT_SCORE = 0.35           # one frame counts as "has a caption" above this
DETECT_MEAN_SCORE = 0.45          # the video is subtitled above this average
DETECT_HIT_SHARE = 0.35           # ...and when this share of frames agree


def _dilate(mask, radius: int = 2):
    import numpy as np

    out = mask.copy()
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx or dy:
                out |= np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
    return out


def _caption_score(gray) -> float:
    """How much of the bottom band looks like outlined caption text.

    A caption pixel is bright and within a couple of pixels of something dark (its
    outline). Pixels must also be horizontally centred: a watermark in a corner is
    bright and outlined too, but it is not a subtitle.
    """
    import numpy as np

    height, width = gray.shape
    band = gray[int(height * DETECT_BAND_Y[0]): int(height * DETECT_BAND_Y[1]),
                int(width * DETECT_BAND_X[0]): int(width * DETECT_BAND_X[1])]
    bright = band > 200
    dark = band < 70
    if bright.sum() < 12:
        return 0.0
    caption = bright & _dilate(dark, 2)
    if caption.sum() < 12:
        return 0.0
    centre = np.where(caption)[1].mean() / band.shape[1]
    if not 0.28 <= centre <= 0.72:
        return 0.0
    return float(caption.sum()) / max(1, band.size) * 100.0


def detect_burned_subtitles(video: Path, duration: float, ffmpeg: str,
                            samples: int = 12) -> dict:
    """Decide whether the footage already carries burned-in captions.

    Samples frames across the clip and measures the outlined-text signature in the
    bottom centre band. Measured on this project's own footage: a subtitled ad scores
    0.84 on average with 55% of frames above the per-frame threshold, an un-subtitled
    clip scores 0.00, and a clip whose only bottom text is a corner watermark scores
    0.15.
    """
    import numpy as np

    scores: list[float] = []
    span = max(0.5, float(duration or 0))
    for index in range(samples):
        seconds = span * (index + 0.5) / samples
        try:
            raw = subprocess.run(
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-ss", f"{seconds:.2f}",
                 "-i", str(video), "-frames:v", "1",
                 "-vf", f"scale={DETECT_FRAME_W}:{DETECT_FRAME_H}",
                 "-pix_fmt", "gray", "-f", "rawvideo", "-"],
                capture_output=True, check=True, **_SPAWN,
            ).stdout
        except Exception:                            # noqa: BLE001 - a bad seek is not a verdict
            continue
        if len(raw) < DETECT_FRAME_W * DETECT_FRAME_H:
            continue
        gray = np.frombuffer(raw[: DETECT_FRAME_W * DETECT_FRAME_H], dtype=np.uint8)
        scores.append(_caption_score(gray.reshape(DETECT_FRAME_H, DETECT_FRAME_W)))

    if not scores:
        return {"burned": None, "samples": 0, "mean": 0.0, "hits": 0, "reason": "无法取样"}
    arr = np.array(scores)
    hits = int((arr >= DETECT_HIT_SCORE).sum())
    mean = float(arr.mean())
    share = hits / len(scores)
    burned = bool(mean >= DETECT_MEAN_SCORE and share >= DETECT_HIT_SHARE)
    return {
        "burned": burned,
        "samples": len(scores),
        "mean": round(mean, 2),
        "hits": hits,
        "max": round(float(arr.max()), 2),
        "reason": f"{hits}/{len(scores)} 帧检到底部居中文字，均值 {mean:.2f}",
    }


DETECT_STEP = 0.1                 # seconds between caption samples
ALIGN_MAX_SHIFT = 2.0             # how far a global offset may move the cues
ALIGN_FINE_STEP = 0.02            # resolution of the offset search


def caption_presence(video: Path, duration: float, ffmpeg: str,
                     step: float = DETECT_STEP) -> list[tuple[float, float]]:
    """Caption-band energy over time: [(seconds, score), ...].

    Used as evidence for alignment, so the raw scores are kept rather than a
    yes/no verdict: a faint caption contributes a little, a clear one a lot.
    """
    import numpy as np

    out: list[tuple[float, float]] = []
    span = max(0.5, float(duration or 0))
    moment = 0.0
    while moment < span:
        try:
            raw = subprocess.run(
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-ss", f"{moment:.2f}",
                 "-i", str(video), "-frames:v", "1",
                 "-vf", f"scale={DETECT_FRAME_W}:{DETECT_FRAME_H}",
                 "-pix_fmt", "gray", "-f", "rawvideo", "-"],
                capture_output=True, check=True, **_SPAWN,
            ).stdout
        except Exception:                            # noqa: BLE001 - skip a bad seek
            moment += step
            continue
        if len(raw) >= DETECT_FRAME_W * DETECT_FRAME_H:
            gray = np.frombuffer(raw[: DETECT_FRAME_W * DETECT_FRAME_H], dtype=np.uint8)
            out.append((round(moment, 2), _caption_score(gray.reshape(DETECT_FRAME_H, DETECT_FRAME_W))))
        moment += step
    return out


def align_offset(cues: list[dict], presence: list[tuple[float, float]],
                 max_shift: float = ALIGN_MAX_SHIFT, step: float = ALIGN_FINE_STEP) -> float:
    """Global shift that best lines the cues up with the caption energy.

    Cross-correlating the two whole timelines is far more robust than matching cue N
    to caption N: a caption the detector misses costs a little overlap, it does not
    shift every later cue by one.
    """
    if not cues or not presence:
        return 0.0
    intervals = [(float(cue["start"]), float(cue["end"])) for cue in cues]
    best_shift, best_score = 0.0, -1.0
    shift = -max_shift
    while shift <= max_shift + 1e-9:
        score = 0.0
        for moment, energy in presence:
            if energy <= 0.05:
                continue
            wanted = moment - shift          # the cue time that should cover this frame
            for start, end in intervals:
                if start <= wanted <= end:
                    score += energy
                    break
        if score > best_score + 1e-9:
            best_score, best_shift = score, shift
        shift += step
    return round(best_shift, 2)


def used_share(cues: list[dict], presence: list[tuple[float, float]], shift: float) -> float:
    """How much of the visible caption energy the cues cover after the shift (0..1)."""
    intervals = [(float(cue["start"]) + shift, float(cue["end"]) + shift) for cue in cues]
    total = covered = 0.0
    for moment, energy in presence:
        if energy <= 0.05:
            continue
        total += energy
        for start, end in intervals:
            if start <= moment <= end:
                covered += energy
                break
    return round(covered / total, 3) if total else 0.0


CAPTION_ON_SCORE = 0.35           # a frame above this has a caption on it
CAPTION_MIN_RUN = 0.30            # shorter runs are scene noise, not a subtitle
CAPTION_MERGE_GAP = 0.25          # blips this close belong to one caption
SNAP_TOLERANCE = 0.40             # how far a cue edge may move to meet a caption edge


def caption_runs(presence: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Runs where a caption is on screen, with noise merged away."""
    runs: list[tuple[float, float]] = []
    current = None
    for moment, energy in presence:
        on = energy >= CAPTION_ON_SCORE
        if on and current is None:
            current = moment
        elif not on and current is not None:
            runs.append((current, moment))
            current = None
    if current is not None:
        runs.append((current, presence[-1][0]))

    # merge runs separated by a blink, then drop the very short ones
    merged: list[tuple[float, float]] = []
    for begin, finish in runs:
        if merged and begin - merged[-1][1] <= CAPTION_MERGE_GAP:
            merged[-1] = (merged[-1][0], finish)
        else:
            merged.append((begin, finish))
    return [run for run in merged if run[1] - run[0] >= CAPTION_MIN_RUN]


def snap_cues_to_captions(cues: list[dict], shift: float,
                          presence: list[tuple[float, float]],
                          tolerance: float = SNAP_TOLERANCE) -> list[dict]:
    """Shift the cues, then pull each edge onto a nearby caption edge."""
    runs = caption_runs(presence)
    edges = [value for run in runs for value in run]
    out = []
    for cue in cues:
        start = float(cue["start"]) + shift
        end = float(cue["end"]) + shift
        near_start = [edge for edge in edges if abs(edge - start) <= tolerance]
        near_end = [edge for edge in edges if abs(edge - end) <= tolerance]
        if near_start:
            start = min(near_start, key=lambda edge: abs(edge - start))
        if near_end:
            end = min(near_end, key=lambda edge: abs(edge - end))
        if end - start < 0.2:                        # never let a snap invert a cue
            start, end = float(cue["start"]) + shift, float(cue["end"]) + shift
        out.append({"start": round(start, 2), "end": round(end, 2),
                    "text": cue.get("text") or ""})
    return out


DEFAULT_STYLE: dict = {
    "size": 54,
    "bold": False,
    "color": "#FFFFFF",
    "outline_color": "#101010",
    "outline": 3,
    "position": "bottom",        # bottom | middle | top
    "margin_v": 64,
    "box": False,                # draw an opaque box behind the text (BorderStyle 3)
    "box_color": "#000000",
    "box_pad": 10,
    "box_alpha": 25,             # 0 opaque .. 100 fully transparent
    "bilingual": "auto",         # auto | on | off  (auto = on when the footage has no captions)
}

_ALIGNMENT = {"bottom": 2, "middle": 5, "top": 8}


def normalize_style(raw=None) -> dict:
    """Clamp a caller-supplied subtitle style into something libass accepts."""
    style = dict(DEFAULT_STYLE)
    if isinstance(raw, dict):
        style.update({key: value for key, value in raw.items() if key in DEFAULT_STYLE})

    def _int(name: str, low: int, high: int) -> int:
        try:
            return max(low, min(high, int(round(float(style[name])))))
        except (TypeError, ValueError):
            return DEFAULT_STYLE[name]

    style["size"] = _int("size", 16, 160)
    style["outline"] = _int("outline", 0, 8)
    style["margin_v"] = _int("margin_v", 0, 400)
    style["box_pad"] = _int("box_pad", 0, 30)
    style["box_alpha"] = _int("box_alpha", 0, 100)
    style["bold"] = bool(style["bold"])
    style["box"] = bool(style["box"])
    if style["bilingual"] not in ("auto", "on", "off"):
        style["bilingual"] = DEFAULT_STYLE["bilingual"]
    if style["position"] not in _ALIGNMENT:
        style["position"] = DEFAULT_STYLE["position"]
    for key in ("color", "outline_color", "box_color"):
        value = str(style.get(key) or "").strip()
        style[key] = ("#" + value.lstrip("#").upper()) if re.fullmatch(r"#?[0-9a-fA-F]{6}", value) else DEFAULT_STYLE[key]
    return style


def _ass_color(hex_color: str, alpha: int = 0) -> str:
    """#RRGGBB to &HAABBGGRR: libass stores colour as blue, green, red, then alpha."""
    value = hex_color.lstrip("#")
    a = max(0, min(255, int(round(255 * alpha / 100)))) if alpha else 0
    return f"&H{a:02X}{value[4:6]}{value[2:4]}{value[0:2]}".upper()


def build_ass(segments: list[dict], texts: list[str], path: Path, font: str,
              title: str | None = None, size: int | None = None,
              style: dict | None = None, sources: list[str] | None = None,
              bilingual: bool = False) -> Path:
    look = normalize_style(style)
    if size:
        look["size"] = int(size)
    alignment = _ALIGNMENT[look["position"]]
    margin_v = 0 if look["position"] == "middle" else look["margin_v"]
    bold = -1 if look["bold"] else 0

    if look["box"]:
        # BorderStyle 3 paints the box in the outline colour and uses Outline as its padding
        border, outline_width = 3, look["box_pad"]
        outline_colour = _ass_color(look["box_color"], alpha=look["box_alpha"])
    else:
        border, outline_width = 1, look["outline"]
        outline_colour = _ass_color(look["outline_color"])

    style_line = (
        f"Style: Sub,{font},{look['size']},{_ass_color(look['color'])},&H000000FF,"
        f"{outline_colour},&H80000000,{bold},0,0,0,100,100,0,0,"
        f"{border},{outline_width},1,{alignment},90,90,{margin_v},1"
    )

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
{style_line}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    lines = [header]
    for index, segment in enumerate(segments):
        text = texts[index] if index < len(texts) else ""
        text = re.sub(r"[\r\n]+", " ", text).strip()
        if not text:
            continue
        if bilingual and sources and index < len(sources):
            source = re.sub(r"[\r\n]+", " ", sources[index] or "").strip()
            if source and source != text:
                # original above, translation below, the original a little smaller
                small = max(24, int(look["size"] * 0.68))
                text = f"{{\\fs{small}}}{source}\\N{{\\fs{look['size']}}}{text}"
        start = _ass_time(segment["start"])
        end = _ass_time(max(segment["end"], segment["start"] + 0.8))
        lines.append(f"Dialogue: 0,{start},{end},Sub,,0,0,0,,{text}")

    if title:
        clean = re.sub(r"[\r\n]+", " ", title).strip()
        if clean:
            lines.append(
                f"Dialogue: 0,{_ass_time(0)},{_ass_time(2.4)},Sub,,0,0,0,,{{\\fs38}}{clean}"
            )

    path.write_text("\n".join(lines) + "\n", encoding="utf-8-sig")
    return path


def burn(video: Path, ass: Path, out: Path, ffmpeg: str, encoder: list[str]) -> Path:
    # ffmpeg's ass filter needs a path it can parse: run from the ass folder
    subprocess.run(
        [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(video.resolve()),
         "-vf", f"ass={ass.name}", *encoder, "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", "-c:a", "copy", str(out.resolve())],
        check=True, capture_output=True, cwd=str(ass.parent), **_SPAWN,
    )
    return out


def write_srt(segments: list[dict], texts: list[str], path: Path) -> Path:
    def stamp(seconds: float) -> str:
        seconds = max(0.0, float(seconds))
        hours = int(seconds // 3600)
        minutes = int((seconds % 3600) // 60)
        secs = int(seconds % 60)
        millis = int(round((seconds - int(seconds)) * 1000))
        return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"

    rows = []
    for index, segment in enumerate(segments, start=1):
        text = texts[index - 1] if index - 1 < len(texts) else ""
        if not text.strip():
            continue
        rows.append(f"{index}\n{stamp(segment['start'])} --> {stamp(segment['end'])}\n{text.strip()}\n")
    path.write_text("\n".join(rows), encoding="utf-8")
    return path