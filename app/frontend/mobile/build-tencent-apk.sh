#!/usr/bin/env bash
set -euo pipefail

mobile_dir="$(cd "$(dirname "$0")" && pwd)"
credentials_file="/home/jiang/.config/chronoflow/android-upload.env"

if [[ ! -r "$credentials_file" ]]; then
  echo "Android signing credentials are missing: $credentials_file" >&2
  exit 1
fi

set -a
source "$credentials_file"
set +a

export ANDROID_HOME="${ANDROID_HOME:-/home/jiang/.android-sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"

if [[ ! -f "$CHRONOFLOW_ANDROID_KEYSTORE" ]]; then
  echo "Android upload keystore is missing: $CHRONOFLOW_ANDROID_KEYSTORE" >&2
  exit 1
fi

production_env_file="$mobile_dir/.env.production"
if [[ -z "${EXPO_PUBLIC_API_URL:-}" && -f "$production_env_file" ]]; then
  EXPO_PUBLIC_API_URL="$(sed -n 's/^EXPO_PUBLIC_API_URL=//p' "$production_env_file" | head -n 1)"
fi
EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://chronocloud.top:18443}"
if [[ "${EXPO_PUBLIC_API_URL:-}" != https://* ]]; then
  echo "Release build blocked: set EXPO_PUBLIC_API_URL to the verified HTTPS API endpoint first." >&2
  exit 1
fi
if [[ -z "${EXPO_PUBLIC_APP_FILING_NUMBER:-}" && -f "$production_env_file" ]]; then
  EXPO_PUBLIC_APP_FILING_NUMBER="$(sed -n 's/^EXPO_PUBLIC_APP_FILING_NUMBER=//p' "$production_env_file" | head -n 1)"
fi
if [[ -z "${EXPO_PUBLIC_APP_FILING_NUMBER:-}" ]]; then
  echo "Release build blocked: set the verified MIIT App filing number before packaging." >&2
  exit 1
fi
export EXPO_PUBLIC_APP_FILING_NUMBER
export EXPO_PUBLIC_API_URL
api_health_result="$(curl --noproxy '*' -sS --max-time 10 -o /dev/null -w '%{http_code} %{content_type}' "${EXPO_PUBLIC_API_URL%/}/health")" || {
  echo "Release build blocked: the configured HTTPS API health endpoint is unreachable." >&2
  exit 1
}
if [[ "$api_health_result" != 200\ application/json* ]]; then
  echo "Release build blocked: the configured HTTPS endpoint did not return the API health response." >&2
  exit 1
fi

cd "$mobile_dir"
export CHRONOFLOW_STORE_BUILD=1
npx expo prebuild --platform android
cd "$mobile_dir/android"
./gradlew assembleRelease
printf '\nAPK: %s\n' "$mobile_dir/android/app/build/outputs/apk/release/app-release.apk"
