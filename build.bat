@echo off
rem Double-click to build the Firefox extension package into dist\
rem Pass "nopause" as the first argument to skip the final pause (for terminals/CI).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1"
set "BUILD_EXIT=%ERRORLEVEL%"
echo.
if not "%BUILD_EXIT%"=="0" echo Build FAILED with exit code %BUILD_EXIT%.
if /i not "%~1"=="nopause" pause
exit /b %BUILD_EXIT%
