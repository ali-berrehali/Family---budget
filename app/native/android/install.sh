#!/usr/bin/env bash
# Adds the app's own native code to the generated Capacitor Android project (run from app/android).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
J=app/src/main/java/com/familybudget/app
mkdir -p "$J"
cp "$HERE/SecureKeyPlugin.java" "$HERE/MainActivity.java" "$J/"
# Keystore keys need Android 6+.
sed -i 's/minSdkVersion = 22/minSdkVersion = 23/' variables.gradle
# No cloud/adb backups of app data (the encrypted data could not be read elsewhere anyway).
M=app/src/main/AndroidManifest.xml
sed -i 's/android:allowBackup="true"/android:allowBackup="false" android:fullBackupContent="false"/' $M
grep -q 'allowBackup="false"' $M
grep -n "minSdkVersion" variables.gradle
grep -c "registerPlugin(SecureKeyPlugin.class)" "$J/MainActivity.java"
