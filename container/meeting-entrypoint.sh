#!/bin/sh
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export BOT_STATE_DIR=$(mktemp -d)
started=0
stop_requested=0
handle_term() {
	stop_requested=1
	if [ "$started" -eq 0 ]; then exit 143; fi
	: > "$BOT_STATE_DIR/stop-requested"
	if [ -f "$BOT_STATE_DIR/bot.pid" ]; then kill -TERM "$(cat "$BOT_STATE_DIR/bot.pid")" 2>/dev/null || true; fi
}
trap handle_term TERM
if ! node "$here/bot-profile.mjs" restore http://bot-profile.internal/ "$BOT_PROFILE_DIR"; then exit 1; fi
unset BOT_PROFILE_ENCRYPTION_KEY
if [ "$stop_requested" -ne 0 ]; then exit 143; fi
started=1
"$here/with-audio.sh" node "$here/bot-runner.mjs" run "$1" &
runner=$!
status=0
while kill -0 "$runner" 2>/dev/null && [ "$(cut -d' ' -f3 "/proc/$runner/stat" 2>/dev/null)" != "Z" ]; do
	sleep 1
done
wait "$runner" || status=$?
exit "$status"
