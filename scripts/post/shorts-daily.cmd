@echo off
REM The daily poster. Scheduled by "Ink shorts daily" in Windows Task Scheduler.
REM
REM It changes into the project, makes the day's clips when they are missing,
REM runs the one-command uploader and appends everything to a log, so a failed
REM night is readable the next morning instead of being invisible. Nothing here
REM prompts: the token is already in .secrets\.
REM
REM The clip step used to be missing, so every night ended in ENOENT on
REM shorts\<date>\upload.csv and nothing was posted. The queue is cheap and
REM idempotent, so it runs only when today's folder has no upload.csv yet.
cd /d "%~dp0..\.."
echo. >> .tmp-shorts-daily.log
echo ==== %DATE% %TIME% ==== >> .tmp-shorts-daily.log
set TODAY=%DATE:~-4%-%DATE:~4,2%-%DATE:~7,2%
if not exist "shorts\%TODAY%\upload.csv" (
  echo making the clips for %TODAY% >> .tmp-shorts-daily.log
  call npx.cmd tsx scripts\shorts-queue.ts --count 12 >> .tmp-shorts-daily.log 2>&1
  echo queue exit %ERRORLEVEL% >> .tmp-shorts-daily.log
)
node scripts\post\youtube-once.mjs >> .tmp-shorts-daily.log 2>&1
echo exit %ERRORLEVEL% >> .tmp-shorts-daily.log
