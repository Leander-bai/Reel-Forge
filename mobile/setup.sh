#!/bin/bash
set -e

echo "========================================="
echo "  CutFlow - Expo Mobile App Setup"
echo "========================================="
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "[1/6] Creating fresh Expo project..."
cd "$(dirname "$SCRIPT_DIR")"
rm -rf cutflow-app
npx create-expo-app@latest cutflow-app --template blank-typescript --no-install
cd cutflow-app

echo ""
echo "[2/6] Pinning to Expo SDK 54..."
node -e "
const pkg = require('./package.json');
pkg.dependencies['expo'] = '~54.0.0';
require('fs').writeFileSync('./package.json', JSON.stringify(pkg, null, 2));
"
npm install

echo ""
echo "[3/6] Fixing all package versions for SDK 54..."
npx expo install --fix

echo ""
echo "[4/6] Installing CutFlow dependencies..."
npx expo install expo-camera expo-av expo-file-system expo-image-picker expo-sharing
npm install @react-navigation/native @react-navigation/native-stack react-native-safe-area-context react-native-screens @tanstack/react-query
npx expo install --fix

echo ""
echo "[5/6] Copying CutFlow source files..."
rm -f App.tsx
cp "$SCRIPT_DIR/App.tsx" ./App.tsx
cp -r "$SCRIPT_DIR/src" ./src
cp "$SCRIPT_DIR/babel.config.js" ./babel.config.js
cp "$SCRIPT_DIR/tsconfig.json" ./tsconfig.json

cat > app.json << 'APPJSON'
{
  "expo": {
    "name": "CutFlow",
    "slug": "cutflow",
    "version": "1.0.0",
    "sdkVersion": "54.0.0",
    "orientation": "portrait",
    "icon": "./assets/icon.png",
    "userInterfaceStyle": "dark",
    "newArchEnabled": true,
    "splash": {
      "backgroundColor": "#000000"
    },
    "ios": {
      "supportsTablet": false,
      "bundleIdentifier": "com.cutflow.app",
      "infoPlist": {
        "NSCameraUsageDescription": "CutFlow needs access to your camera to record video shots for your project.",
        "NSMicrophoneUsageDescription": "CutFlow needs access to your microphone to record audio with video.",
        "NSPhotoLibraryUsageDescription": "CutFlow needs access to your photo library to import video clips."
      }
    },
    "android": {
      "adaptiveIcon": {
        "backgroundColor": "#000000"
      },
      "package": "com.cutflow.app",
      "permissions": ["CAMERA", "RECORD_AUDIO", "READ_EXTERNAL_STORAGE"]
    },
    "plugins": [
      [
        "expo-camera",
        {
          "cameraPermission": "CutFlow needs access to your camera to record video shots."
        }
      ]
    ]
  }
}
APPJSON

echo ""
echo "[6/6] Starting Expo dev server..."
echo ""
echo "========================================="
echo "  Scan the QR code below with your iPhone"
echo "  camera to open in Expo Go"
echo "========================================="
echo ""
npx expo start --tunnel
