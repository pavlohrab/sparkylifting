#!/usr/bin/env bash
# Shows the difference between src/sparkyfitness/ and a commit of SparkyFitness.
# The lines of origin and the paths of the imports are left out, because we changed those.
# types.ts is not compared, because it holds single types of larger files. Check it by hand.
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
by_hand=()
show() {
  diff -u --label "SparkyFitness $1" --label "$2" "$3" "$4" || {
    [ $? -eq 1 ] || stop "The comparison of $2 failed."
    found=1
  }
}

work="$(mktemp -d)"
trap 'rm -r -- "$work"' EXIT

for file in src/sparkyfitness/*.ts; do
  while read -r path; do
    if ! git cat-file -e "$commit:$path" 2> /dev/null; then
      echo "$file: SparkyFitness has no $path in $1"
      found=1
    elif [ "$file" = src/sparkyfitness/types.ts ]; then
      # Single types out of larger files. A comparison of the files would not tell whether ours changed.
      by_hand+=("$path")
    else
      git show "$commit:$path" | our_imports > "$work/theirs"
      tail -n +3 "$file" > "$work/ours"
      show "$1 $path" "$file" "$work/theirs" "$work/ours"
    fi
  done < <(sed -nE 's#^// From SparkyFitness v[0-9.]+ \(([0-9a-f]+)\), (shared/.*)$#\2#p' "$file")
done

[ "$found" -eq 0 ] && echo "No difference with $1 in the copied files."
echo "src/sparkyfitness/types.ts is not compared. Check it by hand against these files of $1:"
printf '  %s\n' "${by_hand[@]}"
exit "$found"
