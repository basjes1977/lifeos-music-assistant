#!/bin/sh
# Run the tests inside a clean checkout of LifeOS, because the tool imports helpers from the install around it.
# Nothing touches your own install.
#
#   sh scripts/test-in-lifeos.sh                 # default release below
#   LIFEOS_REF=<tag> sh scripts/test-in-lifeos.sh
#
# Needs: git, bun, tar and network access to github.com and the npm registry.
set -eu

LIFEOS_REF="${LIFEOS_REF:-v10.0.215.1}"
LIFEOS_REPO="${LIFEOS_REPO:-https://github.com/danielmiessler/LifeOS.git}"

here="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT INT TERM

echo "LifeOS $LIFEOS_REF"
git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$LIFEOS_REF" "$LIFEOS_REPO" "$work/lifeos"

root="$work/lifeos/LifeOS/install"
dest="$root/skills/MusicAssistant"
[ -f "$root/LIFEOS/TOOLS/Paths.ts" ] || { echo "no LIFEOS/TOOLS/Paths.ts in $LIFEOS_REF; layout changed" >&2; exit 1; }

mkdir -p "$dest"
(cd "$here" && tar --exclude=./.git -cf - .) | (cd "$dest" && tar -xf -)

# A throwaway HOME keeps the run away from any real LifeOS install on this machine.
export HOME="$work/home"
mkdir -p "$HOME"

(cd "$root" && bun install --silent)
cd "$root" && bun test ./skills/MusicAssistant
bun skills/MusicAssistant/Tools/MusicAssistant.ts --help >/dev/null
