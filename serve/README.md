# Serve app

Music stand, Sunday volunteer scheduling and kids check-in, as one installable web app on Firebase.

- Settings come from `../church.config.json`. After changing them run `node ../setup/apply.mjs` (or `npm run apply`), then deploy.
- Deploy: `npm install` once, then `npx firebase-tools deploy` (Windows PowerShell: `npx.cmd firebase-tools deploy`).
- Codes: Firestore → collection `secret` → `team` {code}, `leader` {code}, `serve` {coordinator, pastor, kidsdesk, and one field per team id}. See ../CLAUDE.md, step 4.

| File | What |
| --- | --- |
| `public/index.html` | The main app: music stand and scheduling |
| `public/checkin.html` + `public/checkin.js` | Kids check-in. Parents use `/kids`, volunteers use `/checkin.html#volunteer`. |
| `public/fb.js` | Firebase connection and team-code sign-in |
| `public/church.js`, `public/config.js` | Made by setup/apply.mjs. Don't edit by hand. |
| `source/` | Source for `public/fb.js` and `public/checkin.js`. After changing it: `npm run build`. |
| `firestore.rules` | Who can read and change what |
| `print-agent/` | Label printer program for the check-in computer |
| `Reminders.gs` | Reminder emails (Google Apps Script) |
| `kids-roster-template.csv` | Columns for importing families |
