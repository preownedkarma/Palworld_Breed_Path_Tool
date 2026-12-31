param([ValidateRange(1024, 65535)] [int]$Port = 8765, [switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Core' -or [Environment]::Version.Major -lt 9) {
    throw 'Install PowerShell 7.5 or newer and open Start Planner.cmd. See README.md.'
}
$node = (Get-Command node -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $node) { throw 'Install the Windows LTS installer from nodejs.org, then open Start Planner.cmd again.' }
$nodeVersion = & $node --version
if ($nodeVersion -notmatch '^v(\d+)\.' -or [int]$Matches[1] -lt 20) { throw 'Install Node.js 20 or later. Use the current LTS installer from nodejs.org.' }
$missingFiles = @('PalCalc.UI.dll', 'PalCalc.Model.dll', 'PalCalc.SaveReader.dll', 'PalCalc.Solver.dll') | Where-Object {
    -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot "PalCalc\$_") -PathType Leaf)
}
if ($missingFiles) { throw 'Extract PalCalc-NoBundle.zip into the PalCalc folder beside Start Planner.cmd. See the setup guide in README.md.' }
& (Join-Path $PSScriptRoot 'Export-PalPortraits.ps1')
$arguments = @((Join-Path $PSScriptRoot 'planner-server.mjs'), $Port, (Get-Process -Id $PID).Path)
if ($NoBrowser) { $arguments += '--no-browser' }
& $node @arguments
exit $LASTEXITCODE
