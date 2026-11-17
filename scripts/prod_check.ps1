# PowerShell диагностический скрипт проверки production-готовности
$ErrorActionPreference = "SilentlyContinue"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "         MESSENGER PRODUCTION HEALTH CHECK (PowerShell)   " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$failed = 0

function Check-Service {
    param([string]$name)
    $status = docker inspect -f '{{.State.Status}}' $name 2>$null
    $health = docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' $name 2>$null

    if ($status -eq "running") {
        if ($health -eq "healthy" -or $health -eq "none") {
            Write-Host ("  {0,-25} [RUNNING] (health: {1})" -f $name, $health) -ForegroundColor Green
        } else {
            Write-Host ("  {0,-25} [UNHEALTHY] (health: {1})" -f $name, $health) -ForegroundColor Red
            $script:failed = 1
        }
    } elseif ($status -eq "exited" -and $name -eq "messenger_migrations") {
        $exitCode = docker inspect -f '{{.State.ExitCode}}' $name 2>$null
        if ($exitCode -eq "0") {
            Write-Host ("  {0,-25} [COMPLETED] (migrations applied)" -f $name) -ForegroundColor Green
        } else {
            Write-Host ("  {0,-25} [FAILED] (exit code {1})" -f $name, $exitCode) -ForegroundColor Red
            $script:failed = 1
        }
    } else {
        Write-Host ("  {0,-25} [STOPPED / NOT FOUND] (status: {1})" -f $name, $status) -ForegroundColor Red
        $script:failed = 1
    }
}

Write-Host "`n[1/3] Проверка состояния Docker-контейнеров:" -ForegroundColor Yellow
Check-Service "messenger_db"
Check-Service "messenger_migrations"
Check-Service "messenger_backend"
Check-Service "messenger_frontend"
Check-Service "messenger_swagger"

Write-Host "`n[2/3] Проверка Healthcheck эндпоинта:" -ForegroundColor Yellow
try {
    $resp8080 = Invoke-RestMethod -Uri "http://localhost:8080/health" -TimeoutSec 5 -ErrorAction Stop
    if ($resp8080.status -eq "healthy") {
        Write-Host "  Backend Direct (port 8080):  OK -> $($resp8080 | ConvertTo-Json -Compress)" -ForegroundColor Green
    } else {
        Write-Host "  Backend Direct (port 8080):  UNHEALTHY -> $($resp8080 | ConvertTo-Json -Compress)" -ForegroundColor Red
        $failed = 1
    }
} catch {
    Write-Host "  Backend Direct (port 8080):  FAILED ($($_.Exception.Message))" -ForegroundColor Red
    $failed = 1
}

try {
    $respProxy = Invoke-RestMethod -Uri "http://localhost/api/health" -TimeoutSec 5 -ErrorAction Stop
    if ($respProxy.status -eq "healthy") {
        Write-Host "  Nginx Proxy (port 80 /api):  OK -> $($respProxy | ConvertTo-Json -Compress)" -ForegroundColor Green
    } else {
        Write-Host "  Nginx Proxy (port 80 /api):  UNHEALTHY -> $($respProxy | ConvertTo-Json -Compress)" -ForegroundColor Red
        $failed = 1
    }
} catch {
    Write-Host "  Nginx Proxy (port 80 /api):  FAILED ($($_.Exception.Message))" -ForegroundColor Yellow
}

Write-Host "`n[3/3] Проверка Web-портов:" -ForegroundColor Yellow
$ports = @(80, 443, 8080, 8081)
foreach ($p in $ports) {
    $tcp = Test-NetConnection -ComputerName "localhost" -Port $p -WarningAction SilentlyContinue
    if ($tcp.TcpTestSucceeded) {
        Write-Host ("  Port {0,-5}: OPEN" -f $p) -ForegroundColor Green
    } else {
        Write-Host ("  Port {0,-5}: CLOSED" -f $p) -ForegroundColor Yellow
    }
}

Write-Host "`n==========================================================" -ForegroundColor Cyan
if ($failed -eq 0) {
    Write-Host "  ИТОГ: ВСЕ СЕРВИСЫ ГОТОВЫ К ПРОМЫШЛЕННОЙ ЭКСПЛУАТАЦИИ! " -ForegroundColor Green
} else {
    Write-Host "  ИТОГ: ОБНАРУЖЕНЫ ОШИБКИ ИЛИ СЕРВИСЫ ЕЩЕ ЗАПУСКАЮТСЯ.   " -ForegroundColor Yellow
}
Write-Host "==========================================================" -ForegroundColor Cyan
