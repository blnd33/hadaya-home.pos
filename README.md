# Hadaya Home POS (هدايا هوم)

Dashboard, selling, stock, stickers, receipts, customers and debts, suppliers, drawer, expenses, reports, and users with their own permissions. Arabic and English. Installs on Android, iPhone and PC.

## Run on this PC
1. `npm run db` starts the private database (uses the MariaDB inside XAMPP, on port 3399, data in `.devdb`). Keep it open.
2. `npm run build` makes the screens (only after changing code).
3. `npm start`, then open http://localhost:4000. The first visit creates the owner account and the 411 products are already loaded.

`npm test` checks money, stock, access and printing rules (needs step 1).

## Users and permissions
In Users, pick a job (owner, manager, cashier, stock keeper, accountant) to fill in the permissions, then switch any of them on or off for that person. The server checks every one, not only the screens. Discounts above a person's limit still sell and are marked for review. Nobody but an owner can change an owner, or give access they do not have themselves.
The list of permissions is in `shared/permissions.js`. A database from the first version is upgraded on the next start, and its cashiers keep their rules.

## The live shop
https://hadaya.coda-agency.net runs on the VPS behind nginx (files in `deploy/`).
- **Updates are automatic.** Every 2 minutes the server looks at `main` on GitHub. A new version goes live only if all tests pass there; if it does not start, the previous one comes back. So push to `main` only what should go live.
- **Backups** run every night at 03:30 and before each update, and are kept 14 days in `/var/backups/hadaya`. They are on the same server, so copy one elsewhere now and then.
- `journalctl -u hadaya-update -n 50` shows what the last update did. `journalctl -u hadaya-pos -n 50` shows the shop's own messages.
- Changes to the files in `deploy/` are not installed automatically; copy them to the server by hand.
- Forgotten owner password: run `hadaya-password` on the server.
- Restore a backup (replaces today's data): `systemctl stop hadaya-pos`, `zcat FILE | mysql hadaya_pos`, `systemctl start hadaya-pos`.

## Put it on another server
Needs Node.js 20.19+ and a MySQL or MariaDB database, served over **https** (phones require it for installing and the camera).
Set `NODE_ENV=production`, `HOST=127.0.0.1`, `PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, a long private `SETUP_CODE`, and either `DB_SOCKET` (MySQL 8 on the same machine) or `DB_HOST` and `DB_PORT`. Create the empty database first. Build: `npm run build`. Start: `node server/index.js`.
The tables and products are created on the first start. The setup code is asked once, for the owner account.

## Passwords and PINs
- A password can be anything. A PIN (4 to 6 digits) is optional: set your own from the menu under your name, or a staff member's in Users.
- A PIN works on the device where it was set, and on devices where that person has signed in with their password. Five wrong PINs there, and the password is needed again.
- People with a PIN are asked for it when opening or closing the drawer, unless that is switched off for them.

## Printers
- In Settings, choose 80 or 58 mm receipts and type the sticker size in millimetres (it starts at 50 × 30). Print a test sticker, and use the two "Move" boxes if it is off-centre.
- In the printer's own Windows settings, set the same paper size, and in the print window set margins to None and scale to 100%.
- To print without the print window, start Chrome with `--kiosk-printing`. It then always uses the default Windows printer.

## Where things are
- `shared/` permissions, money and print-size rules, used by both the screens and the server
- `server/` the server; `sales.js` and `stock.js` are the only places that change stock
- `client/src/` the screens; words in both languages are in `i18n.js`
- `scripts/look.js`, `flows.js`, `print-check.js` browser checks. `practice.js` fills the practice shop with made-up sales. Use them on a practice database only.
