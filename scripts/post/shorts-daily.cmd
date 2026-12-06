@echo off
REM The daily poster. Scheduled by "Ink shorts daily" in Windows Task Scheduler.
REM
REM It changes into the project, runs the one-command uploader and appends
REM everything to a log, so a failed night is readable the next morning instead of
REM being invisible. Nothing here prompts: the token is already in .secrets\.
cd /d "%~dp0..\.."
echo. >> .tmp-shorts-daily.log
echo ==== %DATE% %TIME% ==== >> .tmp-shorts-daily.log
node scripts\post\youtube-once.mjs >> .tmp-shorts-daily.log 2>&1
echo exit %ERRORLEVEL% >> .tmp-shorts-daily.log
