@echo off
setlocal

cd /d "%~dp0"

for %%I in (.) do set "pjtname=%%~nxI"
set "choice="
echo ----------------------------------------------------
if "%~1"=="" (
    set /p choice="Select Command (1: Run-Dev,  2: Make-EXE,  3: Make-Setup,  4: Test): "
) else (
    set "choice=%~1"
)

set "version=unknown"
if exist "VERSION" set /p version=<"VERSION"
echo ***** %pjtname% version: %version% *****

if "%choice%"=="2" goto :make_exe
if "%choice%"=="3" goto :make_setup
if "%choice%"=="4" goto :run_test
goto :run_dev

:run_dev
echo ***** Run Tauri Dev *****
call npx tauri dev
exit /b %errorlevel%

:make_exe
echo ***** Make EXE (Release No-Bundle) *****
call npx tauri build --no-bundle
if errorlevel 1 exit /b %errorlevel%
echo ***** Output: src-tauri\target\release\mdview.exe *****
exit /b 0

:make_setup
echo ***** Make Setup Program (Release Bundle) *****
call npx tauri build
exit /b %errorlevel%

:run_test
echo ***** Run Frontend Build ^& Rust Tests *****
call npm run build
if errorlevel 1 exit /b %errorlevel%
cargo test --manifest-path src-tauri/Cargo.toml
exit /b %errorlevel%
