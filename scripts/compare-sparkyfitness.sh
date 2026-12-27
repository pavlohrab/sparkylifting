#!/usr/bin/env bash
# Shows the difference between src/sparkyfitness/ and a commit of SparkyFitness.
# The lines of origin and the paths of the imports are left out, because we changed those.
# Exit code: 0 without a difference, 1 with one, 2 when it can't compare.
set -euo pipefail

stop() {
  echo "$1" >&2
  exit 2
}

[ $# -eq 1 ] || stop "Usage: scripts/compare-sparkyfitness.sh <commit of the branch sparkyfitness>"
cd "$(dirname "$0")/.."

git rev-parse --verify --quiet "refs/heads/sparkyfitness" > /dev/null || stop \
"This repo has no branch sparkyfitness. It holds the code of SparkyFitness and isn't part of our repo. To get it:
  git fetch https://github.com/CodeWithCJ/SparkyFitness.git main:sparkyfitness"
commit="$(git rev-parse --verify --quiet --end-of-options "$1^{commit}")" || stop \
"There is no commit $1 here. Fetch the branch sparkyfitness again, or check the commit."
git merge-base --is-ancestor "$commit" refs/heads/sparkyfitness || stop \
"The commit $1 is not on the branch sparkyfitness."

# The same change to the imports that our copies have: one folder, no file ending,
# and the types of the schemas that we didn't copy come from types.ts.
our_imports() {
  sed -E \
    -e "s#from '\.[^']*/([^'/]+)\.ts';#from './\1';#" \
    -e "s#from '\./(ExerciseEntries|WorkoutCoaching|WorkoutPresets)\.api\.zod';#from './types';#"
}

found=0
show() {
  diff -u --label "SparkyFitness $1" --label "$2" "$3" "$4" || {
    [ $? -eq 1 ] || stop "The comparison of $2 failed."
    found=1
  }
}

work="$(mktemp -d)"
trap 'rm -r -- "$work"' EXIT

for file in src/sparkyfitness/*.ts; do
  while read -r origin path; do
    if ! git cat-file -e "$commit:$path" 2> /dev/null; then
      echo "$file: SparkyFitness has no $path in $1"
      found=1
    elif [ "$file" = src/sparkyfitness/types.ts ]; then
      # These types are parts of larger files, so we show what changed there since we took them.
      git cat-file -e "$origin^{commit}" 2> /dev/null || stop "There is no commit $origin here, which $file comes from."
      git show "$origin:$path" > "$work/theirs"
      git show "$commit:$path" > "$work/new"
      show "$origin $path" "SparkyFitness $1 $path" "$work/theirs" "$work/new"
    else
      git show "$commit:$path" | our_imports > "$work/theirs"
      tail -n +3 "$file" > "$work/ours"
      show "$1 $path" "$file" "$work/theirs" "$work/ours"
    fi
  done < <(sed -nE 's#^// From SparkyFitness v[0-9.]+ \(([0-9a-f]+)\), (shared/.*)$#\1 \2#p' "$file")
done

[ "$found" -eq 0 ] && echo "No difference with $1."
exit "$found"
