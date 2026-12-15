#!/usr/bin/env bash
set -euo pipefail

CONFIG_FILE="/etc/neverbe/pos-update.env"
GPG_PUBKEY_FILE="/etc/neverbe/pos-signing.pub.asc"
STATE_DIR="/var/lib/neverbe-pos"
COMMIT_FILE="$STATE_DIR/installed_commit"

DEFAULT_REPO="NEVERBE-LK/neverbe_pos"
DEFAULT_TAG="latest"
DEB_ASSET_NAME="neverbe-pos-latest-amd64.deb"
SHA_ASSET_NAME="neverbe-pos-latest-amd64.deb.sha256"
ASC_ASSET_NAME="neverbe-pos-latest-amd64.deb.asc"
COMMIT_ASSET_NAME="latest-commit.txt"

FORCE=0
SETUP_ONLY=0
CLI_REQUIRE_GPG=""
IMPORT_KEY_PATH=""
CLI_TOKEN=""
CLI_REPO=""
CLI_TAG=""

usage() {
  cat <<'EOF'
Usage: sudo neverbe-pos-update [options]

Downloads and installs the latest Linux .deb build of NEVERBE POS from the
private GitHub repository release tag (default: 'latest').

Options:
  --setup               Configure or update /etc/neverbe/pos-update.env
  --token <PAT>         Read-only GitHub token (Contents: Read) to use/save
  --import-key <path>   Install GPG public key to /etc/neverbe/pos-signing.pub.asc
  --require-gpg         Fail if GPG signature (.asc) or public key is missing
  --repo <owner/repo>   GitHub repo (default: NEVERBE-LK/neverbe_pos)
  --tag <tag>           Release tag (default: latest)
  --force               Reinstall even if already on the latest commit
  -h, --help            Show this help message
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --setup)
      SETUP_ONLY=1
      shift
      ;;
    --token)
      CLI_TOKEN="${2:-}"
      shift 2
      ;;
    --import-key)
      IMPORT_KEY_PATH="${2:-}"
      shift 2
      ;;
    --require-gpg)
      CLI_REQUIRE_GPG=1
      shift
      ;;
    --repo)
      CLI_REPO="${2:-}"
      shift 2
      ;;
    --tag)
      CLI_TAG="${2:-}"
      shift 2
      ;;
    --force)
      FORCE=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ "$(id -u)" -ne 0 ]; then
  echo "Error: run this command with sudo (e.g. sudo neverbe-pos-update)." >&2
  exit 1
fi

for bin in curl python3 apt-get sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Error: required tool '$bin' is missing." >&2
    exit 1
  fi
done

if [ -n "$IMPORT_KEY_PATH" ]; then
  if [ ! -f "$IMPORT_KEY_PATH" ]; then
    echo "Error: GPG public key file not found: $IMPORT_KEY_PATH" >&2
    exit 1
  fi
  if ! command -v gpg >/dev/null 2>&1; then
    echo "Error: 'gpg' is required to validate and import the signing key." >&2
    exit 1
  fi
  TEST_GNUPG="$(mktemp -d)"
  chmod 700 "$TEST_GNUPG"
  if ! GNUPGHOME="$TEST_GNUPG" gpg --batch --import "$IMPORT_KEY_PATH" >/dev/null 2>&1; then
    rm -rf "$TEST_GNUPG"
    echo "Error: '$IMPORT_KEY_PATH' is not a valid GPG public key." >&2
    exit 1
  fi
  rm -rf "$TEST_GNUPG"
  mkdir -p /etc/neverbe
  cp "$IMPORT_KEY_PATH" "$GPG_PUBKEY_FILE"
  chown root:root "$GPG_PUBKEY_FILE"
  chmod 644 "$GPG_PUBKEY_FILE"
  echo "Installed GPG signing public key to $GPG_PUBKEY_FILE."
  if [ "$SETUP_ONLY" -eq 0 ] && [ "$FORCE" -eq 0 ] && [ -z "$CLI_TOKEN" ]; then
    exit 0
  fi
fi

if [ -f "$CONFIG_FILE" ]; then
  chmod 600 "$CONFIG_FILE" || true
  # shellcheck disable=SC1090
  source "$CONFIG_FILE"
fi

GITHUB_REPO="${CLI_REPO:-${GITHUB_REPO:-$DEFAULT_REPO}}"
RELEASE_TAG="${CLI_TAG:-${RELEASE_TAG:-$DEFAULT_TAG}}"
GITHUB_TOKEN="${CLI_TOKEN:-${GITHUB_TOKEN:-}}"
REQUIRE_GPG_EFFECTIVE="${CLI_REQUIRE_GPG:-${REQUIRE_GPG:-0}}"

save_config() {
  mkdir -p /etc/neverbe
  chmod 755 /etc/neverbe
  umask 077
  cat > "$CONFIG_FILE" <<EOF
GITHUB_REPO="$GITHUB_REPO"
RELEASE_TAG="$RELEASE_TAG"
GITHUB_TOKEN="$GITHUB_TOKEN"
EOF
  chown root:root "$CONFIG_FILE"
  chmod 600 "$CONFIG_FILE"
  echo "Saved updater configuration to $CONFIG_FILE (mode 600)."
}

if [ "$SETUP_ONLY" -eq 1 ] || [ -z "$GITHUB_TOKEN" ]; then
  if [ -z "$GITHUB_TOKEN" ]; then
    if [ ! -t 0 ]; then
      echo "Error: GITHUB_TOKEN not found in $CONFIG_FILE. Run 'sudo neverbe-pos-update --setup' interactively or pass --token <PAT>." >&2
      exit 1
    fi
    printf 'Enter read-only GitHub PAT (Contents: Read) for %s: ' "$GITHUB_REPO"
    read -r -s GITHUB_TOKEN
    echo
  fi
  if [ -z "$GITHUB_TOKEN" ]; then
    echo "Error: token cannot be empty." >&2
    exit 1
  fi
  save_config
  if [ "$SETUP_ONLY" -eq 1 ]; then
    exit 0
  fi
elif [ -n "$CLI_TOKEN" ] || [ -n "$CLI_REPO" ] || [ -n "$CLI_TAG" ]; then
  save_config
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

RELEASE_JSON="$TMP_DIR/release.json"
API_URL="https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${RELEASE_TAG}"

echo "Checking latest build on ${GITHUB_REPO} (tag: ${RELEASE_TAG})..."
HTTP_CODE="$(curl -sS -L -o "$RELEASE_JSON" -w "%{http_code}" \
  -H "Authorization: Bearer ${GITHUB_TOKEN}" \
  -H "Accept: application/vnd.github+json" \
  -H "X-GitHub-Api-Version: 2022-11-28" \
  "$API_URL")"

if [ "$HTTP_CODE" != "200" ]; then
  echo "Error: GitHub API returned HTTP $HTTP_CODE for $API_URL" >&2
  python3 -c '
import json, sys
try:
    d = json.load(open(sys.argv[1]))
    if "message" in d:
        print("Message:", d["message"], file=sys.stderr)
except Exception:
    pass
' "$RELEASE_JSON" || true
  if [ "$HTTP_CODE" = "404" ]; then
    echo "Hint: Release tag '$RELEASE_TAG' does not exist yet on $GITHUB_REPO. Push 'main' or run the 'POS Linux Latest (.deb)' GitHub Actions workflow first." >&2
  fi
  exit 1
fi

read -r DEB_ASSET_ID SHA_ASSET_ID ASC_ASSET_ID COMMIT_ASSET_ID FALLBACK_SHA <<EOF
$(python3 -c '
import json, sys
data = json.load(open(sys.argv[1]))
assets = {a["name"]: str(a["id"]) for a in data.get("assets", [])}
print(
    assets.get(sys.argv[2], ""),
    assets.get(sys.argv[3], ""),
    assets.get(sys.argv[4], ""),
    assets.get(sys.argv[5], ""),
    data.get("target_commitish", "") or ""
)
' "$RELEASE_JSON" "$DEB_ASSET_NAME" "$SHA_ASSET_NAME" "$ASC_ASSET_NAME" "$COMMIT_ASSET_NAME")
EOF

if [ -z "$DEB_ASSET_ID" ]; then
  echo "Error: asset '$DEB_ASSET_NAME' not found on release '$RELEASE_TAG'." >&2
  exit 1
fi

download_asset() {
  local asset_id="$1"
  local dest="$2"
  curl -fsSL -L \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" \
    -H "Accept: application/octet-stream" \
    -H "X-GitHub-Api-Version: 2022-11-28" \
    "https://api.github.com/repos/${GITHUB_REPO}/releases/assets/${asset_id}" \
    -o "$dest"
}

REMOTE_SHA="$FALLBACK_SHA"
if [ -n "$COMMIT_ASSET_ID" ]; then
  download_asset "$COMMIT_ASSET_ID" "$TMP_DIR/latest-commit.txt"
  REMOTE_SHA="$(tr -d '[:space:]' < "$TMP_DIR/latest-commit.txt")"
fi

if [ "$FORCE" -ne 1 ] && [ -n "$REMOTE_SHA" ] && [ -f "$COMMIT_FILE" ]; then
  LOCAL_SHA="$(tr -d '[:space:]' < "$COMMIT_FILE")"
  if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
    echo "NEVERBE POS is already up to date (${LOCAL_SHA:0:12}). Pass --force to reinstall."
    exit 0
  fi
fi

echo "Downloading ${DEB_ASSET_NAME}..."
download_asset "$DEB_ASSET_ID" "$TMP_DIR/neverbe-pos.deb"

if [ -n "$SHA_ASSET_ID" ]; then
  download_asset "$SHA_ASSET_ID" "$TMP_DIR/neverbe-pos.deb.sha256"
  EXPECTED_HASH="$(awk '{print $1}' "$TMP_DIR/neverbe-pos.deb.sha256" | tr -d '[:space:]')"
  ACTUAL_HASH="$(sha256sum "$TMP_DIR/neverbe-pos.deb" | awk '{print $1}')"
  if [ -n "$EXPECTED_HASH" ] && [ "$EXPECTED_HASH" != "$ACTUAL_HASH" ]; then
    echo "Error: SHA-256 verification failed!" >&2
    echo "  Expected: $EXPECTED_HASH" >&2
    echo "  Actual:   $ACTUAL_HASH" >&2
    exit 1
  fi
  echo "SHA-256 verified (${ACTUAL_HASH:0:12})."
fi

if [ -f "$GPG_PUBKEY_FILE" ] || [ "$REQUIRE_GPG_EFFECTIVE" -eq 1 ]; then
  if [ ! -f "$GPG_PUBKEY_FILE" ]; then
    echo "Error: GPG verification required, but $GPG_PUBKEY_FILE does not exist. Import it via --import-key <file>." >&2
    exit 1
  fi
  if [ -z "$ASC_ASSET_ID" ]; then
    echo "Error: GPG signature asset '$ASC_ASSET_NAME' not found on release '$RELEASE_TAG'." >&2
    exit 1
  fi
  if ! command -v gpg >/dev/null 2>&1; then
    echo "Error: 'gpg' command not found. Install gnupg to verify signed .deb packages." >&2
    exit 1
  fi
  download_asset "$ASC_ASSET_ID" "$TMP_DIR/neverbe-pos.deb.asc"
  VERIFY_GNUPG="$TMP_DIR/gnupg"
  mkdir -p "$VERIFY_GNUPG"
  chmod 700 "$VERIFY_GNUPG"
  GNUPGHOME="$VERIFY_GNUPG" gpg --batch --import "$GPG_PUBKEY_FILE" >/dev/null 2>&1
  if ! GNUPGHOME="$VERIFY_GNUPG" gpg --batch --verify "$TMP_DIR/neverbe-pos.deb.asc" "$TMP_DIR/neverbe-pos.deb" >/dev/null 2>&1; then
    echo "Error: GPG signature verification FAILED for $DEB_ASSET_NAME!" >&2
    exit 1
  fi
  echo "GPG signature verified."
fi

echo "Installing NEVERBE POS package..."
DEBIAN_FRONTEND=noninteractive apt-get install -y --reinstall --allow-downgrades "$TMP_DIR/neverbe-pos.deb"

# Preserve config if an earlier bootstrap .deb owned /etc/neverbe/pos-update.env
# and the newly installed .deb did not bundle it.
if [ ! -f "$CONFIG_FILE" ] && [ -n "$GITHUB_TOKEN" ]; then
  save_config
fi

if [ -n "$REMOTE_SHA" ]; then
  mkdir -p "$STATE_DIR"
  printf '%s\n' "$REMOTE_SHA" > "$COMMIT_FILE"
fi

echo "Update installed successfully${REMOTE_SHA:+ (commit ${REMOTE_SHA:0:12})}."
if pgrep -x "neverbe-pos" >/dev/null 2>&1; then
  echo "Note: NEVERBE POS is currently running. Please restart the app to use the updated version."
fi
