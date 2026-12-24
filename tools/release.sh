#!/bin/bash
# Puts the committed game on the public page: npm run release. It builds, then pushes the result to the gh-pages branch.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then echo "Commit your changes first."; exit 1; fi
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then echo "Push main first, so the page matches the code."; exit 1; fi

commit="$(git rev-parse --short HEAD)"
remote="$(git remote get-url origin)"
name="$(git config user.name)"
email="$(git config user.email)"
npm run build

# The folder "squad" holds another game's page. It stays as it is.
page="$(mktemp -d)"
git clone -q --depth 1 --branch gh-pages "$remote" "$page"
find "$page" -mindepth 1 -maxdepth 1 ! -name .git ! -name squad -exec rm -rf {} +
cp -R dist/. "$page"
touch "$page/.nojekyll"
cd "$page"
git add -A
if git diff --cached --quiet; then echo "The page is already up to date."; exit 0; fi
git -c user.name="$name" -c user.email="$email" commit -qm "Build of $commit"
git push -q origin gh-pages
echo "Pushed. GitHub needs about a minute: https://hemstreet.github.io/sleigh-the-horde/"
