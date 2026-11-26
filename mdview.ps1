# ==============================================================
# mdview - Project-local Launch & Build Script (Rust + Tauri v2)
# ==============================================================
param(
    [string]$CommandChoice = ""
)

# 스크립트가 위치한 프로젝트 루트 디렉토리로 이동
Set-Location -Path $PSScriptRoot

$pjtname = Split-Path -Leaf $PWD
Write-Host "----------------------------------------------------"

if ([string]::IsNullOrWhiteSpace($CommandChoice)) {
    $choice = Read-Host "Select Command (1: Run-Dev,  2: Make-EXE,  3: Make-Setup,  4: Test)"
} else {
    $choice = $CommandChoice.Trim()
}

# VERSION 파일에서 앱 버전 추출
$version = if (Test-Path "VERSION") { (Get-Content -Path "VERSION" -Raw).Trim() } else { "unknown" }
Write-Host "***** $pjtname version: $version *****"

if ($choice -eq '2') {
    Write-Host "***** Make EXE (Release No-Bundle) *****"
    npx tauri build --no-bundle
    $code = $LASTEXITCODE
    if ($code -eq 0) {
        Write-Host "***** Output: src-tauri\target\release\mdview.exe *****"
    }
    exit $code
}

if ($choice -eq '3') {
    Write-Host "***** Make Setup Program (Release Bundle) *****"
    npx tauri build
    exit $LASTEXITCODE
}

if ($choice -eq '4') {
    Write-Host "***** Run Frontend Build & Rust Tests *****"
    npm run build
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
    cargo test --manifest-path src-tauri/Cargo.toml
    exit $LASTEXITCODE
}

# 기본 명령 (1 또는 미입력): Tauri 개발 모드 실행
Write-Host "***** Run Tauri Dev *****"
npx tauri dev
exit $LASTEXITCODE
