@echo off
rem Start the NexAD "multilingual translate" server (static site + ASR/MT API).
rem Usage: server\start.cmd [port]
setlocal

set "HERE=%~dp0"
set "PORT=%~1"
if "%PORT%"=="" set "PORT=8124"

if not exist "%HERE%.venv\Scripts\python.exe" (
  echo [!] Missing virtualenv at "%HERE%.venv"
  echo     Create it once with:
  echo       python -m venv server\.venv
  echo       server\.venv\Scripts\python.exe -m pip install imageio-ffmpeg faster-whisper transformers sentencepiece zhconv
  exit /b 1
)

if not exist "%HERE%models\faster-whisper-large-v3-turbo" (
  echo [!] Models missing. Download them once:
  echo       server\.venv\Scripts\python.exe server\fetch_models.py asrbest
  echo       server\.venv\Scripts\python.exe server\fetch_models.py mtbig
  exit /b 1
)

echo Starting project "translate" on http://127.0.0.1:%PORT%/
"%HERE%.venv\Scripts\python.exe" "%HERE%app.py" --port %PORT%