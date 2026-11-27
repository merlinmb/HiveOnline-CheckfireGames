<#
.SYNOPSIS
  Build the BugSwarm web client and deploy it to homebridge.local as a static site.

.DESCRIPTION
  Builds dist/client locally (Vite), uploads it to <RemoteRoot>/html on the
  Docker host and (re)starts a small nginx container that serves it. The
  client talks to the CheckfireGames API directly; this container runs no
  API, database or mail server.

  This is the client after the switch to the CheckfireGames API. The old
  Node server keeps its own script, deploy.ps1, until cutover.

.PARAMETER Remote
  SSH destination. Defaults to pi@homebridge.local.

.PARAMETER Instance
  Container and Compose project name. Defaults to bugswarm-web.

.PARAMETER RemoteRoot
  Deployment folder on the host. Defaults to /home/pi/portainer_data/<Instance>.

.PARAMETER Port
  Host port. Defaults to 5173, which the reverse proxy for
  https://bugswarm.mgbeets.com forwards to.

.PARAMETER PublicUrl
  Where players open the site; checked after the deploy.
  Defaults to https://bugswarm.mgbeets.com.

.PARAMETER ApiBase
  VITE_API_BASE for the build. Without it, .env.local or the default
  (https://api.checkfiregames.com) applies.

.PARAMETER ClientId
  VITE_CLIENT_ID for the build: the client id the API owner registered for
  PublicUrl. Without it, .env.local applies.

.PARAMETER SkipBuild
  Upload the existing dist/client instead of building.

.PARAMETER SkipHealthCheck
  Do not check the site after the deploy.

.EXAMPLE
  .\deploy-web.ps1 -ClientId <id>
#>
[CmdletBinding()]
param(
  [string]$Remote = "pi@homebridge.local",
  [ValidatePattern('^[a-z0-9][a-z0-9_-]*$')]
  [string]$Instance = "bugswarm-web",
  [string]$RemoteRoot = "",
  [ValidateRange(1, 65535)]
  [int]$Port = 5173,
  [string]$PublicUrl = "https://bugswarm.mgbeets.com",
  [string]$ApiBase = "",
  [string]$ClientId = "",
  [switch]$SkipBuild,
  [switch]$SkipHealthCheck
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$projectRoot = $PSScriptRoot
if (-not $RemoteRoot) {
  $RemoteRoot = "/home/pi/portainer_data/$Instance"
}
$dist = Join-Path $projectRoot "dist/client"

foreach ($tool in @("ssh", "scp", "tar", "npm")) {
  if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
    throw "Required command '$tool' was not found in PATH."
  }
}

# Native tools write progress to stderr; under "Stop" Windows PowerShell
# would treat that as an error. Run them with "Continue" and check the exit code.
function Invoke-Native {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments
  )
  $previous = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    & $FilePath @Arguments 2>&1 | ForEach-Object { Write-Host "$_" }
    return $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $previous
  }
}

$archive = Join-Path $env:TEMP ("bugswarm-web-" + [guid]::NewGuid().ToString("N") + ".tar.gz")
$envFile = Join-Path $env:TEMP ("bugswarm-web-env-" + [guid]::NewGuid().ToString("N"))

try {
  if (-not $SkipBuild) {
    Write-Host "Building the client..." -ForegroundColor Cyan
    # Process variables take priority over .env.local in Vite.
    if ($ApiBase) { $env:VITE_API_BASE = $ApiBase }
    if ($ClientId) { $env:VITE_CLIENT_ID = $ClientId }
    Push-Location $projectRoot
    try {
      $exitCode = Invoke-Native npm @("run", "build:client")
    } finally {
      Pop-Location
    }
    if ($exitCode -ne 0) {
      throw "The client build failed (npm exited with $exitCode)."
    }
  }
  if (-not (Test-Path -LiteralPath (Join-Path $dist "index.html"))) {
    throw "$dist/index.html is missing. Build the client first."
  }
  $envLocal = Join-Path $projectRoot ".env.local"
  $idInFile = (Test-Path -LiteralPath $envLocal) -and (Select-String -LiteralPath $envLocal -Pattern '^VITE_CLIENT_ID=.+' -Quiet)
  if (-not $env:VITE_CLIENT_ID -and -not $idInFile) {
    Write-Warning "No VITE_CLIENT_ID was set: the API will not recognise this site until it is."
  }

  & tar -czf $archive -C $dist .
  if ($LASTEXITCODE -ne 0) {
    throw "Could not create the archive (tar exited with $LASTEXITCODE)."
  }

  Write-Host "Uploading to ${Remote}:$RemoteRoot ..." -ForegroundColor Cyan
  $exitCode = Invoke-Native ssh @($Remote, "set -euo pipefail; mkdir -p '$RemoteRoot'")
  if ($exitCode -ne 0) { throw "Could not prepare $RemoteRoot on $Remote." }

  Set-Content -LiteralPath $envFile -Value "COMPOSE_PROJECT_NAME=$Instance`nCONTAINER_NAME=$Instance`nWEB_PORT=$Port`n" -NoNewline -Encoding ascii
  foreach ($pair in @(
      @($archive, "/tmp/$Instance.tar.gz"),
      @((Join-Path $projectRoot "deploy/web/compose.yml"), "$RemoteRoot/docker-compose.yml"),
      @((Join-Path $projectRoot "deploy/web/nginx.conf"), "$RemoteRoot/nginx.conf"),
      @($envFile, "$RemoteRoot/.env"))) {
    $exitCode = Invoke-Native scp @("-q", $pair[0], "${Remote}:$($pair[1])")
    if ($exitCode -ne 0) { throw "Could not upload $($pair[0])." }
  }

  # Unpack beside the live folder, swap, then recreate the container so its
  # bind mount points at the new folder.
  Write-Host "Starting the container..." -ForegroundColor Cyan
  $remoteScript = @(
    "set -euo pipefail",
    "cd '$RemoteRoot'",
    "rm -rf html.new && mkdir html.new",
    "tar -xzf '/tmp/$Instance.tar.gz' -C html.new && rm -f '/tmp/$Instance.tar.gz'",
    "rm -rf html && mv html.new html",
    "if docker compose version >/dev/null 2>&1; then docker compose up -d --force-recreate --remove-orphans && docker compose ps; else docker-compose up -d --force-recreate --remove-orphans && docker-compose ps; fi"
  ) -join "; "
  $exitCode = Invoke-Native ssh @($Remote, $remoteScript)
  if ($exitCode -ne 0) { throw "Remote deployment failed. See the output above." }

  if (-not $SkipHealthCheck) {
    $hostUrl = "http://$(([uri]"ssh://$Remote").Host):$Port/"
    foreach ($url in @($hostUrl, "$PublicUrl/")) {
      $ok = $false
      for ($attempt = 1; $attempt -le 10 -and -not $ok; $attempt++) {
        try {
          $ok = (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 5).StatusCode -eq 200
        } catch {
          Start-Sleep -Seconds 2
        }
      }
      if ($ok) {
        Write-Host "  OK  $url" -ForegroundColor Green
      } else {
        Write-Warning "$url did not answer 200."
      }
    }
  }

  Write-Host ""
  Write-Host "BugSwarm web client deployed." -ForegroundColor Green
  Write-Host "  URL:   $PublicUrl"
  Write-Host "  Host:  ${Remote}:$RemoteRoot (port $Port)"
  Write-Host "  Logs:  ssh $Remote 'docker logs -f $Instance'"
}
finally {
  foreach ($file in @($archive, $envFile)) {
    if (Test-Path -LiteralPath $file) {
      Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
    }
  }
}
