param([ValidateRange(1024, 65535)] [int]$Port = 8765, [switch]$NoBrowser, [switch]$FindEngine, [switch]$RunWithEngine)

$ErrorActionPreference = 'Stop'
function Find-PlannerPowerShell {
    $programFiles64 = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
    $paths = @(
        (Get-Process -Id $PID).Path
        Join-Path $programFiles64 'PowerShell\7\pwsh.exe'
        Get-Command pwsh.exe,powershell.exe -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object Source
    )
    $portable = Join-Path $PSScriptRoot '.planner-runtime\PowerShell'
    if (Test-Path -LiteralPath (Join-Path $portable '.ready') -PathType Leaf) {
        $paths += Join-Path $portable 'pwsh.exe'
    }

    # Windows PowerShell can report redirected native stderr as a PowerShell error.
    $ErrorActionPreference = 'Continue'
    $probe = Join-Path $PSScriptRoot 'Find-BreedingPath.ps1'
    foreach ($path in ($paths | Select-Object -Unique)) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { continue }
        $version = & $path -NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File $probe -ProbeEngine 2>$null
        if ($LASTEXITCODE -eq 0 -and $version -is [string] -and $version -match '^\d+\.\d+(?:\.\d+){0,2}(?:-[\w.-]+)?$') {
            return @{ Path = $path; Version = $version }
        }
    }
}

if ($FindEngine) {
    Find-PlannerPowerShell
    return
}
if (-not $RunWithEngine) {
    $engine = Find-PlannerPowerShell
    if (-not $engine) { throw 'Open Install Planner.cmd to set up the planner engine.' }
    $arguments = @('-NoLogo', '-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File', $PSCommandPath, '-RunWithEngine', '-Port', $Port)
    if ($NoBrowser) { $arguments += '-NoBrowser' }
    & $engine.Path @arguments
    exit $LASTEXITCODE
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
