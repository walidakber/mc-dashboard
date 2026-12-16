<#
  mcdash - one-command deploy from Windows to a fresh Oracle Cloud Ubuntu VPS.

  Usage (from the mc-dashboard folder):
    .\deploy.ps1 -ServerIp 123.45.67.89
    .\deploy.ps1 -ServerIp 123.45.67.89 -Bedrock     # + Geyser/Floodgate (mobile players)
    .\deploy.ps1 -ServerIp 123.45.67.89 -NoPlugins   # Paper + dashboard only

  Or with the cmd wrapper (no ExecutionPolicy hassle):
    deploy.cmd -ServerIp 123.45.67.89 -Bedrock

  Requirements: Windows OpenSSH client (ssh/scp) + the private key whose .pub you added in Oracle.
  Default key: $HOME\.ssh\oracle_mc  (override with -KeyPath)
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$ServerIp,
  [string]$User = "ubuntu",
  [string]$KeyPath = (Join-Path $HOME ".ssh\oracle_mc"),
  [switch]$Bedrock,
  [switch]$NoPlugins,
  [int]$RamMb = 8192,
  [int]$MaxPlayers = 50,
  [int]$DashPort = 8080,
  [string]$ServerName = "BD Survival"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command ssh -ErrorAction SilentlyContinue) -or -not (Get-Command scp -ErrorAction SilentlyContinue)) {
  throw "OpenSSH client (ssh/scp) not found. Enable it in Windows: Settings -> Apps -> Optional Features -> OpenSSH Client."
}
if (-not (Test-Path -LiteralPath $KeyPath)) {
  throw "SSH private key not found: $KeyPath`nPass -KeyPath <path> (the key whose .pub you pasted into Oracle)."
}

$src = $PSScriptRoot
$target = "$User@$ServerIp"
$sshOpts = @("-i", $KeyPath, "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=30")

Write-Host "==> Testing SSH to $target ..." -ForegroundColor Cyan
& ssh @sshOpts $target "echo OK && uname -m && . /etc/os-release && echo `$PRETTY_NAME"
if ($LASTEXITCODE -ne 0) {
  throw "SSH failed. Check: public IP, TCP 22 open in the Oracle Security List, user '$User', and -KeyPath."
}

Write-Host "==> Uploading mc-dashboard to ~/mc-dashboard ..." -ForegroundColor Cyan
& ssh @sshOpts $target "rm -rf ~/mc-dashboard"
if ($LASTEXITCODE -ne 0) { throw "Could not prepare ~/mc-dashboard on the server." }
& scp @sshOpts -r -q $src "${target}:~/mc-dashboard"
if ($LASTEXITCODE -ne 0) { throw "Upload failed (scp)." }

$installPlugins = if ($NoPlugins) { 0 } else { 1 }
$enableBedrock = if ($Bedrock) { 1 } else { 0 }
$safeName = $ServerName.Replace("'", "'\''")
$envs = "RAM_MB=$RamMb MAX_PLAYERS=$MaxPlayers DASH_PORT=$DashPort INSTALL_PLUGINS=$installPlugins ENABLE_BEDROCK=$enableBedrock SERVER_NAME='$safeName'"

Write-Host "==> Running install.sh on the server (takes 4-6 minutes: Java, Paper, first boot, plugins, tuning) ..." -ForegroundColor Cyan
& ssh @sshOpts -t $target "cd ~/mc-dashboard && sudo env $envs bash install.sh"
if ($LASTEXITCODE -ne 0) { throw "install.sh failed - scroll up for the error." }

$dashUrl = if ($DashPort -eq 80) { "http://$ServerIp" } else { "http://${ServerIp}:$DashPort" }
Write-Host ""
Write-Host "=== Done! ===" -ForegroundColor Green
Write-Host "Dashboard : $dashUrl   (no login)"
Write-Host "Java MC   : ${ServerIp}:25565"
if ($Bedrock) {
  Write-Host "Bedrock   : ${ServerIp}:19132   (UDP - open UDP 19132 in the Oracle Security List)"
}
Write-Host ""
Write-Host "Still required in Oracle Console -> VCN -> Security List -> Ingress Rules:" -ForegroundColor Yellow
Write-Host "  TCP 25565 (0.0.0.0/0)"
Write-Host "  TCP $DashPort (0.0.0.0/0, ideally your own IP only)"
if ($Bedrock) { Write-Host "  UDP 19132 (0.0.0.0/0)" }
