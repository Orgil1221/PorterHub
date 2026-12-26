#!/usr/bin/env bash
# Called by the "Driver dev app" workflow with an emulator running.
set -euo pipefail
adb install -r driver/android/app/build/outputs/apk/debug/app-debug.apk
status=0
node driver/tests/dev.mjs || status=$?
echo "--- app log"
adb logcat -d -v brief '*:S' ReactNativeJS:V AndroidRuntime:E | tail -40
exit $status
