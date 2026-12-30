#!/bin/sh
# Plays one whole round of every take, four at a time. Logs go to shots/sweep/. Usage: scripts/sweep.sh [--phone] [lab ...]
cd "$(dirname "$0")/.." || exit 1
phone=""; [ "$1" = "--phone" ] && { phone="--phone"; shift; }
mkdir -p shots/sweep
for l in ${@:-dice stube plakat figuren turns drama klang regeln drumherum}; do for t in a b c; do echo "$l $t"; done; done |
    xargs -P 4 -L 1 sh -c 'node scripts/play.mjs $1 --take $2 '"$phone"' --max 150 --fast 8 --query "low&bots=2" > shots/sweep/$1-$2.log 2>&1; echo "$1-$2 $(tail -1 shots/sweep/$1-$2.log)"' _
