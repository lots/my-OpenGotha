@echo off
rem Portable launcher. Works from any drive letter: never hardcode paths.
setlocal
cd /d "%~dp0"

set "EXE=release\win64\my-OpenGotha.exe"
if exist "%EXE%" (
  start "" "%EXE%"
  exit /b 0
)

echo.
echo  my-OpenGotha portable build not found.
echo.
echo  Build it once on a development machine:
echo     npm install
echo     npm run package:win
echo.
echo  Then copy this whole webapp folder to the USB stick and run this file.
echo.
pause
