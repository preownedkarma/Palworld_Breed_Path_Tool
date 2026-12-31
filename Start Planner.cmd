@echo off
setlocal
set "PLANNER_PWSH=%ProgramFiles%\PowerShell\7\pwsh.exe"
if defined ProgramW6432 set "PLANNER_PWSH=%ProgramW6432%\PowerShell\7\pwsh.exe"
if exist "%PLANNER_PWSH%" (
    "%PLANNER_PWSH%" -NoLogo -NoProfile -NonInteractive -Command "if ([Environment]::Is64BitProcess -and [Environment]::Version.Major -ge 9) { exit 0 }; exit 1" >nul 2>&1
    if not errorlevel 1 goto :launch
)
set "PLANNER_PWSH=pwsh.exe"
where.exe "%PLANNER_PWSH%" >nul 2>&1
if errorlevel 1 (
    echo Open Install Planner.cmd to set up PowerShell 7.5 or newer.
    pause
    exit /b 1
)
:launch
"%PLANNER_PWSH%" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Start-Planner.ps1"
set "PLANNER_EXIT=%ERRORLEVEL%"
if not "%PLANNER_EXIT%"=="0" pause
exit /b %PLANNER_EXIT%
