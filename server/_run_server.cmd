@echo off
rem Start the NexAD render server and get out of the way.
rem
rem pythonw.exe is a GUI-subsystem binary: Windows attaches no console to it, so the
rem server cannot be killed by a console window closing (that used to abort it with
rem "forrtl: error (200): program aborting due to window-CLOSE event").
rem The server writes its own server/_server.log, so nothing is redirected here, and
rem `start /b` returns immediately: no cmd window is left on screen.
setlocal
set "NEXAD_QUIET=1"
set "NEXAD_LOG=1"
cd /d "%~dp0"
rem 额外的参数原样透传，例如 --cors http://host:3000 --token secret
start "" /b "%~dp0.venv\Scripts\pythonw.exe" "%~dp0app.py" --port 8124 %*
endlocal
exit /b 0