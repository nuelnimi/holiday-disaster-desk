#!/bin/sh
# Puts Purl on a Fly.io Sprite. Usage: ORG=my-org sh scripts/deploy.sh
# Needs: flyctl 0.5.34 or later, already signed in with "fly auth login".
set -eu
: "${ORG:?Set ORG to your Fly.io organization, for example ORG=personal}"
NAME=${NAME:-disaster-desk}
TZ_NAME=${TZ_NAME:-Africa/Lagos}
MAIL_FROM=${MAIL_FROM:-} # for example purl@your-domain, once Resend has verified the domain
cd "$(dirname "$0")/.."
command -v fly >/dev/null || PATH="$HOME/.fly/bin:$PATH"

npx vite build
TAR=$(mktemp -d)/desk.tar.gz
COPYFILE_DISABLE=1 tar --no-xattrs -czf "$TAR" server dist package.json

fly sprites info -o "$ORG" "$NAME" >/dev/null 2>&1 || fly sprites create -o "$ORG" "$NAME" --skip-console
fly sprites file push -o "$ORG" -s "$NAME" "$TAR" /tmp/desk.tar.gz
fly sprites exec -o "$ORG" -s "$NAME" --timeout 3m -- sh -lc '
  set -e
  mkdir -p /home/sprite/desk /home/sprite/desk-data
  rm -rf /home/sprite/desk/server /home/sprite/desk/dist
  tar -xzf /tmp/desk.tar.gz -C /home/sprite/desk
  sudo chown -R sprite: /home/sprite/desk /home/sprite/desk-data
  node -e "process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)" || { echo "This Sprite needs Node 22 or later"; exit 1; }'
fly sprites services register -o "$ORG" -s "$NAME" http --port 8080 -- \
  sh -lc "cd /home/sprite/desk && MAIL_FROM='$MAIL_FROM' DB_PATH=/home/sprite/desk-data/desk.db PORT=8080 exec node --no-warnings server/index.js"
# On a second deploy the service is already there, so make it pick up the new code.
fly sprites services restart -o "$ORG" "$NAME" http || true
fly sprites automations create -o "$ORG" "$NAME" morning-round --cron '0 6 * * *' --timezone "$TZ_NAME" \
  --exec --after sleep_if_woken --timeout 10m -- \
  sh -lc 'cd /home/sprite/desk && DB_PATH=/home/sprite/desk-data/desk.db node --no-warnings server/round.js' \
  || echo "The morning round may already exist. Check it with: fly sprites automations get -o $ORG $NAME morning-round"

echo "Purl is in. Two things are left for a person to do:"
echo "  1. Add the connectors in the dashboard and give the Sprite \"$NAME\" access to them."
echo "  2. When you are happy with it, make the page public:"
echo "     fly sprites config update -o $ORG $NAME --url-auth public"
fly sprites info -o "$ORG" "$NAME"
