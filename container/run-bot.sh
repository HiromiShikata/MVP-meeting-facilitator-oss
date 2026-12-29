#!/bin/sh
if [ -e "$BOT_STATE_DIR/stop-requested" ]; then exit 143; fi
printf '%s' "$$" > "$BOT_STATE_DIR/bot.pid"
exec node /app/bin/adapter/entry-points/cli/index.js "$@"
