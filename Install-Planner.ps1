[CmdletBinding()]
param(
    [switch]$CheckOnly,
    [switch]$Yes,
    [switch]$NoLaunch
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$architecture = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
if ($architecture -ne 'AMD64') { throw 'This installer requires Windows on a 64-bit Intel or AMD PC.' }

$programFiles64 = if ($env:ProgramW6432) { $env:ProgramW6432 } else { $env:ProgramFiles }
$portablePowerShell = Join-Path $PSScriptRoot '.planner-runtime\PowerShell'
$portableVersion = '7.6.11'
$portableHash = '6BE9B24D7675E053209E4C7A388F01524D95C8EB083523B45EE40523D91A463A'
$palCalcFolder = Join-Path $PSScriptRoot 'PalCalc'
$palCalcFiles = @('PalCalc.UI.dll', 'PalCalc.Model.dll', 'PalCalc.SaveReader.dll', 'PalCalc.Solver.dll', 'libooz.dll')
$palCalcRevision = '+e83083f33d8cb03bcf23ccfc617a97f569af2883'
$palCalcArchive = 'PalCalc-NoBundle.zip'
$palCalcHash = '3B910495767CD66BD41BB2EAC5DCCBEA33D503A69F16FF76F2C21A83C201074C'
$webHeaders = @{ 'User-Agent' = 'Palworld-Breed-Path-Tool-Setup' }

function Find-Runtime($PreferredPath, $Command, [version]$MinimumVersion, [string[]]$Arguments) {
    $paths = @($PreferredPath) + @(Get-Command $Command -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object Source)
    # Windows PowerShell can raise a terminating error for redirected native stderr.
    $ErrorActionPreference = 'Continue'
    foreach ($path in ($paths | Select-Object -Unique)) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { continue }
        $output = & $path @Arguments 2>$null
        $versionText = [regex]::Match(($output -join "`n"), '(?m)^v?(\d+\.\d+\.\d+)')
        if ($LASTEXITCODE -eq 0 -and $versionText.Success) {
            $version = [version]$versionText.Groups[1].Value
            if ($version -ge $MinimumVersion) { return @{ Path = $path; Version = $version } }
        }
    }
}

function Test-PalCalcPackage($Folder) {
    foreach ($file in $palCalcFiles) {
        if (-not (Test-Path -LiteralPath (Join-Path $Folder $file) -PathType Leaf)) { return $false }
    }
    $version = (Get-Item -LiteralPath (Join-Path $Folder 'PalCalc.UI.dll')).VersionInfo.ProductVersion
    return $version -and $version.EndsWith($palCalcRevision, [StringComparison]::OrdinalIgnoreCase)
}

function Get-Prerequisites {
    $palCalc = Test-PalCalcPackage $palCalcFolder
    $powerShell = if ($palCalc) { & (Join-Path $PSScriptRoot 'Start-Planner.ps1') -FindEngine }
    $node = Find-Runtime (Join-Path $programFiles64 'nodejs\node.exe') 'node.exe' ([version]'20.0.0') @('--version')
    $runtime = $null
    $registry = [Microsoft.Win32.RegistryKey]::OpenBaseKey('LocalMachine', 'Registry64')
    try {
        $runtimeKey = $registry.OpenSubKey('SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64')
        if ($runtimeKey) {
            try { $runtime = if ($runtimeKey.GetValue('Installed', 0) -eq 1) { $runtimeKey.GetValue('Version', 'Installed') } }
            finally { $runtimeKey.Dispose() }
        }
    } finally { $registry.Dispose() }
    @{
        PowerShell = $powerShell
        Node = $node
        VcRuntime = $runtime
        PalCalc = $palCalc
    }
}

function Write-Prerequisite($Name, $Version) {
    if ($Version) { Write-Host "[Ready]   $Name - $Version" }
    else { Write-Host "[Missing] $Name" }
}

function Receive-Installer($Uri, $File) {
    Invoke-WebRequest -UseBasicParsing -Uri $Uri -Headers $webHeaders -OutFile $File -TimeoutSec 240
}

function Assert-FileHash($File, $ExpectedHash) {
    if ((Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -ne $ExpectedHash) {
        throw "The downloaded file did not match its published SHA-256 checksum: $(Split-Path -Leaf $File)."
    }
}

function Assert-MicrosoftSignature($File) {
    $signature = Get-AuthenticodeSignature -LiteralPath $File
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(?:^|,\s*)CN=Microsoft Corporation(?:,|$)') {
        throw "Windows could not verify the Microsoft signature on $(Split-Path -Leaf $File)."
    }
}

function Invoke-PackageInstaller($File, [switch]$Msi) {
    if ($Msi) {
        $program = Join-Path $env:SystemRoot 'System32\msiexec.exe'
        $arguments = '/i "{0}" /passive /norestart' -f $File
    } else {
        $program = $File
        $arguments = '/install /passive /norestart'
    }
    $process = Start-Process -FilePath $program -ArgumentList $arguments -Verb RunAs -PassThru -Wait
    if ($process.ExitCode -notin 0, 1641, 3010) {
        throw "$(Split-Path -Leaf $File) returned Windows installer code $($process.ExitCode)."
    }
    return $process.ExitCode -in 1641, 3010
}

$status = Get-Prerequisites
Write-Host 'Palworld Breed Path Tool setup'
Write-Host ''
if ($status.PalCalc) { Write-Prerequisite 'PalCalc-compatible engine' $status.PowerShell.Version }
else { Write-Host '[Pending] Planner engine check (after PalCalc setup)' }
Write-Prerequisite 'Node.js 20 or newer' $status.Node.Version
Write-Prerequisite 'Visual C++ Redistributable (x64)' $status.VcRuntime
Write-Prerequisite 'PalCalc' $(if ($status.PalCalc) { 'v1.23.2' })
$needsInstall = -not ($status.PowerShell -and $status.Node -and $status.VcRuntime -and $status.PalCalc)

if ($CheckOnly) {
    if ($needsInstall) { exit 1 }
    exit 0
}

if ($needsInstall) {
    if (-not $Yes) {
        Write-Host ''
        Write-Host 'Setup will download and install the missing items listed above.'
        if (-not $status.PowerShell) { Write-Host 'Setup can add a portable engine to this folder if needed.' }
        if (-not $status.Node -or -not $status.VcRuntime) { Write-Host 'Windows may ask for administrator approval for system installers.' }
        if ((Read-Host 'Continue? [y/N]') -notmatch '^\s*y(?:es)?\s*$') { exit 2 }
    }

    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $scratch = Join-Path $tempRoot ('PalworldPlannerSetup-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $scratch
    $restartNeeded = $false
    try {
        if (-not $status.Node) {
            Write-Host 'Downloading Node.js LTS...'
            $releases = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json' -Headers $webHeaders -TimeoutSec 45
            $release = $releases |
                Where-Object { $_.lts -and 'win-x64-msi' -in $_.files -and $_.version -match '^v\d+\.\d+\.\d+$' } |
                Select-Object -First 1
            if (-not $release) { throw 'The official 64-bit Node.js LTS installer could not be found.' }
            $name = "node-$($release.version)-x64.msi"
            $base = "https://nodejs.org/dist/$($release.version)"
            $checksums = (Invoke-WebRequest -UseBasicParsing -Uri "$base/SHASUMS256.txt" -Headers $webHeaders -TimeoutSec 45).Content
            if ($checksums -is [byte[]]) { $checksums = [Text.Encoding]::UTF8.GetString($checksums) }
            $checksumPattern = '(?im)^([a-f0-9]{64})[ \t]+\*?' + [regex]::Escape($name) + '\r?$'
            $checksum = [regex]::Match($checksums, $checksumPattern)
            if (-not $checksum.Success) { throw 'The published checksum for the Node.js installer could not be found.' }
            $file = Join-Path $scratch $name
            Receive-Installer "$base/$name" $file
            Assert-FileHash $file $checksum.Groups[1].Value
            $restartNeeded = (Invoke-PackageInstaller $file -Msi) -or $restartNeeded
        }

        if (-not $status.VcRuntime) {
            Write-Host 'Downloading the Visual C++ Redistributable from Microsoft...'
            $file = Join-Path $scratch 'vc_redist.x64.exe'
            Receive-Installer 'https://aka.ms/vc14/vc_redist.x64.exe' $file
            Assert-MicrosoftSignature $file
            $restartNeeded = (Invoke-PackageInstaller $file) -or $restartNeeded
        }

        if (-not $status.PalCalc) {
            $archive = Join-Path $PSScriptRoot $palCalcArchive
            if (-not (Test-Path -LiteralPath $archive -PathType Leaf) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $palCalcHash) {
                Write-Host 'Downloading PalCalc v1.23.2...'
                $archive = Join-Path $scratch $palCalcArchive
                Receive-Installer "https://github.com/tylercamp/palcalc/releases/download/v1.23.2/$palCalcArchive" $archive
            }
            Assert-FileHash $archive $palCalcHash
            $extracted = Join-Path $scratch 'PalCalc'
            Expand-Archive -LiteralPath $archive -DestinationPath $extracted
            if (-not (Test-PalCalcPackage $extracted)) { throw 'The extracted files do not match PalCalc v1.23.2.' }
            Write-Host 'Installing the PalCalc files in this tool folder...'
            $null = New-Item -ItemType Directory -Path $palCalcFolder -Force
            Get-ChildItem -LiteralPath $extracted -Force | ForEach-Object {
                Copy-Item -LiteralPath $_.FullName -Destination $palCalcFolder -Recurse -Force
            }
        }

        if (-not $status.PowerShell -and -not $restartNeeded -and -not (& (Join-Path $PSScriptRoot 'Start-Planner.ps1') -FindEngine)) {
            Write-Host "Downloading portable PowerShell $portableVersion from Microsoft..."
            $name = "PowerShell-$portableVersion-win-x64.zip"
            $file = Join-Path $scratch $name
            Receive-Installer "https://github.com/PowerShell/PowerShell/releases/download/v$portableVersion/$name" $file
            Assert-FileHash $file $portableHash
            $extractedPowerShell = Join-Path $scratch 'PowerShell'
            Expand-Archive -LiteralPath $file -DestinationPath $extractedPowerShell
            Write-Host 'Installing the portable planner engine in this tool folder...'
            $null = New-Item -ItemType Directory -Path $portablePowerShell -Force
            Get-ChildItem -LiteralPath $extractedPowerShell -Force | ForEach-Object {
                Copy-Item -LiteralPath $_.FullName -Destination $portablePowerShell -Recurse -Force
            }
            $null = New-Item -ItemType File -Path (Join-Path $portablePowerShell '.ready') -Force
        }
    } finally {
        if (Test-Path -LiteralPath $scratch -PathType Container) {
            $resolved = (Resolve-Path -LiteralPath $scratch).Path
            if ($resolved -eq $scratch -and [IO.Path]::GetDirectoryName($resolved) -eq $tempRoot -and
                [IO.Path]::GetFileName($resolved) -match '^PalworldPlannerSetup-[a-f0-9]{32}$') {
                Remove-Item -LiteralPath $resolved -Recurse -ErrorAction SilentlyContinue
            }
        }
    }

    if ($restartNeeded) {
        Write-Host 'Restart Windows to finish setup, then run setup again.'
        exit 1
    }
    $status = Get-Prerequisites
    if (-not ($status.PowerShell -and $status.Node -and $status.VcRuntime -and $status.PalCalc)) {
        throw 'Some prerequisites are still unavailable. Close this window and run setup again. See README.md for manual setup.'
    }
}

Write-Host ''
Write-Host 'Setup is complete.'
if (-not $NoLaunch) {
    $env:Path = (Split-Path -Parent $status.Node.Path) + ';' + $env:Path
    & $status.PowerShell.Path -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $PSScriptRoot 'Start-Planner.ps1') -RunWithEngine
    exit $LASTEXITCODE
}
exit 0
