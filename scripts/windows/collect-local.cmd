@echo off
rem Runs collectors that only work from this PC (domestic network).
rem Task Scheduler runs this hourly through collect-local.vbs (hidden window).
rem  - ITS road incidents: blocked from cloud IPs (Vercel, GitHub), so collected here.
rem  - UTIC (police city traffic): key is bound to this PC's IP, so collected here.
rem  - Disaster SMS / weather / earthquake etc. run every 10 min in collect-quick.cmd (2026-12-04);
rem    the GitHub 5-min schedule only fires a few times a day.
rem Keys come from the project's .env.local. Output: logs\collect-local.log
setlocal
set "PATH=C:\Program Files\nodejs;%PATH%"
cd /d "%~dp0..\.."
if not exist logs mkdir logs
echo ==== %date% %time% ==== >> logs\collect-local.log
call npm run collect -- its traffic --trigger=schedule >> logs\collect-local.log 2>&1
rem Road CCTV list (ITS cctvInfo) -> Supabase Storage; the script itself skips unless 110+ min old (about every 2 hours)
call npm run cctv >> logs\collect-local.log 2>&1
endlocal
