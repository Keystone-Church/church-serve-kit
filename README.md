# Church Serve Kit

Free apps for running Sunday at a small church, built and used at Keystone Church and shared so other churches can set them up for themselves.

- **Serve app**: a music stand for the worship team (chord charts, setlists, transposing, capo, lead-and-follow page turns), Sunday volunteer scheduling for every team (availability, double-booking warnings, replacement suggestions, personal links) and **kids check-in** (parents check in from their phones, name labels print automatically, pickup codes, allergy notes). It installs on tablets and phones like a regular app.
- **Label printer program** for kids check-in (Brother QL label printers over Wi-Fi).
- **Reminder emails** for worship and serving teams.
- **Stage Help**: a step-by-step sound troubleshooter for musicians and volunteers, plus a **Wiring Map** of the stage and booth.
- **Receipt Inbox**: snap a receipt, Claude reads it, the photo is filed in Google Drive and a checklist tracks what's entered in your bookkeeping.

Everything runs on free tiers: your own Firebase project for the Serve app, and Google Apps Script for reminders. Each church has its own copy and its own database. Nothing is shared between churches.

## Getting started (with Claude)

The easiest way is to let Claude walk you through it. Every church's teams, kids rooms and sound system are different, and Claude will ask about yours and set things up to match.

1. On this page, click **Use this template → Create a new repository** to make your own copy. Private is fine.
2. Open Claude (Claude Code, or a claude.ai chat with your new GitHub repository connected) and say:

   > Set up this kit for my church.

3. Claude follows [CLAUDE.md](CLAUDE.md): it asks about your church, teams, volunteers, kids rooms and sound system, fills in `church.config.json`, and walks you through creating your free Firebase project and putting the app online. Plan on about an hour for the Serve app. You can add the other apps later.

## Doing it yourself

1. Fill in [`church.config.json`](church.config.json).
2. Run `node setup/apply.mjs` (needs Node.js).
3. Follow steps 4 to 9 in [CLAUDE.md](CLAUDE.md). They're written so a person can follow them too.

## What's where

| Path | What |
| --- | --- |
| `church.config.json` | All your church's settings: name, colors, teams and positions, kids rooms, printer, Firebase |
| `setup/apply.mjs` | Writes your settings into every app. Run it after any change. |
| `serve/` | The Serve app (deploys to Firebase Hosting) |
| `serve/print-agent/` | Kids label printer program, see [SETUP.md](serve/print-agent/SETUP.md) |
| `serve/Reminders.gs` | Reminder emails (Google Apps Script) |
| `stage-help/` | Stage Help troubleshooter, Wiring Map and an example AV plan |
| `receipt-inbox/` | Receipt Inbox (runs as a Claude artifact) |
| `docs/UPDATING.md` | Getting improvements from the original kit later |

## A few things to know

- **Codes stay out of the repo.** The team code and leader codes are entered in your Firebase database, where the app can check them but nobody can read them.
- **Kids' information never goes in the repo.** Rosters are imported into the app.
- **Songs:** bring your own charts, under your own CCLI license. None are included.
- **No warranty.** This is volunteer-built software shared freely (MIT license). Test it before your first Sunday, especially kids check-in.
