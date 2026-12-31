@echo off
setlocal DisableDelayedExpansion
set "PLANNER_SETUP_FOLDER=%~dp0"
set "PLANNER_SETUP_POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
rem Let Windows PowerShell choose its own module paths if launched from PowerShell 7.
set "PSModulePath="

"%PLANNER_SETUP_POWERSHELL%" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -Command ^
    "$ErrorActionPreference = 'Stop';" ^
    "if ((Get-ExecutionPolicy) -in 'AllSigned', 'Restricted') { throw 'This PC requires signed scripts or blocks scripts. Ask your administrator about PowerShell policy.' };" ^
    "$files = 'Install-Planner.ps1', 'Start-Planner.ps1', 'Export-PalPortraits.ps1', 'Find-BreedingPath.ps1', 'Update-Planner.ps1';" ^
    "$blocked = foreach ($file in $files) { $path = Join-Path $env:PLANNER_SETUP_FOLDER $file; if (Get-Item -LiteralPath $path -Stream Zone.Identifier -ErrorAction SilentlyContinue) { $path } };" ^
    "if ($blocked) {" ^
    "    Write-Host 'Windows marked these planner scripts as internet downloads.';" ^
    "    Write-Host 'Continue only if you downloaded the ZIP from https://github.com/preownedkarma/Palworld_Breed_Path_Tool';" ^
    "    if ((Read-Host 'Unblock the planner scripts and continue? [y/N]') -notmatch '^\s*y(?:es)?\s*$') { exit 2 };" ^
    "    foreach ($path in $blocked) { Unblock-File -LiteralPath $path };" ^
    "}"
set "SETUP_EXIT=%ERRORLEVEL%"
if "%SETUP_EXIT%"=="2" exit /b 0
if not "%SETUP_EXIT%"=="0" goto :result

"%PLANNER_SETUP_POWERSHELL%" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0Install-Planner.ps1" %*
set "SETUP_EXIT=%ERRORLEVEL%"
:result
if "%SETUP_EXIT%"=="2" exit /b 0
if "%~1"=="" if not "%SETUP_EXIT%"=="0" pause
exit /b %SETUP_EXIT%
