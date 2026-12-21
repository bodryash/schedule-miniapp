#!/usr/bin/env bash
# Обновление сервера до свежей версии из репозитория. Приложение — это
# файлы, они обновляются сразу; бота перезапускаем, только если менялся он.
set -euo pipefail
# Таймер обновления — раз в минуту (раньше 5): изменения в бете и основной
# версии должны появляться почти сразу. Правим его отсюда же, чтобы не
# заходить ради этого в консоль: скрипт запускается от root.
TIMER=/etc/systemd/system/schedule-update.timer
if [ -f "$TIMER" ] && grep -q "OnUnitActiveSec=5min" "$TIMER"; then
  sed -i 's/OnUnitActiveSec=5min/OnUnitActiveSec=1min/; s/RandomizedDelaySec=30s/RandomizedDelaySec=5s/' "$TIMER"
  systemctl daemon-reload
  systemctl restart schedule-update.timer || true
fi
# Служба обновления не должна висеть вечно: у одноразовых служб systemd
# по умолчанию нет предела времени. Ставим 4 минуты.
UNIT=/etc/systemd/system/schedule-update.service
if [ -f "$UNIT" ] && ! grep -q "^TimeoutStartSec=" "$UNIT"; then
  sed -i 's/^Type=oneshot$/Type=oneshot\nTimeoutStartSec=4min/' "$UNIT"
  systemctl daemon-reload
fi
# Короткий адрес сайта: bodryash.ru (и www) — то же приложение, что и
# app.bodryash.ru. Дописываем в Caddyfile один раз. Сертификат Caddy получит
# сам, как только домен будет смотреть на этот сервер.
if [ -f /etc/caddy/Caddyfile ] && ! grep -q "^bodryash.ru" /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'CADDY'

# Короткий адрес — сайт расписания для компьютера и браузера.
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
    echo "Добавлен сайт bodryash.ru."
  else
    echo "Caddyfile с bodryash.ru не прошёл проверку — откатываю."
    sed -i '/^# Короткий адрес — сайт расписания/,$d' /etc/caddy/Caddyfile
  fi
fi
# Отчёт о сайте bodryash.ru для проверки снаружи (видно в /healthz): есть ли
# он в настройках Caddy и что Caddy пишет про его сертификат.
{
  echo "проверено: $(date '+%F %T')"
  echo "в Caddyfile: $(grep -c '^bodryash.ru' /etc/caddy/Caddyfile 2>/dev/null || echo 0)"
  echo "caddy: $(systemctl is-active caddy 2>/dev/null)"
  journalctl -u caddy --since '-30 min' --no-pager 2>/dev/null | grep -i 'bodryash.ru' | grep -v -i 'app.bodryash\|api.bodryash\|beta.bodryash' | tail -6 | cut -c1-400
} > /var/lib/schedule/caddy-status.txt 2>&1 || true
chmod 644 /var/lib/schedule/caddy-status.txt 2>/dev/null || true
# Сторож: бот завис (процесс жив, но не отвечает) — systemd этого не видит
# и сам не перезапускает. Проверяем каждую минуту: две неудачи подряд —
# сохраняем журнал, перезапускаем бота и пишем владельцу с журналом.
if systemctl is-active -q schedule-bot; then
  if ! curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1; then
    sleep 5
    if ! curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1; then
      LOG=/var/lib/schedule/hang-$(date +%F-%H%M).log
      journalctl -u schedule-bot -n 120 --no-pager > "$LOG" 2>&1 || true
      systemctl restart schedule-bot
      sleep 3
      STATE=$(curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null 2>&1 && echo "отвечает" || echo "всё ещё НЕ отвечает")
      if [ -f /etc/schedule/env ]; then
        set -a; . /etc/schedule/env; set +a
        API="${TELEGRAM_API_BASE:-https://api.telegram.org}/bot$BOT_TOKEN"
        curl -fsS -m 30 "$API/sendDocument" -F "chat_id=$OWNER_ID" \
          -F "caption=⚠️ Бот завис и был перезапущен сторожем. После перезапуска: $STATE. Журнал перед зависанием — в файле." \
          -F "document=@$LOG" >/dev/null 2>&1 || true
      fi
      echo "Бот завис — перезапущен ($STATE)."
    fi
  fi
fi
# Сторож минутной задачи: бот отвечает, но напоминания и рассылки стоят
# (задача не запускалась больше 5 минут) — тоже перезапускаем и пишем владельцу.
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
        -F "caption=⚠️ Минутная задача (напоминания, рассылки) стояла ${AGE} с — бот перезапущен сторожем. Журнал — в файле." \
        -F "document=@$LOG" >/dev/null 2>&1 || true
    fi
    echo "Минутная задача стояла ${AGE} с — бот перезапущен."
  fi
fi
# Бета грузилась медленно: без кэша телефон при каждом открытии заново
# переспрашивал каждый файл. Страница — по-прежнему всегда свежая, файлы
# кэшируются на минуту: и быстро, и обновления видны почти сразу.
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
# Бета (beta.bodryash.ru) — вторая копия из ветки beta. Только файлы
# приложения, бот у беты общий с основным. Обновляем первой: основная
# копия ниже может выйти раньше, если в ней ничего нового.
if [ -d /opt/schedule-beta/.git ]; then
  timeout 60 sudo -u schedule git -C /opt/schedule-beta fetch -q origin beta \
    && sudo -u schedule git -C /opt/schedule-beta reset -q --hard origin/beta \
    || echo "Бету обновить не вышло." >&2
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
# Owner-approved desktop key. No shell, forwarding, PTY or sudo.
# Run once as the account itself so it cannot change another user's keys.
if id bodryash >/dev/null 2>&1; then
  sudo -Hu bodryash /bin/sh -eu <<'KEY_SETUP' || echo "Desktop status key setup failed"
umask 077
cd "$HOME"
mkdir -p .ssh
key='restrict,command="/usr/bin/systemctl is-active schedule-bot.service schedule-update.timer && /usr/bin/systemctl show schedule-bot.service -p ActiveEnterTimestamp" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKBa0+FDdO3pPx1+Pv9e5i982P8yCsTsLkCIUfSgNgJd schedule-beta-codex'
if ! grep -qF "AAAAC3NzaC1lZDI1NTE5AAAAIKBa0+FDdO3pPx1+Pv9e5i982P8yCsTsLkCIUfSgNgJd" .ssh/authorized_keys 2>/dev/null; then
  printf '\n%s\n' "$key" >> .ssh/authorized_keys
fi
KEY_SETUP
fi
BEFORE=$(git rev-parse HEAD)
timeout 90 sudo -u schedule git pull --ff-only -q
AFTER=$(git rev-parse HEAD)
[ "$BEFORE" = "$AFTER" ] && { echo "Уже свежая версия."; exit 0; }
if git diff --name-only "$BEFORE" "$AFTER" | grep -qE '^(worker/|server/)'; then
  systemctl restart schedule-bot
  sleep 2
  # С таймаутом: без него зависший после перезапуска бот подвешивал и сам
  # скрипт — таймер не запускал новые обновления, сторож не срабатывал.
  curl -fsS -m 10 http://127.0.0.1:8787/healthz >/dev/null && echo "Бот перезапущен и отвечает." || echo "Бот после перезапуска не отвечает — разберётся сторож."
fi
echo "Обновлено: $(git log --oneline -1)"
