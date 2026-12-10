# Build the Firefox extension package (.xpi) into dist\.
# Works with Windows PowerShell 5.1 and PowerShell 7+.
# Usage: double-click build.bat, or run  powershell -File build.ps1
# Note: keep this file ASCII-only so it is read correctly on any Windows code page.
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

# Files that go into the package. Add new source files here (and in build.sh).
$required = @('manifest.json', 'shared.js', 'background.js', 'content.js', 'options.html', 'options.css', 'options.js', 'icon.png')
$optional = @('LICENSE')

foreach ($f in $required) {
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) {
        throw "Required file not found: $f"
    }
}
$files = @($required) + @($optional | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf })

$manifest = Get-Content -LiteralPath 'manifest.json' -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$manifest.version
if ([string]::IsNullOrWhiteSpace($version)) {
    throw 'Could not read "version" from manifest.json'
}

$outDir = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$base = "media-hash-blocker-$version"
$zipPath = Join-Path $outDir "$base.zip"
$xpiPath = Join-Path $outDir "$base.xpi"
Remove-Item -LiteralPath $zipPath, $xpiPath -Force -ErrorAction SilentlyContinue

# Compress-Archive only accepts the .zip extension, so build a .zip and rename it.
Compress-Archive -LiteralPath $files -DestinationPath $zipPath
Move-Item -LiteralPath $zipPath -Destination $xpiPath

# Sanity check: manifest.json at the archive root, and no backslashes in entry names.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($xpiPath)
try {
    $entries = @($archive.Entries | ForEach-Object { $_.FullName })
} finally {
    $archive.Dispose()
}
if ($entries -notcontains 'manifest.json') {
    throw 'manifest.json is not at the archive root'
}
if (@($entries | Where-Object { $_ -match '\\' }).Count -gt 0) {
    throw 'Archive entry names contain backslashes; Firefox would reject this package'
}

Write-Host "Built $xpiPath"
Write-Host 'Files:'
$files | ForEach-Object { Write-Host "  $_" }
