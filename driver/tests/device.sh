#!/usr/bin/env bash
# Called by the "Driver on a device" workflow with an emulator running.
set -euo pipefail
eval "$(supabase status -o env)"
export API_URL ANON_KEY SERVICE_ROLE_KEY
adb install -r driver/android/app/build/outputs/apk/release/app-release.apk
status=0
node driver/tests/device.mjs || status=$?
echo "--- app log"
adb logcat -d -v brief '*:S' ReactNativeJS:V AndroidRuntime:E Watchdog:W lowmemorykiller:I | tail -90
exit $status
