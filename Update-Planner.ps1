[CmdletBinding()]
param([switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
$repo = 'preownedkarma/Palworld_Breed_Path_Tool'
$endpoint = "repos/$repo/zipball/main"
$rootFiles = @(
    'Export-PalPortraits.ps1', 'Find-BreedingPath.ps1', 'Install Planner.cmd',
    'Install-Planner.ps1', 'planner-server.mjs', 'README.md', 'Start Planner.cmd',
    'Start-Planner.ps1', 'Update Planner.cmd', 'Update-Planner.ps1'
)

function Get-PlannerArchive($Archive) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "https://api.github.com/$endpoint" -UserAgent 'Palworld-Breed-Path-Tool' -OutFile $Archive -TimeoutSec 45
        return
    } catch {
        if (-not $_.Exception.Response -or [int]$_.Exception.Response.StatusCode -ne 404) { throw }
    }

    $gh = (Get-Command gh.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if (-not $gh -and (Test-Path -LiteralPath "$env:ProgramFiles\GitHub CLI\gh.exe" -PathType Leaf)) {
        $gh = "$env:ProgramFiles\GitHub CLI\gh.exe"
    }
    if (-not $gh) {
        throw 'For the private repository, install GitHub CLI from https://cli.github.com/ and run this updater again.'
    }

    # Let GitHub CLI manage the credential. Never capture or display the token.
    $ErrorActionPreference = 'Continue'
    & $gh auth token --hostname github.com *> $null
    if ($LASTEXITCODE -ne 0) {
        if ($CheckOnly -or (Read-Host 'Sign in with your invited GitHub account now? [y/N]') -notmatch '^\s*y(?:es)?\s*$') {
            throw 'Sign in to GitHub CLI with an account that can open the planner repository, then try again.'
        }
        & $gh auth login --hostname github.com --web --git-protocol https
        if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in did not complete.' }
    }
    $ErrorActionPreference = 'Stop'

    $startInfo = [Diagnostics.ProcessStartInfo]::new($gh, "api --hostname github.com $endpoint")
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    $startInfo.RedirectStandardOutput = $true
    $startInfo.RedirectStandardError = $true
    $download = [Diagnostics.Process]::new()
    $download.StartInfo = $startInfo
    $destination = [IO.File]::Create($Archive)
    try {
        if (-not $download.Start()) { throw 'GitHub CLI could not be started.' }
        $copy = $download.StandardOutput.BaseStream.CopyToAsync($destination)
        $errors = $download.StandardError.ReadToEndAsync()
        if (-not $download.WaitForExit(60000)) {
            $download.Kill()
            $download.WaitForExit()
            throw 'The GitHub download timed out. Try again when your connection is available.'
        }
        $null = $copy.GetAwaiter().GetResult()
        $null = $errors.GetAwaiter().GetResult()
        if ($download.ExitCode -ne 0) {
            throw 'GitHub could not download the planner. Confirm the account signed in to GitHub CLI can open the private repository.'
        }
    } finally {
        $destination.Dispose()
        $download.Dispose()
    }
}

function Get-ChangedFiles($Source, $Checkout) {
    $files = @($rootFiles | Where-Object { Test-Path -LiteralPath (Join-Path $Source $_) -PathType Leaf })
    $required = 'Install-Planner.ps1', 'Start Planner.cmd', 'Start-Planner.ps1', 'Find-BreedingPath.ps1', 'planner-server.mjs', 'planner\index.html', 'planner\app.js', 'planner\style.css'
    foreach ($file in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $Source $file) -PathType Leaf)) { throw "Incomplete planner archive. Missing $file." }
    }
    $files += @(Get-ChildItem -LiteralPath (Join-Path $Source 'planner') -File -Recurse | Where-Object {
        $_.Extension -in '.html', '.css', '.js', '.mjs', '.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff', '.woff2'
    } | ForEach-Object { $_.FullName.Substring($Source.Length + 1) })
    foreach ($file in $files) {
        $local = Join-Path $Checkout $file
        if (Test-Path -LiteralPath $local -PathType Container) { throw "A folder is blocking this update: $file" }
        if (-not (Test-Path -LiteralPath $local -PathType Leaf) -or
            (Get-FileHash -LiteralPath $local).Hash -ne (Get-FileHash -LiteralPath (Join-Path $Source $file)).Hash) {
            $file
        }
    }
}

function Install-PlannerFiles($Files, $Source, $Backup, $Checkout) {
    $applied = [Collections.Generic.List[string]]::new()
    try {
        foreach ($file in $Files) {
            $local = Join-Path $Checkout $file
            $incoming = Join-Path $Source $file
            if (Test-Path -LiteralPath $local -PathType Leaf) {
                $original = Join-Path $Backup $file
                $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $original))
                [IO.File]::Replace($incoming, $local, $original)
            } else {
                $null = [IO.Directory]::CreateDirectory((Split-Path -Parent $local))
                [IO.File]::Move($incoming, $local)
            }
            $applied.Add($file)
        }
    } catch {
        $applied.Reverse()
        foreach ($file in $applied) {
            $local = Join-Path $Checkout $file
            $original = Join-Path $Backup $file
            if (Test-Path -LiteralPath $original -PathType Leaf) { [IO.File]::Replace($original, $local, [NullString]::Value) }
            else { Remove-Item -LiteralPath $local }
        }
        throw
    }
}

$mutex = [Threading.Mutex]::new($false, 'PalworldPlannerUpdate')
$locked = $false
$keepBackup = $false
$scratch = Join-Path $PSScriptRoot ('.planner-update-' + [guid]::NewGuid().ToString('N'))
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw 'Another planner update is already running. Close it and try again.' }
    $null = New-Item -ItemType Directory -Path $scratch
    $archive = Join-Path $scratch 'planner.zip'
    Write-Host 'Checking the planner repository on GitHub...'
    Get-PlannerArchive $archive
    $extracted = Join-Path $scratch 'extracted'
    Expand-Archive -LiteralPath $archive -DestinationPath $extracted
    $folders = @(Get-ChildItem -LiteralPath $extracted -Directory)
    if ($folders.Count -ne 1) { throw 'GitHub returned an unexpected planner archive.' }
    $source = $folders[0].FullName
    $changes = @(Get-ChangedFiles $source $PSScriptRoot)
    if (-not $changes.Count) {
        Write-Host 'This copy already matches GitHub.'
    } else {
        Write-Host 'GitHub has changes to these planner files:'
        $changes | ForEach-Object { Write-Host "  $_" }
    }
    if ($CheckOnly) { return }

    if ($changes.Count) {
        Write-Host 'Close your running planner window before applying the update.'
        if ((Read-Host 'Apply the update? [y/N]') -notmatch '^\s*y(?:es)?\s*$') { return }
    }
    try {
        $activityLock = [IO.File]::Open((Join-Path $PSScriptRoot '.planner-use.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    } catch [IO.IOException] {
        throw 'Setup could not get exclusive access to this planner folder. Close the planner console and try again.'
    }
    try {
        if ($changes.Count) {
            $backup = Join-Path $scratch 'original'
            $keepBackup = $true
            Install-PlannerFiles $changes $source $backup $PSScriptRoot
            $keepBackup = $false
            Write-Host 'Planner files updated.'
        }

        Write-Host 'Checking planner prerequisites...'
        $setup = Join-Path $PSScriptRoot 'Install-Planner.ps1'
        try { & $setup -NoLaunch } catch {
            Write-Host 'Prerequisite setup is incomplete. Open Update Planner.cmd again to retry.'
            throw
        }
        if ($LASTEXITCODE -eq 2) {
            Write-Host 'Prerequisite installation skipped. Open Update Planner.cmd again to finish setup.'
            exit 2
        }
        if ($LASTEXITCODE -ne 0) {
            throw 'Prerequisite setup is incomplete. Follow the setup message above and open Update Planner.cmd again.'
        }
    } finally { $activityLock.Dispose() }
    Write-Host 'The planner is ready. Open Start Planner.cmd to launch it.'
} finally {
    if (Test-Path -LiteralPath $scratch -PathType Container) {
        if ($keepBackup) { Write-Host "Update recovery files are in $scratch" }
        else {
            $resolved = (Resolve-Path -LiteralPath $scratch).Path
            if ($resolved -eq $scratch -and (Split-Path -Parent $resolved) -eq $PSScriptRoot -and
                (Split-Path -Leaf $resolved) -match '^\.planner-update-[a-f0-9]{32}$') {
                Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
    }
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
