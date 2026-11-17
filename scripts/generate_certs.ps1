param (
    [string]$Domain = "localhost"
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$CertDir = Join-Path (Split-Path -Parent $ScriptDir) "certs"

if (-not (Test-Path $CertDir)) {
    New-Item -ItemType Directory -Path $CertDir | Out-Null
}

$KeyPath = Join-Path $CertDir "server.key"
$CrtPath = Join-Path $CertDir "server.crt"

Write-Host "Генерация SSL-сертификата для '$Domain' в $CertDir..."

openssl req -x509 -nodes -days 365 -newkey rsa:2048 `
  -keyout $KeyPath `
  -out $CrtPath `
  -subj "/C=RU/ST=Moscow/L=Moscow/O=Messenger/OU=Dev/CN=$Domain" `
  -addext "subjectAltName=DNS:$Domain,DNS:localhost,IP:127.0.0.1"

Write-Host "Сертификаты успешно созданы:"
Write-Host "  Ключ:        $KeyPath"
Write-Host "  Сертификат:  $CrtPath"
