#!/usr/bin/env bash
# Writes a markdown file into the channel canvas (the tab at the top of the channel): creates it the first
# time, replaces its content afterwards, so the guide is edited in the repo and Slack always shows the latest.
# Usage: canvas.sh <file.md>   env: SLACK_BOT_TOKEN, SLACK_CHANNEL   bot scopes: canvases:write, channels:read
set -euo pipefail
md="$1"
: "${SLACK_BOT_TOKEN:?missing}"; : "${SLACK_CHANNEL:?missing}"
api() { curl -s -H "Authorization: Bearer $SLACK_BOT_TOKEN" -H 'Content-Type: application/json; charset=utf-8' "https://slack.com/api/$1" --data "$2"; }
content=$(jq -n --rawfile m "$md" '{type:"markdown", markdown:$m}')

out=$(api conversations.canvases.create "$(jq -n --arg ch "$SLACK_CHANNEL" --argjson c "$content" '{channel_id:$ch, document_content:$c}')")
if [ "$(jq -r .ok <<<"$out")" = true ]; then echo "created channel canvas $(jq -r .canvas_id <<<"$out")"; exit 0; fi
[ "$(jq -r .error <<<"$out")" = channel_canvas_already_exists ] || { echo "Slack conversations.canvases.create failed: $(jq -c '{error,needed}' <<<"$out")" >&2; exit 1; }

info=$(curl -s -H "Authorization: Bearer $SLACK_BOT_TOKEN" "https://slack.com/api/conversations.info?channel=$SLACK_CHANNEL")
id=$(jq -r '.channel.properties.canvas.file_id // empty' <<<"$info")
[ -n "$id" ] || { echo "cannot find the channel canvas: $(jq -c '{error,needed}' <<<"$info")" >&2; exit 1; }
out=$(api canvases.edit "$(jq -n --arg id "$id" --argjson c "$content" '{canvas_id:$id, changes:[{operation:"replace", document_content:$c}]}')")
[ "$(jq -r .ok <<<"$out")" = true ] || { echo "Slack canvases.edit failed: $(jq -c '{error,needed}' <<<"$out")" >&2; exit 1; }
echo "updated channel canvas $id"
