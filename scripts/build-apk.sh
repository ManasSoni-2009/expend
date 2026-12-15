#!/usr/bin/env bash
set -euo pipefail

export PREFIX="/data/user/0/com.agy/files/usr"
export JAVA_HOME="$PREFIX/lib/jvm/java-21-openjdk"
export PATH="$JAVA_HOME/bin:$PREFIX/bin:/data/user/0/com.agy/files/runtime/bin:$PATH"
export LD_LIBRARY_PATH="$PREFIX/lib"
export HOME="/data/user/0/com.agy/files"
export SSL_CERT_FILE="$PREFIX/etc/tls/cert.pem"

ROOT_DIR="/storage/emulated/0/CatchUP"
ANDROID_DIR="$ROOT_DIR/android"
DIST_DIR="$ROOT_DIR/dist"
OUT_APK_DIR="$ROOT_DIR/dist-apk"
BUILD_TMP="$PREFIX/tmp/expend-apk-build"
SDK_DIR="$PREFIX/opt/android-sdk"
ANDROID_JAR="$SDK_DIR/android-35/android.jar"

if [ ! -f "$DIST_DIR/index.html" ]; then
  echo "Web bundle missing in $DIST_DIR — build Vite first." >&2
  exit 1
fi

if [ ! -f "$ANDROID_JAR" ]; then
  echo "android.jar not found at $ANDROID_JAR" >&2
  exit 1
fi

mkdir -p "$ANDROID_DIR/app/src/main/assets/www" "$OUT_APK_DIR"
rm -rf "$ANDROID_DIR/app/src/main/assets/www"/*
cp -r "$DIST_DIR"/* "$ANDROID_DIR/app/src/main/assets/www/"

rm -rf "$BUILD_TMP"
mkdir -p "$BUILD_TMP/res-compiled" "$BUILD_TMP/gen" "$BUILD_TMP/classes" "$BUILD_TMP/dex"

echo "1/5 Compiling Android resources (aapt2)..."
aapt2 compile --dir "$ANDROID_DIR/app/src/main/res" -o "$BUILD_TMP/res.zip"

echo "2/5 Linking resources & assets (aapt2)..."
aapt2 link \
  -o "$BUILD_TMP/res.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ANDROID_DIR/app/src/main/AndroidManifest.xml" \
  -A "$ANDROID_DIR/app/src/main/assets" \
  --java "$BUILD_TMP/gen" \
  -R "$BUILD_TMP/res.zip" \
  --auto-add-overlay \
  --min-sdk-version 26 \
  --target-sdk-version 35

echo "3/5 Compiling MainActivity.java (javac)..."
javac --release 17 \
  -cp "$ANDROID_JAR" \
  -d "$BUILD_TMP/classes" \
  "$BUILD_TMP/gen/com/expend/app/R.java" \
  "$ANDROID_DIR/app/src/main/java/com/expend/app/MainActivity.java"

echo "4/5 Converting bytecode to DEX (d8)..."
d8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$BUILD_TMP/dex" \
  $(find "$BUILD_TMP/classes" -name '*.class')

echo "5/5 Packing R+ aligned APK & signing (apksigner)..."
python3 "$ROOT_DIR/scripts/pack_apk.py" "$BUILD_TMP/res.apk" "$BUILD_TMP/dex/classes.dex" "$BUILD_TMP/aligned.apk"

KEYSTORE="$HOME/.android/expend-release.jks"
mkdir -p "$HOME/.android"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass expendrelease123 \
    -keypass expendrelease123 \
    -alias expendkey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=expend App, O=expend, L=Local, C=IN"
fi

rm -f "$OUT_APK_DIR/Tab-release.apk"
apksigner sign \
  --ks "$KEYSTORE" \
  --ks-key-alias expendkey \
  --ks-pass pass:expendrelease123 \
  --key-pass pass:expendrelease123 \
  --out "$OUT_APK_DIR/expend-release.apk" \
  "$BUILD_TMP/aligned.apk"

apksigner verify --verbose "$OUT_APK_DIR/expend-release.apk"
ls -lh "$OUT_APK_DIR/expend-release.apk"
