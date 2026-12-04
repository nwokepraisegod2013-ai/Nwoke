[CmdletBinding()]
param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$InstallSourceOnly
)

$ErrorActionPreference = "Stop"
$expectedBranch = "feature/product-ready-upgrade"
$expectedCommit = "852491c557a371c2f41e386f1aaefd5b37862dfd"

$root = (Resolve-Path -LiteralPath $ProjectRoot).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "package.json"))) {
    throw "This does not look like the Nwoke project root: $root"
}
$branch = (& git -C $root branch --show-current).Trim()
if ($LASTEXITCODE -ne 0 -or $branch -ne $expectedBranch) {
    throw "Expected branch '$expectedBranch'; found '$branch'. No files changed."
}
$head = (& git -C $root rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $head -ne $expectedCommit) {
    throw "Expected audited commit $expectedCommit; found $head. Re-audit before installing."
}

$packageRoot = Split-Path -Parent $PSScriptRoot
$sourceRoot = Join-Path $packageRoot "src"
$destinationRoot = Join-Path $root "src\lib\product-upgrade"
if (-not (Test-Path -LiteralPath $sourceRoot)) { throw "Package source directory is missing." }

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupRoot = Join-Path $root ".upgrade-staging\package-backups\$timestamp"
New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null

$filesToCopy = Get-ChildItem -LiteralPath (Join-Path $sourceRoot "lib\product-upgrade") -Recurse -File
foreach ($file in $filesToCopy) {
    $relative = $file.FullName.Substring((Join-Path $sourceRoot "lib\product-upgrade").Length).TrimStart("\")
    $target = Join-Path $destinationRoot $relative
    if (Test-Path -LiteralPath $target) {
        $backup = Join-Path $backupRoot $relative
        New-Item -ItemType Directory -Path (Split-Path -Parent $backup) -Force | Out-Null
        Copy-Item -LiteralPath $target -Destination $backup
    }
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $target -Force
}
Write-Host "Source package copied to $destinationRoot" -ForegroundColor Green
Write-Host "Backups (if any): $backupRoot" -ForegroundColor Cyan
Write-Host "No schema changes, migrations, environment files, or database operations were performed." -ForegroundColor Yellow
if (-not $InstallSourceOnly) {
    Write-Host "Next: follow integration/INTEGRATION_CHECKLIST.md. Schema changes are intentionally manual." -ForegroundColor Cyan
}
