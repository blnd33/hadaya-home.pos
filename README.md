# Hadaya Home POS (هدايا هوم)

Selling, stock, stickers, receipts, customers and debts, drawer, expenses and reports. Arabic and English. Installs on Android, iPhone and PC.

## Run on this PC
1. `npm run db` starts the private database (uses the MariaDB inside XAMPP, on port 3399, data in `.devdb`). Keep it open.
2. `npm run build` makes the screens (only after changing code).
3. `npm start`, then open http://localhost:4000. The first visit creates the owner account and the 411 products are already loaded.

`npm test` checks money, stock, access and printing rules (needs step 1).

## Put it online
Needs Node.js 20+ and a MySQL or MariaDB database, served over **https** (phones require it for installing and the camera).
Set `NODE_ENV=production`, `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and a long private `SETUP_CODE`. Build: `npm run build`. Start: `npm start`.
The tables and products are created on the first start. The setup code is asked once, for the owner account.

## Printers
- In Settings, choose 80 or 58 mm receipts and type the sticker size in millimetres. Print a test sticker, and use the two "Move" boxes if it is off-centre.
- In the printer's own Windows settings, set the same paper size, and in the print window set margins to None and scale to 100%.
- To print without the print window, start Chrome with `--kiosk-printing`. It then always uses the default Windows printer.

## Where things are
- `shared/` money and print-size rules, used by both the screens and the server
- `server/` the server; `sales.js` and `stock.js` are the only places that change stock
- `client/src/` the screens; words in both languages are in `i18n.js`
- `scripts/look.js`, `flows.js`, `print-check.js` browser checks. Use them on a practice database only.
