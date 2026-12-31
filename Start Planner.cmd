@echo off
setlocal
where.exe pwsh.exe >nul 2>&1
if not errorlevel 1 (
    set "PLANNER_PWSH=pwsh.exe"
) else if exist "%ProgramFiles%\PowerShell\7\pwsh.exe" (
    set "PLANNER_PWSH=%ProgramFiles%\PowerShell\7\pwsh.exe"
) else (
    echo Install PowerShell 7.5 or newer using the link in README.md, then open this file again.
    pause
    exit /b 1
)
"%PLANNER_PWSH%" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Start-Planner.ps1"
set "PLANNER_EXIT=%ERRORLEVEL%"
if not "%PLANNER_EXIT%"=="0" pause
exit /b %PLANNER_EXIT%
