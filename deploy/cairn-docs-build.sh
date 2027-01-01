#!/bin/sh
# Rebuilds Cairn's MkDocs site whenever /src/docs or /src/mkdocs.yml changes.
# /src is /srv/cairn mounted read-only; output lands in /html/docs.
# A server address in the docs is always shown as cairn.example.com.
set -u
export NO_MKDOCS_2_WARNING=1
[ -x /venv/bin/python ] || python -m venv /venv
built=""
while :; do
  if [ -f /src/mkdocs.yml ] && [ -d /src/docs ]; then
    sig=$( (cat /src/mkdocs.yml /src/requirements-docs.txt /src/CHANGELOG.md 2>/dev/null; find /src/docs -type f -printf '%p:%T@:%s\n' 2>/dev/null | sort) | sha256sum | cut -d' ' -f1 )
    if [ "$sig" != "$built" ]; then
      rm -rf /tmp/work /tmp/site && mkdir -p /tmp/work \
        && cp -r /src/mkdocs.yml /src/docs /src/requirements-docs.txt /src/LICENSE /tmp/work/ \
        && { [ ! -f /src/CHANGELOG.md ] || cp /src/CHANGELOG.md /tmp/work/; } \
        && find /tmp/work -name '*.md' -exec sed -i 's/cairn\.[a-z]*\.com/cairn.example.com/g; s/[A-Z][a-z]* Team — cairn/Example Team — cairn/g' {} + \
        && /venv/bin/pip install -q -r /tmp/work/requirements-docs.txt \
        && (cd /tmp/work && /venv/bin/mkdocs build -q -d /tmp/site) \
        && rm -rf /html/docs.old \
        && { [ -d /html/docs ] && mv /html/docs /html/docs.old; mv /tmp/site /html/docs; } \
        && built="$sig" && echo "built cairn docs ($sig)" || echo "build failed ($sig)"
    fi
  fi
  sleep 60
done
