@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動《鳴蟲倖存者：夏夜大合奏》...
echo 啟動完成後請於瀏覽器開啟：http://localhost:3457
echo （關閉此視窗即可停止伺服器）
echo.
start "" "http://localhost:3457"
node --no-warnings server/index.js
pause
