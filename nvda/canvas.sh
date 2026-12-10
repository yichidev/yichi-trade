#!/usr/bin/env bash
# Writes a markdown file into the channel canvas (the tab at the top of the channel): creates it the first
# time, replaces its content afterwards, so the guide is edited in the repo and Slack always shows the latest.
# Usage: canvas.sh <file.md>   env: SLACK_BOT_TOKEN, SLACK_CHANNEL, optional SLACK_CANVAS_ID (skips the lookup)
# Bot scopes: canvases:write (+ channels:read only when SLACK_CANVAS_ID is unset and the canvas exists)
set -euo pipefail
md="$1"
: "${SLACK_BOT_TOKEN:?missing}"; : "${SLACK_CHANNEL:?missing}"
api() { curl -s -H "Authorization: Bearer $SLACK_BOT_TOKEN" -H 'Content-Type: application/json; charset=utf-8' "https://slack.com/api/$1" --data "$2"; }
content=$(jq -n --rawfile m "$md" '{type:"markdown", markdown:$m}')

edit() {
  local out; out=$(api canvases.edit "$(jq -n --arg id "$1" --argjson c "$content" '{canvas_id:$id, changes:[{operation:"replace", document_content:$c}]}')")
  [ "$(jq -r .ok <<<"$out")" = true ] || { echo "Slack canvases.edit failed: $(jq -c '{error,needed}' <<<"$out")" >&2; exit 1; }
  echo "updated channel canvas $1"
}
if [ -n "${SLACK_CANVAS_ID:-}" ]; then edit "$SLACK_CANVAS_ID"; exit 0; fi

out=$(api conversations.canvases.create "$(jq -n --arg ch "$SLACK_CHANNEL" --argjson c "$content" '{channel_id:$ch, document_content:$c}')")
if [ "$(jq -r .ok <<<"$out")" = true ]; then echo "created channel canvas $(jq -r .canvas_id <<<"$out")"; exit 0; fi
# free workspaces report an existing canvas tab with their own error code
[[ "$(jq -r .error <<<"$out")" =~ ^(channel_canvas_already_exists|free_team_canvas_tab_already_exists)$ ]] || { echo "Slack conversations.canvases.create failed: $(jq -c '{error,needed}' <<<"$out")" >&2; exit 1; }

info=$(curl -s -H "Authorization: Bearer $SLACK_BOT_TOKEN" "https://slack.com/api/conversations.info?channel=$SLACK_CHANNEL")
id=$(jq -r '.channel.properties.canvas.file_id // empty' <<<"$info")
[ -n "$id" ] || { echo "cannot find the channel canvas: $(jq -c '{error,needed}' <<<"$info")" >&2; exit 1; }
edit "$id"
