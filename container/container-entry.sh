#!/bin/sh
# The image ENTRYPOINT. The runtime either replaces this ENTRYPOINT with the
# start command, or appends the start command after it. The start command is
# `/usr/bin/dumb-init --single-child -- <meeting-entrypoint.sh> <meeting ID>`.
# Replaced: dumb-init runs directly and this script never runs.
# Appended: this script runs first. Drop everything before meeting-entrypoint.sh
# so that dumb-init runs exactly once, as PID 1, and meeting-entrypoint.sh
# receives the meeting ID as its first argument.
init="${CONTAINER_INIT:-/usr/bin/dumb-init}"
while [ $# -gt 0 ]; do
	case "$1" in
	*/meeting-entrypoint.sh | meeting-entrypoint.sh)
		entry="$1"
		shift
		exec "$init" --single-child -- "$entry" "$@"
		;;
	esac
	shift
done
echo "container-entry.sh: the start command has no meeting-entrypoint.sh" >&2
exit 2
