$ErrorActionPreference = 'Stop'
$package = Join-Path $PSScriptRoot 'PalCalc'
$assemblyFile = Get-Item -LiteralPath (Join-Path $package 'PalCalc.UI.dll')
$destination = Join-Path $package 'portraits'
$stampPath = Join-Path $destination '.source'
$stamp = '{0}:{1}' -f $assemblyFile.Length, $assemblyFile.LastWriteTimeUtc.Ticks

if ((Test-Path -LiteralPath $stampPath) -and (Get-Content -LiteralPath $stampPath -Raw) -eq $stamp) {
    return
}

$assembly = [Reflection.Assembly]::LoadFrom($assemblyFile.FullName)
$resources = [Resources.ResourceReader]::new($assembly.GetManifestResourceStream('PalCalc.UI.g.resources'))
try {
    $null = [IO.Directory]::CreateDirectory($destination)
    $entries = $resources.GetEnumerator()
    while ($entries.MoveNext()) {
        if ($entries.Key -cmatch '^resources/pals/([a-z0-9_-]+\.png)$') {
            $portrait = $entries.Value
            $file = [IO.File]::Create((Join-Path $destination $Matches[1]))
            try { $portrait.CopyTo($file) }
            finally { $file.Dispose(); $portrait.Dispose() }
        }
    }
    [IO.File]::WriteAllText($stampPath, $stamp)
} finally {
    $resources.Dispose()
}
