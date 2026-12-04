[CmdletBinding()]
param([string]$ProjectRoot = (Get-Location).Path)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path -LiteralPath $ProjectRoot).Path
Push-Location $root
try {
    $commands = @(
        @{ Label = "Prisma schema validation"; Command = "npx prisma validate" },
        @{ Label = "TypeScript"; Command = "npx tsc --noEmit" },
        @{ Label = "Automated tests"; Command = "npm test" },
        @{ Label = "ESLint"; Command = "npm run lint" },
        @{ Label = "Production build"; Command = "npm run build" }
    )
    foreach ($item in $commands) {
        Write-Host "`n--- $($item.Label) ---" -ForegroundColor Cyan
        Invoke-Expression $item.Command
        if ($LASTEXITCODE -ne 0) { throw "$($item.Label) failed with exit code $LASTEXITCODE" }
    }
    Write-Host "`nAll validation commands passed." -ForegroundColor Green
}
finally {
    Pop-Location
}
