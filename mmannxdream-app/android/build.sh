#!/usr/bin/env bash
# Build MmannXdream-android.apk without Gradle: aapt2 (resources), javac + d8 (code), apksig (signing).
# Needs: JDK 17+, python3, zip, and in $TOOLS: aapt2, android.jar (platform 34), r8.jar, apksig.jar
# (download URLs in README.md). Signing key: $KEYSTORE (PKCS12), created on first run if missing.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; TOOLS="${TOOLS:?set TOOLS to the folder with the Android tools}"
OUT="$HERE/../dist-mobile"; B="$(mktemp -d)"; trap 'rm -rf "$B"' EXIT
KEYSTORE="${KEYSTORE:-$HERE/mmannxdream-release.p12}"; KSPASS="${KSPASS:-mmannxdream}"
mkdir -p "$OUT" "$B/compiled" "$B/gen" "$B/classes" "$B/assets"
cp -R "$HERE/../web" "$B/assets/web"
"$TOOLS/aapt2" compile --dir "$HERE/res" -o "$B/compiled/res.zip"
"$TOOLS/aapt2" link -o "$B/base.apk" -I "$TOOLS/android.jar" --manifest "$HERE/AndroidManifest.xml" \
  -A "$B/assets" --java "$B/gen" --min-sdk-version 24 --target-sdk-version 34 "$B/compiled/res.zip"
javac -nowarn -source 8 -target 8 -encoding UTF-8 -classpath "$TOOLS/android.jar" -d "$B/classes" \
  $(find "$HERE/src" "$B/gen" -name '*.java') 2>&1 | grep -v -E "bootstrap classpath|source value 8|target value 8|To suppress warnings|^[0-9]+ warnings?$|Picked up" || true
java -cp "$TOOLS/r8.jar" com.android.tools.r8.D8 --release --min-api 24 --lib "$TOOLS/android.jar" --output "$B" $(find "$B/classes" -name '*.class') 2>&1 | grep -v "Picked up" || true
(cd "$B" && zip -q base.apk classes.dex)
python3 "$HERE/tools/align.py" "$B/base.apk" "$B/aligned.apk"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 -storepass "$KSPASS" -keypass "$KSPASS" -alias mmannxdream \
    -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=MmannXdream" 2>&1 | grep -v "Picked up" || true
fi
javac -nowarn -cp "$TOOLS/apksig.jar" -d "$B/signer" "$HERE/tools/Sign.java" 2>&1 | grep -v "Picked up" || true
java -cp "$TOOLS/apksig.jar:$B/signer" Sign "$B/aligned.apk" "$OUT/MmannXdream-android.apk" "$KEYSTORE" "$KSPASS" mmannxdream 2>&1 | grep -v "Picked up"
echo "built $OUT/MmannXdream-android.apk ($(du -h "$OUT/MmannXdream-android.apk" | cut -f1))"
