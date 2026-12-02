#!/bin/bash
set -euo pipefail
export DEVELOPER_DIR=/Applications/Xcode_26.5.app/Contents/Developer
out="$RUNNER_TEMP/ios-glass"
app="$RUNNER_TEMP/GlassProbe.app"
mkdir -p "$out/native" "$app"
xcodebuild -version
xcrun simctl list runtimes
xcrun simctl list devicetypes --json > "$out/device-types.json"
dtype=$(python3 - "$out/device-types.json" <<'PY'
import json,sys
types=json.load(open(sys.argv[1]))['devicetypes']
print(next(t['identifier'] for t in reversed(types) if 'iPad Pro' in t['name'] and '13-inch' in t['name']))
PY
)
udid=$(xcrun simctl create GlassProbe "$dtype" com.apple.CoreSimulator.SimRuntime.iOS-26-5)
echo "iPad: $dtype ($udid)"
xcrun simctl boot "$udid" &
boot_pid=$!
export SIMULATOR_DEVICE="$udid"
src=scripts/ios-glass
python3 - "$app/Info.plist" <<'PY'
import plistlib,sys
data=dict(CFBundleExecutable="GlassProbe",CFBundleIdentifier="dev.redheadesign.GlassReference",CFBundleName="GlassProbe",
          CFBundlePackageType="APPL",CFBundleInfoDictionaryVersion="6.0",CFBundleShortVersionString="1.0",CFBundleVersion="1",
          MinimumOSVersion="26.0",CFBundleSupportedPlatforms=["iPhoneSimulator"],UIDeviceFamily=[2],
          UILaunchScreen={},UIRequiresFullScreen=True,UISupportedInterfaceOrientations=["UIInterfaceOrientationPortrait"],
          UIApplicationSceneManifest={"UIApplicationSupportsMultipleScenes":False,"UISceneConfigurations":{}})
with open(sys.argv[1],"wb") as file: plistlib.dump(data,file)
PY
cp "$src/bare.png" "$app/"
date -u '+Compile probe %T UTC'
xcrun --sdk iphonesimulator swiftc -parse-as-library -swift-version 5 -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" -target "$(uname -m)-apple-ios26.0-simulator" -module-name GlassProbe "$src/Probe.swift" -o "$app/GlassProbe"
codesign --force --sign - "$app"
python3 -m venv "$RUNNER_TEMP/probe-tools"
"$RUNNER_TEMP/probe-tools/bin/pip" -q install Pillow
wait "$boot_pid"
date -u '+Await first boot %T UTC'
xcrun simctl bootstatus "$udid" -b
xcrun simctl ui "$udid" appearance dark
xcrun simctl install "$udid" "$app"
id=dev.redheadesign.GlassReference
data=$(xcrun simctl get_app_container "$udid" "$id" data)
for mode in bare clear clear-nested regular regular-nested; do
    xcrun simctl launch --terminate-running-process "$udid" "$id" "$mode"
    for ((i=0;i<55;i++)); do
        if test -f "$data/Documents/$mode.json"; then break; fi
        sleep 1
    done
    xcrun simctl io "$udid" screenshot "$out/native/$mode.png"
    test -f "$data/Documents/$mode.json"
    cp "$data/Documents/$mode.json" "$out/native/"
    cat "$out/native/$mode.json"
done
"$RUNNER_TEMP/probe-tools/bin/python" "$src/normalize.py" "$out" "$src/bare.png"
