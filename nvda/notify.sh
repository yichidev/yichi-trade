#!/usr/bin/env bash
# Posts one message to Slack through the personal-workspace bot, with the given images attached as real pictures.
# A bot's message notifies the user (messages posted as the user never do).
# Usage: notify.sh <message.md> [image.png ...]   env: SLACK_BOT_TOKEN, SLACK_CHANNEL
set -euo pipefail
msg="$1"; shift
: "${SLACK_BOT_TOKEN:?missing}"; : "${SLACK_CHANNEL:?missing}"
# Only a bot token makes Slack notify the user; a user token (xoxp-) posts as the user and lacks the bot scopes.
[[ "$SLACK_BOT_TOKEN" == xoxb-* ]] || { echo "SLACK_BOT_TOKEN is not a bot token: copy the 'Bot User OAuth Token' (starts with xoxb-) from OAuth & Permissions" >&2; exit 1; }

slack() { # method, then curl args; fails loudly on {"ok":false}
  local out; out=$(curl -s -H "Authorization: Bearer $SLACK_BOT_TOKEN" "https://slack.com/api/$1" "${@:2}")
  [ "$(jq -r .ok <<<"$out")" = true ] || { echo "Slack $1 failed: $(jq -c '{error,needed}' <<<"$out")" >&2; exit 1; }
  echo "$out"
}

files='[]'
for f in "$@"; do
  [ -s "$f" ] || continue
  # An alert without pictures beats no alert: on an upload problem, send the text alone.
  if ! r=$(slack files.getUploadURLExternal -F "filename=$(basename "$f")" -F "length=$(wc -c < "$f")") \
     || ! curl -sf -o /dev/null -F "file=@$f" "$(jq -r .upload_url <<<"$r")"; then
    echo "image upload failed, sending text only" >&2; files='[]'; break
  fi
  files=$(jq -c --arg id "$(jq -r .file_id <<<"$r")" --arg t "$(basename "$f" .png)" '. + [{id:$id,title:$t}]' <<<"$files")
done

if [ "$files" = '[]' ]; then
  body=$(jq -n --arg ch "$SLACK_CHANNEL" --rawfile text "$msg" '{channel:$ch, text:$text}')
  slack chat.postMessage -H 'Content-Type: application/json; charset=utf-8' --data "$body" > /dev/null
else
  body=$(jq -n --argjson files "$files" --arg ch "$SLACK_CHANNEL" --rawfile text "$msg" '{files:$files, channel_id:$ch, initial_comment:$text}')
  slack files.completeUploadExternal -H 'Content-Type: application/json; charset=utf-8' --data "$body" > /dev/null
fi
echo "posted $(basename "$msg") with $(jq length <<<"$files") image(s)"
