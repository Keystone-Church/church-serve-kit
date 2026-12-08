@echo off
REM Starts the kids check-in label printer program. Put a shortcut to this file in the Startup folder (Win+R, shell:startup).
cd /d "%~dp0"
title Kids label printer
py -3.13 kids_print.py
pause
