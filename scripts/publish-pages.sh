#!/usr/bin/env bash
# Publikasikan hasil build yang baru dibuat oleh npm run deploy:pages.
set -eu
cd "$(dirname "$0")/.."
test -f dist/index.html
test -f dist/.nojekyll
git fetch origin refs/heads/gh-pages
parent=$(git rev-parse FETCH_HEAD)
# Indeks sementara agar file kerja dan staging area milik pengguna tetap utuh.
temp=$(mktemp -d)
trap 'rm -f "$temp/index"; rmdir "$temp"' EXIT
export GIT_INDEX_FILE="$temp/index"
git --work-tree="$PWD/dist" read-tree --empty
git --work-tree="$PWD/dist" add --all --force
tree=$(git write-tree)
if [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then
  echo "Tidak ada perubahan untuk dipublikasikan."
  exit 0
fi
commit=$(git commit-tree "$tree" -p "$parent" -m "Publikasikan PELITA dari $(git rev-parse --short HEAD)")
git push origin "$commit:refs/heads/gh-pages"
