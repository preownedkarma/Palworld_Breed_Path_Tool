@echo off
setlocal DisableDelayedExpansion
set "PSModulePath="
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Start-Planner.ps1" %*
set "PLANNER_EXIT=%ERRORLEVEL%"
if "%~1"=="" if not "%PLANNER_EXIT%"=="0" pause
exit /b %PLANNER_EXIT%
