<#
.SYNOPSIS
    Runs HappyMix locally against a pretend Discord with sample data (http://localhost:5190/preview).
.DESCRIPTION
    Uses the Preview environment: an in-process fake Discord server and PandaScore, its own database
    (src/HappyMix.Bot/data/preview.db) and no Discord sign-in. Nothing is sent to Discord or production.
    -Reset starts from fresh sample data; -NoBuild skips the build.
#>
param([switch]$Reset, [switch]$NoBuild, [int]$Port = 5190)

$ErrorActionPreference = 'Stop'
$bot = Join-Path (Split-Path $PSScriptRoot -Parent) 'src/HappyMix.Bot'
if ($Reset) { Remove-Item (Join-Path $bot 'data/preview.db*') -ErrorAction SilentlyContinue }
if (-not $NoBuild) {
    dotnet build $bot -c Debug
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

# Real tokens from the environment are never needed here; drop them so they can't reach this process.
Remove-Item Env:Discord__Token, Env:PandaScore__Token, Env:Dashboard__ClientSecret -ErrorAction SilentlyContinue
$env:DOTNET_ENVIRONMENT = 'Preview'
$env:ASPNETCORE_ENVIRONMENT = 'Preview'
$env:ASPNETCORE_URLS = "http://localhost:$Port"
# The sample admin (Oleh Kovalenko) is a bot owner, so the developer page can be tried.
$env:Dashboard__OwnerIds__0 = '900000000000000101'
Write-Host "HappyMix preview: http://localhost:$Port/preview"
Push-Location $bot
try { dotnet 'bin/Debug/net10.0/HappyMix.Bot.dll' } finally { Pop-Location }
