#!/bin/sh
# Continues every bot with the turn history as extra input (runs/v2/p?.pt), next to controls that
# get the same extra training without it (runs/v2/c?.pt). "vs_rival" in the .out files is the share of
# rounds won against the current bots in runs/v1. About 25 minutes; uses the GPU and 56 threads.
cd "$(dirname "$0")" && mkdir -p runs/v2
run() {
    n=$1; name=$2; shift 2
    .venv/bin/python train.py --players "$n" --minutes "${MINUTES:-25}" --threads 7 --eval-every 150 \
        --start "runs/v1/p$n.pt" --rival "runs/v1/p$n.pt" --out "runs/v2/$name$n.pt" "$@" > "runs/v2/$name$n.out" 2>&1 &
}
for n in 2 3 4 5 6; do run $n p; done
for n in 2 4 6; do run $n c --no-history; done
wait
tail -qn 1 runs/v2/*.out
