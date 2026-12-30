#!/bin/sh
# Contact sheet of one throw: sheet.sh <take> <die> <before> <me|0|1|2 = bot> <at,at,...> [shot.mjs flags]
cd "$(dirname "$0")/../.."
T=$1 D=$2 B=$3 W=$4 AT=$5; shift 5
if [ "$W" = me ]; then ID="'me'"; else ID="lab.d.view.value.players[$((W+1))].id"; fi
node scripts/shot.mjs dice --take $T --pose "{phase:'playing',turn:'me',total:$B}" --at $AT --out ${OUT:-dice-$T-$D-$B-$W} \
  --do "const id=$ID;const d=$D,b=$B,tot=d===3?b:b+d;if(id!=='me'){await lab.fire({type:'turn',id,from:'me',why:'next'});await lab.d.clock.wait(300)}
  lab.fire({type:'rolled',id,die:d,before:b,total:tot,counted:d!==3,bust:tot>15,seed:${SEED:-11},throw:{angle:${ANG:-.25},power:${POW:-.6},spin:${SPIN:-.4}}})" "$@" 2>&1 | grep -v 404
