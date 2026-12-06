"""Check channel permissions or publish a post with its discussion link.

Read RASPNOTE_BOT_TOKEN from the configured secret binding.
With no arguments, make read-only calls to Telegram.
To publish: python tools/publish_raspnote.py POST.txt DISCUSSION_URL
"""

import argparse
import json
import os
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


CHANNEL = "@raspnote"


def telegram(token, method, **params):
    request = Request(
        f"https://api.telegram.org/bot{token}/{method}",
        data=json.dumps(params).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=20) as response:
            result = json.load(response)
    except HTTPError as error:
        raise SystemExit(f"Telegram rejected {method} (HTTP {error.code}).") from None
    except (URLError, TimeoutError, ValueError):
        raise SystemExit(f"Could not verify the result of {method}. Check Telegram before retrying.") from None
    if not result.get("ok"):
        raise SystemExit(f"Telegram rejected {method}.")
    return result["result"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("post", nargs="?", type=Path)
    parser.add_argument("discussion", nargs="?")
    args = parser.parse_args()
    if bool(args.post) != bool(args.discussion):
        parser.error("Pass both the post file and the discussion URL to publish.")
    if args.discussion:
        link = urlsplit(args.discussion)
        if link.scheme != "https" or link.netloc not in {"t.me", "bodryash.ru", "app.bodryash.ru"}:
            parser.error("Use an HTTPS discussion link on Telegram or bodryash.ru.")
        body = args.post.read_text(encoding="utf-8").strip()
        if not 1 <= len(body) <= 4096:
            parser.error("The post must contain between 1 and 4096 characters.")

    token = os.environ.get("RASPNOTE_BOT_TOKEN")
    if not token:
        raise SystemExit("The RASPNOTE_BOT_TOKEN secret binding is missing.")
    bot = telegram(token, "getMe")
    chat = telegram(token, "getChat", chat_id=CHANNEL)
    if chat.get("type") != "channel" or chat.get("username", "").lower() != CHANNEL[1:]:
        raise SystemExit("Could not verify the target channel.")
    if chat.get("linked_chat_id"):
        raise SystemExit("Unlink the Telegram discussion group first.")
    rights = telegram(token, "getChatMember", chat_id=chat["id"], user_id=bot["id"])
    if rights.get("status") != "administrator" or not rights.get("can_post_messages"):
        raise SystemExit(f"@{bot['username']} needs permission to post in {CHANNEL}.")
    if not args.post:
        print(f"@{bot['username']} can publish in {CHANNEL}.")
        return
    message = telegram(
        token, "sendMessage", chat_id=chat["id"], text=body,
        link_preview_options={"is_disabled": True},
        reply_markup={"inline_keyboard": [[{"text": "Обсудить в Подслушке", "url": args.discussion}]]},
    )
    print(f"https://t.me/{CHANNEL[1:]}/{message['message_id']}")


if __name__ == "__main__":
    main()
