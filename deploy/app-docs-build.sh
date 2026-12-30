#!/bin/sh
# Follow the latest published release so the site describes what people have.
# Set APP to techat, onq, rapport or datum. Nginx serves /html/docs as /docs/.
set -u
export NO_MKDOCS_2_WARNING=1 GIT_TERMINAL_PROMPT=0
case "${APP:-}" in
  techat|onq|rapport|datum) ;;
  *) echo "Set APP to techat, onq, rapport or datum." >&2; exit 1 ;;
esac
REPO=https://github.com/Lipford-Dutch/$APP

latest_release() {
  python - "$REPO" <<'PY'
import re
import sys
from http.client import HTTPException
from urllib.request import urlopen

repo = sys.argv[1]
try:
    with urlopen(repo + "/releases/latest", timeout=30) as response:
        url = response.geturl()
except (OSError, HTTPException, ValueError):
    sys.exit("Could not reach GitHub for the latest release.")
prefix = repo + "/releases/tag/"
tag = url.removeprefix(prefix)
if not url.startswith(prefix) or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
    sys.exit("GitHub did not return a release tag.")
print(tag)
PY
}

checkout_release() {
  git init -q /src && git -C /src -c http.lowSpeedLimit=1 -c http.lowSpeedTime=60 \
    fetch -q --depth=1 --no-tags "$REPO.git" "refs/tags/$tag" \
    && git -C /src checkout -q --detach --force FETCH_HEAD
}

build() {
  requirements=/src/requirements-docs.txt
  [ -f "$requirements" ] || requirements=/src/docs/requirements.txt
  { [ -x /venv/bin/python ] || python -m venv /venv; } \
    && /venv/bin/python -m pip install -q -r "$requirements" \
    && rm -rf /html/docs.next \
    && (cd /src && /venv/bin/mkdocs build -q -d /html/docs.next) \
    && test -s /html/docs.next/index.html \
    && echo "$release" > /html/docs.next/.release
}

# Build beside the old site. On Linux, exchange the two directories in one
# operation so even a failed switch leaves the last good site in place.
publish() {
  python - <<'PY'
import ctypes
import os
import sys

new, old = b"/html/docs.next", b"/html/docs"
try:
    if os.path.exists(old):
        libc = ctypes.CDLL(None, use_errno=True)
        # AT_FDCWD, RENAME_EXCHANGE (Linux renameat2).
        if libc.renameat2(-100, new, -100, old, 2) != 0:
            raise OSError(ctypes.get_errno())
    else:
        os.rename(new, old)
except (AttributeError, OSError):
    sys.exit("Could not publish the new docs.")
PY
}

refresh() {
  tag=$(latest_release) || return 1
  release="$APP $tag"
  if [ -f /html/docs/index.html ] && [ "$(cat /html/docs/.release 2>/dev/null)" = "$release" ]; then
    return 0
  fi

  if ! command -v git >/dev/null; then
    if ! (apt-get update -qq && apt-get install -y -qq git >/dev/null); then
      echo "Could not install git."; return 1
    fi
  fi
  if ! checkout_release; then
    echo "Could not fetch or check out $release."
    return 1
  fi
  if ! build; then
    echo "Docs build failed for $release."
    return 1
  fi
  publish || return 1
  echo "built $release"
}

while :; do
  refresh
  sleep 300
done
