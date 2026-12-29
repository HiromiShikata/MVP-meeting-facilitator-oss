ARG BOT_BASE_IMAGE
FROM ${BOT_BASE_IMAGE}
USER root
COPY scripts/bot-runner.mjs /app/facilitator/bot-runner.mjs
COPY container/bot-profile.mjs container/meeting-entrypoint.sh container/run-bot.sh container/bot-browser /app/facilitator/
RUN set -eu; grep -Fq 'node "${APP_DIR}/bin/adapter/entry-points/cli/index.js" "$@"' /app/docker/entrypoint.sh; sed 's#node "${APP_DIR}/bin/adapter/entry-points/cli/index.js" "$@"#"$@"#' /app/docker/entrypoint.sh > /app/facilitator/with-audio.sh; chmod +x /app/facilitator/*.sh /app/facilitator/bot-browser; ln -s /app/facilitator/bot-browser /usr/local/bin/bot-browser
ENV BOT_COMMAND=/app/facilitator/run-bot.sh
ENV BOT_PROFILE_DIR=/home/node/bot-profile
USER node
ENTRYPOINT ["dumb-init", "--single-child", "/app/facilitator/meeting-entrypoint.sh"]
