param([ValidateRange(1024, 65535)] [int]$Port = 8765, [switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Core' -or [Environment]::Version.Major -lt 9 -or -not [Environment]::Is64BitProcess) {
    throw 'Open Install Planner.cmd to set up 64-bit PowerShell 7.5 or newer.'
}
$node = $null
$nodePaths = @(Join-Path $env:ProgramFiles 'nodejs\node.exe') + @(Get-Command node.exe -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object Source)
foreach ($path in ($nodePaths | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { continue }
    $nodeVersion = & $path --version 2>$null
    if ($LASTEXITCODE -eq 0 -and $nodeVersion -match '^v(\d+)\.' -and [int]$Matches[1] -ge 20) {
        $node = $path
        break
    }
}
if (-not $node) { throw 'Open Install Planner.cmd to set up Node.js.' }
$missingFiles = @('PalCalc.UI.dll', 'PalCalc.Model.dll', 'PalCalc.SaveReader.dll', 'PalCalc.Solver.dll', 'libooz.dll') | Where-Object {
    -not (Test-Path -LiteralPath (Join-Path $PSScriptRoot "PalCalc\$_") -PathType Leaf)
}
if ($missingFiles) { throw 'Open Install Planner.cmd to set up PalCalc.' }
try {
    $activityLock = [IO.File]::Open((Join-Path $PSScriptRoot '.planner-use.lock'), 'OpenOrCreate', 'Read', 'Read')
} catch [IO.IOException] {
    throw 'The planner folder is unavailable. Close any running update and try again.'
}
try {
    & (Join-Path $PSScriptRoot 'Export-PalPortraits.ps1')
    $arguments = @((Join-Path $PSScriptRoot 'planner-server.mjs'), $Port, (Get-Process -Id $PID).Path)
    if ($NoBrowser) { $arguments += '--no-browser' }
    & $node @arguments
    exit $LASTEXITCODE
} finally { $activityLock.Dispose() }
