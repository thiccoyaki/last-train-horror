@echo off
REM Makes Last Train's voices and sounds with your own ElevenLabs key. Asks before spending credits.
cd /d "%~dp0"
set "PY=%USERPROFILE%\Documents\Hydra LLC\GIT Repos\story-forge\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" make_audio.py
echo.
pause
