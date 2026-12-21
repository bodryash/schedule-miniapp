#!/usr/bin/env bash
# РћР±РЅРѕРІР»РµРЅРёРµ СЃРµСЂРІРµСЂР° РґРѕ СЃРІРµР¶РµР№ РІРµСЂСЃРёРё РёР· СЂРµРїРѕР·РёС‚РѕСЂРёСЏ. РџСЂРёР»РѕР¶РµРЅРёРµ вЂ” СЌС‚Рѕ
# С„Р°Р№Р»С‹, РѕРЅРё РѕР±РЅРѕРІР»СЏСЋС‚СЃСЏ СЃСЂР°Р·Сѓ; Р±РѕС‚Р° РїРµСЂРµР·Р°РїСѓСЃРєР°РµРј, С‚РѕР»СЊРєРѕ РµСЃР»Рё РјРµРЅСЏР»СЃСЏ РѕРЅ.
set -euo pipefail
# РўР°Р№РјРµСЂ РѕР±РЅРѕРІР»РµРЅРёСЏ вЂ” СЂР°Р· РІ РјРёРЅСѓС‚Сѓ (СЂР°РЅСЊС€Рµ 5): РёР·РјРµРЅРµРЅРёСЏ РІ Р±РµС‚Рµ Рё РѕСЃРЅРѕРІРЅРѕР№
# РІРµСЂСЃРёРё РґРѕР»Р¶РЅС‹ РїРѕСЏРІР»СЏС‚СЊСЃСЏ РїРѕС‡С‚Рё СЃСЂР°Р·Сѓ. РџСЂР°РІРёРј РµРіРѕ РѕС‚СЃСЋРґР° Р¶Рµ, С‡С‚РѕР±С‹ РЅРµ
# Р·Р°С…РѕРґРёС‚СЊ СЂР°РґРё СЌС‚РѕРіРѕ РІ РєРѕРЅСЃРѕР»СЊ: СЃРєСЂРёРїС‚ Р·Р°РїСѓСЃРєР°РµС‚СЃСЏ РѕС‚ root.
TIMER=/etc/systemd/system/schedule-update.timer
if [ -f "$TIMER" ] && grep -q "OnUnitActiveSec=5min" "$TIMER"; then
  sed -i 's/OnUnitActiveSec=5min/OnUnitActiveSec=1min/; s/RandomizedDelaySec=30s/RandomizedDelaySec=5s/' "$TIMER"
  systemctl daemon-reload
  systemctl restart schedule-update.timer || true
fi
# РЎР»СѓР¶Р±Р° РѕР±РЅРѕРІР»РµРЅРёСЏ РЅРµ РґРѕР»Р¶РЅР° РІРёСЃРµС‚СЊ РІРµС‡РЅРѕ: Сѓ РѕРґРЅРѕСЂР°Р·РѕРІС‹С… СЃР»СѓР¶Р± systemd
# РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ РЅРµС‚ РїСЂРµРґРµР»Р° РІСЂРµРјРµРЅРё. РЎС‚Р°РІРёРј 4 РјРёРЅСѓС‚С‹.
UNIT=/etc/systemd/system/schedule-update.service
if [ -f "$UNIT" ] && ! grep -q "^TimeoutStartSec=" "$UNIT"; then
  sed -i 's/^Type=oneshot$/Type=oneshot\nTimeoutStartSec=4min/' "$UNIT"
  systemctl daemon-reload
fi
# РљРѕСЂРѕС‚РєРёР№ Р°РґСЂРµСЃ СЃР°Р№С‚Р°: bodryash.ru (Рё www) вЂ” С‚Рѕ Р¶Рµ РїСЂРёР»РѕР¶РµРЅРёРµ, С‡С‚Рѕ Рё
# app.bodryash.ru. Р”РѕРїРёСЃС‹РІР°РµРј РІ Caddyfile РѕРґРёРЅ СЂР°Р·. РЎРµСЂС‚РёС„РёРєР°С‚ Caddy РїРѕР»СѓС‡РёС‚
# СЃР°Рј, РєР°Рє С‚РѕР»СЊРєРѕ РґРѕРјРµРЅ Р±СѓРґРµС‚ СЃРјРѕС‚СЂРµС‚СЊ РЅР° СЌС‚РѕС‚ СЃРµСЂРІРµСЂ.
if [ -f /etc/caddy/Caddyfile ] && ! grep -q "^bodryash.ru" /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

# РљРѕСЂРѕС‚РєРёР№ Р°РґСЂРµСЃ вЂ” СЃР°Р№С‚ СЂР°СЃРїРёСЃР°РЅРёСЏ РґР»СЏ РєРѕРјРїСЊСЋС‚РµСЂР° Рё Р±СЂР°СѓР·РµСЂР°.
bodryash.ru {
	root * /opt/schedule/docs
	encode zstd gzip
	file_server
	@page path / /index.html
	header @page Cache-Control "no-cache"
	@assets path *.js *.css *.json *.woff2 *.png *.svg *.jpg
	header @assets Cache-Control "public, max-age=600"
	header {
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
	}
}
www.bodryash.ru {
	redir https://bodryash.ru{uri} permanent
}
CADDY
  if caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
    systemctl reload caddy || true
    echo "Р”РѕР±Р°РІР»РµРЅ СЃР°Р№С‚ bodryash.ru."
  else
    echo "Caddyfile СЃ bodryash.ru РЅРµ РїСЂРѕС€С‘Р» РїСЂРѕРІРµСЂРєСѓ вЂ” РѕС‚РєР°С‚С‹РІР°СЋ."
    sed -i '/^# РљРѕСЂРѕС‚РєРёР№ Р°РґСЂРµСЃ вЂ” СЃР°Р№С‚ СЂР°СЃРїРёСЃР°РЅРёСЏ/,$d' /etc/caddy/Caddyfile
  fi
fi
# РћС‚С‡С‘С‚ Рѕ СЃР°Р№С‚Рµ bodryash.ru РґР»СЏ РїСЂРѕРІРµСЂРєРё СЃРЅР°СЂСѓР¶Рё (РІРёРґРЅРѕ РІ /healthz): РµСЃС‚СЊ Р»Рё
# РѕРЅ РІ РЅР°СЃС‚СЂРѕР№РєР°С… Caddy Рё С‡С‚Рѕ Caddy РїРёС€РµС‚ РїСЂРѕ РµРіРѕ СЃРµСЂС‚РёС„РёРєР°С‚.
{
  echo "РїСЂРѕРІРµСЂРµРЅРѕ: $(date '+%F %T')"
  echo "РІ Caddyfile: $(grep -c '^bodryash.ru' /etc/caddy/Caddyfile 2>/dev/null || echo 0)"
  echo "caddy: $(systemctl is-active caddy 2>/dev/null)"
  journalctl -u caddy --since '-30 min' --no-pager 2>/dev/null | grep -i 'bodryash.ru' | grep -v -i 'app.bodryash\|api.bodryash\|beta.bodryash' | tail -6 | cut -c1-400
} > /var/lib/schedule/caddy-status.txt 2>&1 || true
chmod 644 /var/lib/schedule/caddy-status.txt 2>/dev/null || true
# РЎС‚РѕСЂРѕР¶: Р±РѕС‚ Р·Р°РІРёСЃ (РїСЂРѕС†РµСЃСЃ Р¶РёРІ, РЅРѕ РЅРµ РѕС‚РІРµС‡Р°РµС‚) вЂ” systemd СЌС‚РѕРіРѕ РЅРµ РІРёРґРёС‚
# Рё СЃР°Рј РЅРµ РїРµСЂРµР·Р°РїСѓСЃРєР°РµС‚. РџСЂРѕРІРµСЂСЏРµРј РєР°Р¶РґСѓСЋ РјРёРЅСѓС‚Сѓ: РґРІРµ РЅРµСѓРґР°С‡Рё РїРѕРґСЂСЏРґ вЂ”
# СЃРѕС…СЂР°РЅСЏРµРј Р¶СѓСЂРЅР°Р», РїРµСЂРµР·Р°РїСѓСЃРєР°РµРј Р±РѕС‚Р° Рё РїРёС€РµРј РІР»Р°РґРµР»СЊС†Сѓ СЃ Р¶СѓСЂРЅР°Р»РѕРј.
if systemctl is-active -q schedule-bot; then
  if ! curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1; then
    sleep 5
    if ! curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1; then
      LOG=/var/lib/schedule/hang-$(date +%F-%H%M).log
      journalctl -u schedule-bot -n 120 --no-pager > "$LOG" 2>&1 || true
      systemctl restart schedule-bot
      sleep 3
      STATE=$(curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1 && echo "РѕС‚РІРµС‡Р°РµС‚" || echo "РІСЃС‘ РµС‰С‘ РќР• РѕС‚РІРµС‡Р°РµС‚")
      if [ -f /etc/schedule/env ]; then
        set -a; . /etc/schedule/env; set +a
        API="${TELEGRAM_API_BASE:-https://api.telegram.org}/bot$BOT_TOKEN"
        curl -fsS -m 30 "$API/sendDocument" -F "chat_id=$OWNER_ID" \
          -F "caption=вљ пёЏ Р‘РѕС‚ Р·Р°РІРёСЃ Рё Р±С‹Р» РїРµСЂРµР·Р°РїСѓС‰РµРЅ СЃС‚РѕСЂРѕР¶РµРј. РџРѕСЃР»Рµ РїРµСЂРµР·Р°РїСѓСЃРєР°: $STATE. Р–СѓСЂРЅР°Р» РїРµСЂРµРґ Р·Р°РІРёСЃР°РЅРёРµРј вЂ” РІ С„Р°Р№Р»Рµ." \
          -F "document=@$LOG" >/dev/null 2>&1 || true
      fi
      echo "Р‘РѕС‚ Р·Р°РІРёСЃ вЂ” РїРµСЂРµР·Р°РїСѓС‰РµРЅ ($STATE)."
    fi
  fi
fi
# РЎС‚РѕСЂРѕР¶ РјРёРЅСѓС‚РЅРѕР№ Р·Р°РґР°С‡Рё: Р±РѕС‚ РѕС‚РІРµС‡Р°РµС‚, РЅРѕ РЅР°РїРѕРјРёРЅР°РЅРёСЏ Рё СЂР°СЃСЃС‹Р»РєРё СЃС‚РѕСЏС‚
# (Р·Р°РґР°С‡Р° РЅРµ Р·Р°РїСѓСЃРєР°Р»Р°СЃСЊ Р±РѕР»СЊС€Рµ 5 РјРёРЅСѓС‚) вЂ” С‚РѕР¶Рµ РїРµСЂРµР·Р°РїСѓСЃРєР°РµРј Рё РїРёС€РµРј РІР»Р°РґРµР»СЊС†Сѓ.
if systemctl is-active -q schedule-bot; then
  AGE=$(curl -fsS -m 10 http://127.0.0.1:8787/healthz 2>/dev/null | python3 -c "import json,sys; print(json.load(sys.stdin).get('tickAge') or 0)" 2>/dev/null || echo 0)
  if [ "${AGE%.*}" -gt 300 ] 2>/dev/null; then
    LOG=/var/lib/schedule/tick-$(date +%F-%H%M).log
    journalctl -u schedule-bot -n 200 --no-pager > "$LOG" 2>&1 || true
    systemctl restart schedule-bot
    if [ -f /etc/schedule/env ]; then
      set -a; . /etc/schedule/env; set +a
      API="${TELEGRAM_API_BASE:-https://api.telegram.org}/bot$BOT_TOKEN"
      curl -fsS -m 30 "$API/sendDocument" -F "chat_id=$OWNER_ID" \
        -F "caption=вљ пёЏ РњРёРЅСѓС‚РЅР°СЏ Р·Р°РґР°С‡Р° (РЅР°РїРѕРјРёРЅР°РЅРёСЏ, СЂР°СЃСЃС‹Р»РєРё) СЃС‚РѕСЏР»Р° ${AGE} СЃ вЂ” Р±РѕС‚ РїРµСЂРµР·Р°РїСѓС‰РµРЅ СЃС‚РѕСЂРѕР¶РµРј. Р–СѓСЂРЅР°Р» вЂ” РІ С„Р°Р№Р»Рµ." \
        -F "document=@$LOG" >/dev/null 2>&1 || true
    fi
    echo "РњРёРЅСѓС‚РЅР°СЏ Р·Р°РґР°С‡Р° СЃС‚РѕСЏР»Р° ${AGE} СЃ вЂ” Р±РѕС‚ РїРµСЂРµР·Р°РїСѓС‰РµРЅ."
  fi
fi
# Р‘РµС‚Р° РіСЂСѓР·РёР»Р°СЃСЊ РјРµРґР»РµРЅРЅРѕ: Р±РµР· РєСЌС€Р° С‚РµР»РµС„РѕРЅ РїСЂРё РєР°Р¶РґРѕРј РѕС‚РєСЂС‹С‚РёРё Р·Р°РЅРѕРІРѕ
# РїРµСЂРµСЃРїСЂР°С€РёРІР°Р» РєР°Р¶РґС‹Р№ С„Р°Р№Р». РЎС‚СЂР°РЅРёС†Р° вЂ” РїРѕ-РїСЂРµР¶РЅРµРјСѓ РІСЃРµРіРґР° СЃРІРµР¶Р°СЏ, С„Р°Р№Р»С‹
# РєСЌС€РёСЂСѓСЋС‚СЃСЏ РЅР° РјРёРЅСѓС‚Сѓ: Рё Р±С‹СЃС‚СЂРѕ, Рё РѕР±РЅРѕРІР»РµРЅРёСЏ РІРёРґРЅС‹ РїРѕС‡С‚Рё СЃСЂР°Р·Сѓ.
CADDY=/etc/caddy/Caddyfile
if [ -f "$CADDY" ] && grep -q '^	header Cache-Control "no-cache"$' "$CADDY" && grep -q "beta.bodryash.ru" "$CADDY"; then
  cp "$CADDY" "$CADDY.bak"
  sed -i 's#^\theader Cache-Control "no-cache"$#\t@betapage path / /index.html\n\theader @betapage Cache-Control "no-cache"\n\t@betaassets path *.js *.css *.json *.woff2 *.png *.svg *.jpg\n\theader @betaassets Cache-Control "public, max-age=60"#' "$CADDY"
  if caddy validate --config "$CADDY" --adapter caddyfile >/dev/null 2>&1; then
    systemctl reload caddy
  else
    cp "$CADDY.bak" "$CADDY"
  fi
fi
# Apply only the beta site from the repository, preserving other live sites.
if [ -f "$CADDY" ] && grep -q '^beta\.bodryash\.ru {' "$CADDY" && ! grep -Fq 'uri /_beta/check' "$CADDY"; then
  candidate=$(mktemp /etc/caddy/beta-site.XXXXXX)
  awk 'FNR==NR {if (/^beta\.bodryash\.ru [{]/) take=1; if(take) site=site $0 "\n"; if(/^}/) take=0; next}
    /^beta\.bodryash\.ru [{]/ {printf "%s",site; skip=1}
    skip {if(/^}/) skip=0; next} {print}' /opt/schedule/deploy/Caddyfile "$CADDY" > "$candidate"
  if caddy validate --config "$candidate" --adapter caddyfile; then
    cp -p "$CADDY" "$CADDY.before-owner-beta"
    cat "$candidate" > "$CADDY"
    if ! systemctl reload caddy; then cp -p "$CADDY.before-owner-beta" "$CADDY"; fi
  fi
  rm -f "$candidate"
fi
# Р‘РµС‚Р° (beta.bodryash.ru) вЂ” РІС‚РѕСЂР°СЏ РєРѕРїРёСЏ РёР· РІРµС‚РєРё beta. РўРѕР»СЊРєРѕ С„Р°Р№Р»С‹
# РїСЂРёР»РѕР¶РµРЅРёСЏ, Р±РѕС‚ Сѓ Р±РµС‚С‹ РѕР±С‰РёР№ СЃ РѕСЃРЅРѕРІРЅС‹Рј. РћР±РЅРѕРІР»СЏРµРј РїРµСЂРІРѕР№: РѕСЃРЅРѕРІРЅР°СЏ
# РєРѕРїРёСЏ РЅРёР¶Рµ РјРѕР¶РµС‚ РІС‹Р№С‚Рё СЂР°РЅСЊС€Рµ, РµСЃР»Рё РІ РЅРµР№ РЅРёС‡РµРіРѕ РЅРѕРІРѕРіРѕ.
if [ -d /opt/schedule-beta/.git ]; then
  timeout 60 sudo -u schedule git -C /opt/schedule-beta fetch -q origin beta \
    && sudo -u schedule git -C /opt/schedule-beta reset -q --hard origin/beta \
    || echo "Р‘РµС‚Сѓ РѕР±РЅРѕРІРёС‚СЊ РЅРµ РІС‹С€Р»Рѕ." >&2
fi
cd /opt/schedule
# Optional PDF and screenshot readers. Keep the bot serving during installation.
if ! command -v pdftotext >/dev/null || ! tesseract --list-langs 2>/dev/null | grep -qx rus || ! tesseract --list-langs 2>/dev/null | grep -qx eng; then
  stamp=/var/cache/schedule-readers-attempt
  if [ ! -e "$stamp" ] || [ -n "$(find "$stamp" -mmin +1440 -print -quit)" ]; then
    touch "$stamp"
    export DEBIAN_FRONTEND=noninteractive
    (timeout 40 apt-get -qq update && timeout 85 apt-get -qq install --no-install-recommends -y poppler-utils tesseract-ocr tesseract-ocr-rus tesseract-ocr-eng) || echo "PDF/OCR unavailable, keeping manual intake"
  fi
fi
if ! /usr/bin/python3 -c 'from PIL import Image,ImageFont,ImageDraw' 2>/dev/null || [ ! -f /usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf ]; then
  stamp=/var/cache/schedule-card-attempt
  if [ ! -e "$stamp" ] || [ -n "$(find "$stamp" -mmin +60 -print -quit)" ]; then
    touch "$stamp"
    export DEBIAN_FRONTEND=noninteractive
    (timeout 40 apt-get -qq update && timeout 85 apt-get -qq install --no-install-recommends -y python3-pil fonts-dejavu-core) || echo "Day cards unavailable"
  fi
fi
# Verify only the desktop status key and service, without exporting any keys.
(
  if ! id bodryash >/dev/null 2>&1; then echo account-missing; exit 0; fi
  sudo -H -u bodryash /bin/sh -c '
    cd "$HOME" || exit 1
    stat -c "%a %U" . .ssh .ssh/authorized_keys
    if grep -qF "AAAAC3NzaC1lZDI1NTE5AAAAIKBa0+FDdO3pPx1+Pv9e5i982P8yCsTsLkCIUfSgNgJd" .ssh/authorized_keys; then echo installed; else echo absent; fi'
  systemctl is-active schedule-update.timer
) > /run/schedule-desktop-status.txt 2>/dev/null || true
BEFORE=$(git rev-parse HEAD)
timeout 90 sudo -u schedule git pull --ff-only -q
AFTER=$(git rev-parse HEAD)
[ "$BEFORE" = "$AFTER" ] && { echo "РЈР¶Рµ СЃРІРµР¶Р°СЏ РІРµСЂСЃРёСЏ."; exit 0; }
if git diff --name-only "$BEFORE" "$AFTER" | grep -qE '^(worker/|server/)'; then
  systemctl restart schedule-bot
  sleep 2
  # РЎ С‚Р°Р№РјР°СѓС‚РѕРј: Р±РµР· РЅРµРіРѕ Р·Р°РІРёСЃС€РёР№ РїРѕСЃР»Рµ РїРµСЂРµР·Р°РїСѓСЃРєР° Р±РѕС‚ РїРѕРґРІРµС€РёРІР°Р» Рё СЃР°Рј
  # СЃРєСЂРёРїС‚ вЂ” С‚Р°Р№РјРµСЂ РЅРµ Р·Р°РїСѓСЃРєР°Р» РЅРѕРІС‹Рµ РѕР±РЅРѕРІР»РµРЅРёСЏ, СЃС‚РѕСЂРѕР¶ РЅРµ СЃСЂР°Р±Р°С‚С‹РІР°Р».
  curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null && echo "Р‘РѕС‚ РїРµСЂРµР·Р°РїСѓС‰РµРЅ Рё РѕС‚РІРµС‡Р°РµС‚." || echo "Р‘РѕС‚ РїРѕСЃР»Рµ РїРµСЂРµР·Р°РїСѓСЃРєР° РЅРµ РѕС‚РІРµС‡Р°РµС‚ вЂ” СЂР°Р·Р±РµСЂС‘С‚СЃСЏ СЃС‚РѕСЂРѕР¶."
fi
echo "РћР±РЅРѕРІР»РµРЅРѕ: $(git log --oneline -1)"
