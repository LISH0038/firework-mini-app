# Firework Mini App

A Telegram Mini App with a New Year greeting screen. An ASCII firework plays above the
screen on a transparent layer, so the app underneath stays visible and usable.

- `index.html` is the app screen: greeting and countdown to midnight. Pressing anywhere plays a firework.
- `firework.js` is the overlay. It has no dependencies and works on any page:

```html
<script src="firework.js"></script>
<script>Firework.launch({ x: 200, y: 260 });</script>
```

## Try it locally

```sh
python3 -m http.server 8000
```

Open http://localhost:8000. Outside Telegram it runs as an ordinary page.

## Put it in Telegram

1. Host this folder at a public HTTPS address. With Vercel: `vercel deploy --prod` from this folder.
2. In Telegram, message @BotFather and send `/newbot` to create a bot.
3. Send `/newapp`, pick the bot, and give it the HTTPS address from step 1.
4. BotFather returns a link such as `https://t.me/your_bot/firework`. Post that link in a
   chat or channel. Tapping it opens the app.

The firework design is inspired by leo.code.art. The code here is written from scratch.
