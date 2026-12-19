#!/usr/bin/env bash
# ForgeSSH.app'i sabit bir (self-signed) kod imzalama sertifikasıyla imzalar ve isteğe bağlı DMG üretir.
#
# Neden: Ad-hoc imzada designated requirement her derlemede değişen cdhash'tir; macOS Yerel Ağ
# izni bu imzaya bağlı olduğundan her güncellemeden sonra izin sessizce geçersizleşir ve SSH
# bağlantıları "No route to host (os error 65)" ile düşer. Sabit sertifikayla requirement
# `certificate root = H"..."` (self-signed) olur ve sürümler arasında aynı kalır.
#
# Tauri'nin kendi imzalaması yalnızca güvenilir (find-identity -v) kimlikleri kabul ettiği için
# self-signed sertifikada başarısız olur; imzalama bu yüzden burada, codesign ile yapılır.
#
# Kullanım:
#   FORGESSH_MACOS_CERT_P12_BASE64=... FORGESSH_MACOS_CERT_PASSWORD=... \
#     scripts/macos-sign-and-dmg.sh <ForgeSSH.app> [çıktı.dmg]
set -euo pipefail

APP_PATH="${1:?Kullanım: $0 <ForgeSSH.app> [çıktı.dmg]}"
DMG_PATH="${2:-}"
IDENTITY="${FORGESSH_MACOS_SIGNING_IDENTITY:-ForgeSSH Self-Signed}"
: "${FORGESSH_MACOS_CERT_P12_BASE64:?FORGESSH_MACOS_CERT_P12_BASE64 tanımlı değil}"
: "${FORGESSH_MACOS_CERT_PASSWORD:?FORGESSH_MACOS_CERT_PASSWORD tanımlı değil}"

[ -d "$APP_PATH" ] || { echo "Uygulama bulunamadı: $APP_PATH" >&2; exit 1; }

WORK_DIR="$(mktemp -d)"
KEYCHAIN="$WORK_DIR/forgessh-sign.keychain-db"
KEYCHAIN_PW="$(openssl rand -hex 16)"

ORIGINAL_KEYCHAINS=()
while IFS= read -r kc; do
  kc="${kc#"${kc%%[![:space:]]*}"}"; kc="${kc%\"}"; kc="${kc#\"}"
  [ -n "$kc" ] && ORIGINAL_KEYCHAINS+=("$kc")
done < <(security list-keychains -d user)

cleanup() {
  # Arama listesini eski hâline getir, geçici keychain'i sil.
  if [ "${#ORIGINAL_KEYCHAINS[@]}" -gt 0 ]; then
    security list-keychains -d user -s "${ORIGINAL_KEYCHAINS[@]}" >/dev/null 2>&1 || true
  fi
  security delete-keychain "$KEYCHAIN" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

# Sertifikayı arama listesine eklenmeyen geçici bir keychain'e al; kullanıcının login keychain'i değişmez.
printf '%s' "$FORGESSH_MACOS_CERT_P12_BASE64" | base64 --decode > "$WORK_DIR/cert.p12"
security create-keychain -p "$KEYCHAIN_PW" "$KEYCHAIN"
security set-keychain-settings -lut 3600 "$KEYCHAIN"
security unlock-keychain -p "$KEYCHAIN_PW" "$KEYCHAIN"
security import "$WORK_DIR/cert.p12" -k "$KEYCHAIN" -P "$FORGESSH_MACOS_CERT_PASSWORD" -T /usr/bin/codesign >/dev/null
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PW" "$KEYCHAIN" >/dev/null
rm -f "$WORK_DIR/cert.p12"

# Bazı macOS sürümlerinde codesign kimliği yalnızca arama listesindeki keychain'lerde bulur.
security list-keychains -d user -s "$KEYCHAIN" "${ORIGINAL_KEYCHAINS[@]}"

# Self-signed kimlik "valid" listesinde çıkmaz (CSSMERR_TP_NOT_TRUSTED); "-v" olmadan aranır ve hash ile seçilir.
IDENTITY_HASH="$(security find-identity -p codesigning "$KEYCHAIN" \
  | awk -v name="\"$IDENTITY\"" 'index($0, name) && $2 ~ /^[0-9A-F]{40}$/ { print $2; exit }')"
if [ -z "$IDENTITY_HASH" ]; then
  echo "Keychain'de imzalama kimliği bulunamadı: $IDENTITY" >&2
  security find-identity -p codesigning "$KEYCHAIN" >&2 || true
  exit 1
fi

echo "İmzalanıyor: $APP_PATH ($IDENTITY, $IDENTITY_HASH)"
codesign --force --deep --timestamp=none --keychain "$KEYCHAIN" -s "$IDENTITY_HASH" "$APP_PATH"
codesign --verify --deep --strict "$APP_PATH"

REQUIREMENT="$(codesign -d -r- "$APP_PATH" 2>&1 | grep '^designated')"
echo "$REQUIREMENT"
case "$REQUIREMENT" in
  *"certificate leaf"*|*"certificate root"*) ;;
  *) echo "Beklenmeyen designated requirement (sertifikaya bağlı değil)." >&2; exit 1 ;;
esac

if [ -n "$DMG_PATH" ]; then
  STAGE="$WORK_DIR/dmg"
  mkdir -p "$STAGE"
  ditto "$APP_PATH" "$STAGE/$(basename "$APP_PATH")"
  ln -s /Applications "$STAGE/Applications"
  rm -f "$DMG_PATH"
  hdiutil create -volname "ForgeSSH" -srcfolder "$STAGE" -fs HFS+ -format UDZO -ov "$DMG_PATH" >/dev/null
  echo "DMG oluşturuldu: $DMG_PATH"
fi
