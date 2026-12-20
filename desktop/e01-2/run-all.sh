#!/bin/sh
# E01-2 desktop evidence run on a fresh Portal01-Preview profile (Linux/xvfb). Usage: sh run-all.sh
set -e
cd "$(dirname "$0")"
export LANG=C.UTF-8
rm -rf "$HOME/.config/Portal01-Preview" /tmp/e012-folder out/results.json out/supabase-requests.log
for phase in phase1 phase2 phase3 phase3b phase4; do
  timeout 400 xvfb-run -a -s "-screen 0 1920x1200x24" node $phase.cjs
done
