@echo off
setlocal
pushd "%~dp0bytebay" || exit /b 1
call flutter pub get --enforce-lockfile
if errorlevel 1 goto failed
call flutter build apk --release --no-pub
if errorlevel 1 goto failed
set "APK=%CD%\build\app\outputs\flutter-apk\app-release.apk"
if not exist "%APK%" goto failed
echo Ready "%APK%"
start "" explorer.exe /select,"%APK%"
popd
exit /b 0
:failed
echo Build failed. Run flutter doctor to check Flutter and the Android SDK.
popd
pause
exit /b 1
