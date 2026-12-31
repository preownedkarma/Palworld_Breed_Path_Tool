@echo off
setlocal DisableDelayedExpansion
set "PSModulePath="
(
    "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Update-Planner.ps1" %*
    if errorlevel 1 (
        if "%~1"=="" pause
        exit /b 1
    )
    if "%~1"=="" pause
    exit /b 0
)
