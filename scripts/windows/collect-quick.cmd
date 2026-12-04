@echo off
rem Every 10 minutes (Task Scheduler, through collect-quick.vbs): sources that change quickly.
rem Without this, data only refreshed when someone visited the site or once an hour (2026-12-04 review).
rem ITS / UTIC stay in the hourly collect-local.cmd (ITS has a 1,000 calls/month limit).
rem Keys come from the project's .env.local. Output: logs\collect-quick.log
setlocal
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0..\.."
if not exist logs mkdir logs
echo ==== %date% %time% ==== >> logs\collect-quick.log
call npm run collect -- disaster weather earthquake expressway flood dust air --trigger=schedule >> logs\collect-quick.log 2>&1
endlocal
