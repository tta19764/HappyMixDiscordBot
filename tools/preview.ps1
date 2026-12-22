<#
.SYNOPSIS
    Runs HappyMix locally against a pretend Discord with sample data (http://localhost:5190/preview).
.DESCRIPTION
    Uses the Preview environment: an in-process fake Discord server and PandaScore, its own database
    (src/HappyMix.Bot/data/preview.db) and no Discord sign-in. Nothing is sent to Discord or production.
    The new dashboard (src/HappyMix.Web) is at /app when Node is installed; "npm run dev" there reloads it while you edit.
    -Reset starts from fresh sample data; -NoBuild skips the builds. -Database names another database next to it: the
    browser tests use their own, so they never touch yours.
#>
param([switch]$Reset, [switch]$NoBuild, [int]$Port = 5190, [string]$Database = 'preview')

$ErrorActionPreference = 'Stop'
$bot = Join-Path (Split-Path $PSScriptRoot -Parent) 'src/HappyMix.Bot'
if ($Reset) { Remove-Item (Join-Path $bot "data/$Database.db*") -ErrorAction SilentlyContinue }
if (-not $NoBuild) {
    dotnet build $bot -c Debug
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if (Get-Command npm -ErrorAction SilentlyContinue) {
        $web = Join-Path (Split-Path $PSScriptRoot -Parent) 'src/HappyMix.Web'
        if (-not (Test-Path (Join-Path $web 'node_modules'))) { npm --prefix $web ci --no-audit --no-fund }
        npm --prefix $web run build
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    }
    else { Write-Warning 'Node.js is not installed, so the new dashboard at /app is not built.' }
}

# Real tokens from the environment are never needed here; drop them so they can't reach this process.
Remove-Item Env:Discord__Token, Env:PandaScore__Token, Env:Dashboard__ClientSecret -ErrorAction SilentlyContinue
$env:DOTNET_ENVIRONMENT = 'Preview'
$env:ASPNETCORE_ENVIRONMENT = 'Preview'
$env:Storage__DatabasePath = "data/$Database.db"
$env:ASPNETCORE_URLS = "http://localhost:$Port"
# The sample admin (Oleh Kovalenko) is a bot owner, so the developer page can be tried.
$env:Dashboard__OwnerIds__0 = '900000000000000101'
Write-Host "HappyMix preview: http://localhost:$Port/preview"
Push-Location $bot
try { dotnet 'bin/Debug/net10.0/HappyMix.Bot.dll' } finally { Pop-Location }
