# Burkozel — Telegram Mini App

Juft bo'lib o'ynaladigan karta o'yini (4 yoki 6 o'yinchi), Telegram ichida ochiladi.

Ishga tushirish: `npm install && npm start`

Muhit o'zgaruvchilari:
- `TELEGRAM_BOT_TOKEN` — BotFather bergan token
- `PUBLIC_URL` — serverning https manzili
- `PORT` — (ixtiyoriy) port, standart 3000
- `TURN_SEC` — (ixtiyoriy) navbat vaqti, standart 40 soniya

## Öyinni saqlaş
Xona holati şifrlangan nusxada öyinçilar telefonida turadi. Server qayta işga tuşsa, öyinçilar avtomatik ulanib, öyin
aynan özi tiklanadi (kalit `TELEGRAM_BOT_TOKEN` dan olinadi, token almaşsa eski nusxalar işlamaydi).
- `HOLD_MS` — (ixtiyoriy) qaytmagan öyinçini kutiş vaqti, standart 75000

## Reklama
`ads.json` — reklamalar röyxati, ikkitadan yonma-yon çiqib almaşadi. Körişlar va bosişlar hisobi:
1. Botga `/id` yozing, çiqqan raqamni Render → Environment ga `ADMIN_ID` nomi bilan qöşing.
2. Botga `/reklama` yozing: hisob xabari qadaladi va har daqiqada özi yangilanadi. Uni öçirmang.
