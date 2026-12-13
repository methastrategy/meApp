param(
    [Parameter(Mandatory = $true)]
    [string] $SignedInstaller
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$source = Get-Item -LiteralPath $SignedInstaller
$thumbprint = $env:MECRAFT_SIGNING_THUMBPRINT
if ($thumbprint -notmatch '^[0-9A-Fa-f]{40}$' -or $thumbprint -match '^0{40}$') {
    throw 'Configure the verified SignPath publisher thumbprint.'
}
$signature = Get-AuthenticodeSignature -LiteralPath $source.FullName
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $thumbprint -or -not $signature.TimeStamperCertificate) {
    throw 'The installer must have a valid, timestamped Authenticode signature from the configured publisher.'
}
if (-not $env:TAURI_SIGNING_PRIVATE_KEY -or -not $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
    throw 'Configure the existing updater key and password.'
}

$version = (Get-Content -Raw -LiteralPath (Join-Path $repo 'package.json') | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$' -or $source.VersionInfo.ProductName -cne 'meApps' -or
    $source.VersionInfo.ProductVersion -notmatch ('^' + [regex]::Escape($version) + '(\.0)?$')) {
    throw 'The signed installer version or product does not match this Launcher build.'
}

$bundle = Join-Path $repo 'src-tauri/target/release/bundle/nsis'
$output = Join-Path $repo 'launcher-preview-artifacts'
$installerName = "meApps_${version}_x64-setup.exe"
$installer = Join-Path $bundle $installerName
$manifest = Join-Path $output 'stable.json'
$downloadUrl = "https://github.com/methastrategy/meApps/releases/download/launcher-v$version/$installerName"
$previousManifest = $env:MECRAFT_TEST_MANIFEST
$previousInstaller = $env:MECRAFT_TEST_INSTALLER

# Authenticode changes the bytes signed by the updater. Sign only the returned installer.
New-Item -ItemType Directory -Path $bundle -Force | Out-Null
New-Item -ItemType Directory -Path $output | Out-Null
Copy-Item -LiteralPath $source.FullName -Destination $installer
Push-Location $repo
try {
    node node_modules/@tauri-apps/cli/tauri.js signer sign --app-version $version $installer
    if ($LASTEXITCODE -ne 0) { throw 'Could not sign the installer with the updater key.' }
    # The production-compatible test binary expects channel stable. This file is only a preview artifact.
    node scripts/create-launcher-update-manifest.mjs $installer "$installer.sig" $downloadUrl $manifest stable
    if ($LASTEXITCODE -ne 0) { throw 'Could not create and verify the preview manifest.' }
    $env:MECRAFT_TEST_MANIFEST = $manifest
    $env:MECRAFT_TEST_INSTALLER = $installer
    cargo test --locked --manifest-path src-tauri/Cargo.toml --lib launcher_update::tests::downloads_and_verifies_signed_release_over_http -- --ignored
    if ($LASTEXITCODE -ne 0) { throw 'The Launcher rejected the signed installer or preview manifest.' }
    Copy-Item -LiteralPath $installer -Destination (Join-Path $output $installerName)
    Copy-Item -LiteralPath "$installer.sig" -Destination (Join-Path $output "$installerName.sig")
} finally {
    $env:MECRAFT_TEST_MANIFEST = $previousManifest
    $env:MECRAFT_TEST_INSTALLER = $previousInstaller
    Pop-Location
}
