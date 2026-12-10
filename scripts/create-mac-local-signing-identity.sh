#!/usr/bin/env bash
# Creates a self-signed code-signing identity in the login keychain, once, for local macOS builds.
# macOS keys Accessibility and Screen Recording to an app's signature: an ad-hoc build gets a new
# one each time, so those grants stop applying after every rebuild. A fixed identity keeps them.
# Use it with VIEWCODE_MAC_LOCAL_SIGN_IDENTITY="ViewCode Local Signing" (build.sh sets it).
set -euo pipefail
name="${1:-ViewCode Local Signing}"
if security find-certificate -c "$name" >/dev/null 2>&1; then
  echo "\"$name\" already exists."
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat > "$work/cert.cnf" <<CNF
[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = $name
[ext]
basicConstraints = critical,CA:false
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
CNF
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -config "$work/cert.cnf" \
  -keyout "$work/key.pem" -out "$work/cert.pem" 2>/dev/null
pass=$(/usr/bin/openssl rand -hex 16)
/usr/bin/openssl pkcs12 -export -inkey "$work/key.pem" -in "$work/cert.pem" -name "$name" \
  -passout "pass:$pass" -out "$work/identity.p12"
security import "$work/identity.p12" -k "$HOME/Library/Keychains/login.keychain-db" \
  -P "$pass" -T /usr/bin/codesign >/dev/null
echo "Created \"$name\" in the login keychain."
