# Makes the key that signs the Android app and saves it as the repository's secrets ANDROID_KEYSTORE and
# ANDROID_KEYSTORE_PASSWORD. Run it once. Android takes updates only with the same key, so it never replaces one.
# Needs keytool (from a JDK) and gh, signed in.
param(
    [string]$Folder = (Join-Path $HOME 'HappyMix app key'),
    # Only makes the files, for trying the script.
    [switch]$NoUpload
)

$ErrorActionPreference = 'Stop'
$key = Join-Path $Folder 'happymix.p12'
$passwordFile = Join-Path $Folder 'password.txt'

if (-not (Get-Command keytool -ErrorAction SilentlyContinue)) { throw 'keytool was not found. Install a JDK first.' }
if (Test-Path $key) { throw "There is a key already: $key. Nothing was changed." }
if (-not $NoUpload) {
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw 'gh (GitHub CLI) was not found.' }
    Set-Location $PSScriptRoot
    $secrets = gh secret list --json name --jq '.[].name'
    if ($LASTEXITCODE -ne 0) { throw 'gh could not read the repository. Run: gh auth login' }
    if ($secrets -contains 'ANDROID_KEYSTORE') { throw 'The repository has a key already. Nothing was changed.' }
}

$bytes = New-Object byte[] 32
$random = [Security.Cryptography.RandomNumberGenerator]::Create()
$random.GetBytes($bytes)
$random.Dispose()
$password = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()

New-Item -ItemType Directory -Force $Folder | Out-Null
# Through the environment, so that the password isn't in the list of running programs.
$env:HAPPYMIX_KEY_PASSWORD = $password
try {
    # keytool writes its progress as errors, which must not stop the script.
    $ErrorActionPreference = 'Continue'
    & keytool -genkeypair -storetype PKCS12 -keystore $key -alias happymix -keyalg RSA -keysize 4096 -validity 12000 `
        -dname 'CN=HappyMix' -storepass:env HAPPYMIX_KEY_PASSWORD 2>&1 | Out-Null
    $made = $LASTEXITCODE -eq 0 -and (Test-Path $key)
}
finally {
    $ErrorActionPreference = 'Stop'
    Remove-Item Env:HAPPYMIX_KEY_PASSWORD
}
if (-not $made) { throw 'keytool could not make the key.' }
[IO.File]::WriteAllText($passwordFile, $password)

if (-not $NoUpload) {
    $password | gh secret set ANDROID_KEYSTORE_PASSWORD
    if ($LASTEXITCODE -ne 0) { throw "The password was not saved on GitHub. The key is in $Folder." }
    [Convert]::ToBase64String([IO.File]::ReadAllBytes($key)) | gh secret set ANDROID_KEYSTORE
    if ($LASTEXITCODE -ne 0) { throw "The key was not saved on GitHub. It is in $Folder." }
    Write-Host 'Saved on GitHub. The next APK is signed with it.'
}
Write-Host "Keep a copy of this folder somewhere safe, like a password manager or a USB stick: $Folder"
Write-Host 'If it is lost, members have to uninstall the app before they can install a new version. Never share or commit it.'
