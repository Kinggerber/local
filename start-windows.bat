@echo off
chcp 65001 >nul
rem Запуск Local на своём компьютере: двойной щелчок по этому файлу.
cd /d "%~dp0"

if not exist "docker-compose.local.yml" (
  echo.
  echo Рядом с этим файлом нет остальных файлов проекта.
  echo Скорее всего, он запущен прямо из zip-архива без распаковки.
  echo Щёлкните по prompt-battle.zip правой кнопкой, выберите "Извлечь все", распакуйте
  echo например в C:\prompt-battle и запустите start-windows.bat уже из распакованной папки.
  echo.
  pause
  exit /b 1
)

where docker >nul 2>&1
if errorlevel 1 (
  echo.
  echo Docker не найден. Установите Docker Desktop: https://www.docker.com/products/docker-desktop/
  echo После установки запустите Docker Desktop и снова откройте этот файл.
  echo.
  pause
  exit /b 1
)

docker info >nul 2>&1
if errorlevel 1 (
  echo.
  echo Docker Desktop не запущен.
  echo Откройте Docker Desktop, дождитесь внизу слева надписи "Engine running" и снова откройте этот файл.
  echo.
  pause
  exit /b 1
)

rem адрес компьютера в домашней сети: по нему близкие открывают Local с телефонов
set "LAN_IP="
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "$c = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1; if ($c) { $c.IPv4Address[0].IPAddress }"`) do set "LAN_IP=%%i"
set "PROFILE="
if defined LAN_IP (
  powershell -NoProfile -Command "if (Get-NetTCPConnection -State Listen -LocalPort 80,443 -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -ne 0 } | Where-Object { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName -notmatch 'docker|wslrelay|vpnkit' }) { exit 1 } else { exit 0 }"
  if errorlevel 1 (
    echo.
    echo Порты 80 или 443 заняты другой программой ^(IIS, Skype, другой веб-сервер^).
    echo Local запустится только на этом компьютере, без телефонов. Закройте ту программу, чтобы подключить близких.
    set "LAN_IP="
  ) else (
    set "PROFILE=--profile lan"
    set "LAN_URL=https://%LAN_IP%"
  )
)

echo.
echo Запускаю Local. Первый раз это займёт 3-10 минут.
echo Когда всё будет готово, браузер откроется сам: http://localhost:3000
echo Чтобы остановить сайт, закройте это окно или нажмите Ctrl+C.
if defined LAN_IP (
  echo.
  echo ===== Для близких в той же сети Wi-Fi =====
  echo На телефоне откройте:  http://%LAN_IP%
  echo Там инструкция: один раз установить сертификат, затем войти.
  echo Входы с телефонов вы подтверждаете здесь, в Local на этом компьютере.
  echo Если Windows спросит про доступ в сеть для Docker - нажмите "Разрешить" для частных сетей.
)
echo.

rem браузер открываем, когда сайт начнёт отвечать
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "do { Start-Sleep 3; try { $ok = (Invoke-WebRequest -UseBasicParsing http://localhost:3000/healthz -TimeoutSec 2).StatusCode -eq 200 } catch { $ok = $false } } until ($ok); Start-Process 'http://localhost:3000'"

docker compose -f docker-compose.local.yml %PROFILE% up --build

echo.
echo Сайт остановлен. Если выше есть ошибка, сделайте скриншот этого окна.
echo.
echo Если в ошибке есть "mirror.gcr.io" или "no such host": Docker Desktop берёт образы через зеркало,
echo которое в вашей сети недоступно. Откройте Docker Desktop - Settings - Docker Engine,
echo удалите строку "registry-mirrors" вместе со списком в скобках, нажмите "Apply and restart"
echo и снова запустите этот файл.
pause
