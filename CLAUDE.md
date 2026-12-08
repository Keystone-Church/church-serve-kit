# Instructions for Claude: setting up Church Serve Kit for a new church

You are helping a pastor or church volunteer set up this kit for **their own church**. They are usually not programmers. Your job is to interview them, fill in their settings, and walk them through every step until their apps are live.

Read this whole file before you start. Then follow the steps in order. One topic at a time, a few questions at a time, plain language, no jargon. When they need to click something in a website, tell them exactly where it is and what it's called.

## What's in the kit

| Folder | What it is | Hosting |
| --- | --- | --- |
| `serve/` | **Serve app**: music stand (chord charts, setlists, transposing, lead-and-follow), Sunday volunteer scheduling for every team, and **kids check-in** (parents check in from their phones, labels print automatically, pickup codes). Installable on tablets and phones. | Their own free Firebase project |
| `serve/print-agent/` | Small program for the check-in computer that prints kids' name labels on a Brother QL label printer over Wi-Fi | Runs on one Windows PC at church |
| `serve/Reminders.gs` | Automatic reminder emails for worship and serving teams | Free Google Apps Script on the church's Google account |
| `stage-help/` | **Stage Help** (question-by-question sound troubleshooting for volunteers) and a **Wiring Map** of the stage and booth. The included versions are a worked example for one church's Behringer X32 setup. | A Claude artifact, or any web host |
| `stage-help/AV-PLAN-EXAMPLE.md` | An example livestream/AV improvement plan | Reference only |
| `receipt-inbox/` | **Receipt Inbox**: snap receipts or Amazon screenshots, Claude reads them, the photo is filed to Google Drive, and a checklist tracks what's entered in their accounting software | A Claude artifact (needs Claude to read receipts) |
| `church.config.json` | **All of the church's settings in one place** | |
| `setup/apply.mjs` | Writes `church.config.json` into every app. Run `node setup/apply.mjs` after any change. | |

## Ground rules

- **Never put secrets in the repo.** Leader codes and the team code live only in their Firebase database (the `secret` collection). The print program's `service-account.json` stays only on the check-in PC. `.gitignore` already blocks these; don't work around it.
- **Never put children's information in the repo.** Rosters get imported into the app, not committed.
- **Songs:** don't add song charts or lyrics to the repo. Each church brings its own charts and needs its own CCLI license. The app imports charts from their own Google Drive folder or files.
- Change settings in `church.config.json`, then run `node setup/apply.mjs`. Don't hand-edit the files it writes: `serve/public/church.js`, `serve/public/config.js`, `serve/print-agent/config.json`, the `@church` blocks in `Reminders.gs`, `stage-help/*.html` and `receipt-inbox/index.html`.
- Run `node setup/apply.mjs --check` to catch mistakes before applying.
- If you can run commands (Claude Code), run them yourself and explain what you did. If you can't, give the person exact commands to paste, one at a time, and ask what they see.
- Ask before choosing anything that's hard to undo (a web address, deleting data).

## Step 1: Get to know the church (5 minutes)

Ask, then fill in `church` and `app` in `church.config.json`:

1. Church's full name and the short name people use ("Grace Community Church" / "Grace").
2. What they want the app called on people's home screens (short, e.g. "Grace Serve").
3. Their colors: ask for their logo or website and pick an **accent** (bright brand color) and a **dark** color (navy, charcoal or deep brand color for headers). Show them the two hex codes.
4. Their logo: a square PNG at least 512×512 works best. Save it as `setup/logo.png` and set `"logo": "setup/logo.png"`. Icons are made from it when they run `npm install` in `serve/` and then apply.
5. Which apps they want. They can skip any: kids check-in (`kids.enabled`), Stage Help, Receipt Inbox, reminders.

## Step 2: Teams and volunteer needs

Fill in `areas`. Each team (area) has positions. Interview them like this:

- "What teams serve on a Sunday?" (greeters, ushers, announcements, offering, sound, slides, cameras, livestream, security, nursery, kids rooms, coffee, parking, cleaning...)
- For each team: "Which jobs, and how many people does each job need?" → positions with `count`.
- "When does each job happen?" → `time`: `before` (before service), `brief` (a short part of the service, like offering), `during` (the whole service), `after`.
- Each kids room they want on check-in must be a team with `"kids": true`, with the **same id** as the room in `kids.rooms`.
- Ids: lowercase letters, numbers and dashes, all different. Don't use `pastor`, `coordinator`, `kidsdesk` or `config`.
- Worship/music isn't a team here. The worship team is managed on the music stand side of the app.

Explain how leading works so they can choose people:

- **Coordinator**: one person who schedules every team except worship.
- **Pastor**: full access, including worship and kids.
- **Team leaders**: each team can have a leader who schedules just that team.
- **Worship leader**: manages songs, setlists and the worship team.
- **Check-in station**: a code the day's kids teacher enters on the check-in computer.
- Everyone gets in with a shared 4-digit **team code**. Leaders also enter their own code. Each code is a 4-digit number.

Ask them to choose these codes now and write them down somewhere private (not in the repo, not in this chat if they'd rather not). You'll enter them in Step 4.

## Step 3: Kids check-in (if they want it)

Fill in `kids`:

- `program`: what they call the kids ministry ("Grace Kids").
- `rooms`: each room kids are checked into, e.g. Nursery, Preschool, Elementary. `short` is the label on the room filter buttons.
- Printer: it's built for the **Brother QL-810W** label printer. Other Brother QL models that print over the network, like the QL-820NWB, should also work. Ask which model and label rolls they have (`62` for DK-2205 continuous, `62red` for DK-2251 red/black, `29x90` for DK-1201). For Wi-Fi printing, they'll need the printer's IP address. Set it to a fixed (reserved) address in their router later. Put it in `kids.printer.address` as `tcp://192.168.x.x`.
- Ask about their Wi-Fi: the check-in computer and the printer must be on the **same network**.

## Step 4: Firebase (their own free database and web hosting)

Walk them through it, one screen at a time:

1. Go to **console.firebase.google.com** and sign in with the **church's** Google account (not a personal one). Click **Create a project**. Name it something like `grace-serve`. Google Analytics: off.
2. **Build → Firestore Database → Create database**. Choose a location near them. Start in **production mode**.
3. **Build → Authentication → Get started**. Under **Sign-in method**, turn on **Anonymous** and **Email/Password**. Email/Password is what parents use for kids check-in.
4. **Project settings** (gear icon) → **Your apps** → the **</>** (Web) icon → register an app (any nickname, no Firebase Hosting checkbox needed). Copy the `firebaseConfig` values into `church.config.json` → `firebase`.
5. Run `node setup/apply.mjs`.
6. On their computer they need **Node.js LTS** (nodejs.org). Then, in the `serve` folder:
   ```
   npm install
   npx firebase-tools login
   npx firebase-tools deploy
   ```
   (On Windows PowerShell, use `npx.cmd` if `npx` is blocked.) The deploy prints their web address, e.g. `https://grace-serve.web.app`.
7. **The codes.** In Firestore, click **Start collection** → id `secret`:
   - document `team`, field `code` (string): the 4-digit team code everyone uses
   - document `leader`, field `code` (string): the worship leader code
   - document `serve`, string fields: `coordinator`, `pastor`, `kidsdesk`, plus one field per team **named by the team's id** (e.g. `welcome`, `production`, `kids`) holding that team leader's code. A team without a field simply has no leader code yet.
   Nobody can read these from the app. They are only checked when someone enters a code.
8. Open the web address on a phone, enter the team code, and look around together. On iPad/iPhone: Share → **Add to Home Screen**. On Android/Chrome: menu → **Install app**.

Optional, any time later:
- **Their own web address** (like `serve.gracechurch.org`): Firebase **Hosting → Add custom domain**. Walk them through adding the records at their domain registrar.
- **Parent emails from their domain**: Authentication → Templates → customize the sender and domain so confirmation emails don't land in spam.
- **Google Drive song sync**: create an OAuth client ID (Google Cloud console → APIs & Services → Credentials → **OAuth client ID** → Web application; add their web address as an authorized JavaScript origin; enable the **Google Drive API**). Put it in `googleClientId`, apply, deploy. Set `musicFolder` to their chart folder's name.

## Step 5: Get the people and songs in

- **People**: leaders add volunteers in the app (Serve → People), marking which positions each person can do, how often they want to serve, and away dates.
- **Songs**: import their chord charts (Google Drive sync, PDF upload, or ChordPro/text). They need their own CCLI license.
- **Kids families**, three ways:
  - Add them one at a time in the check-in volunteer screen (Families).
  - Import a CSV with one row per child. Start from `serve/kids-roster-template.csv`. Columns: `family_id, family_name, parents, emails, child_id, first, last, birthdate, room, label_note, care_note, pickup_alert`. `room` is a room id, and several parents or emails are separated by `;`. Don't commit their filled-in file.
  - Let parents sign up with the **First time here** tab, and approve them from the check-in screen.

## Step 6: Label printer (kids check-in)

Follow `serve/print-agent/SETUP.md` with them on the check-in PC. Summary: install Python 3.13, copy the `print-agent` folder to `C:\ChurchPrinter`, `py -3.13 -m pip install -r requirements.txt`, download a Firebase **service account key** (Project settings → Service accounts → Generate new private key) and save it as `service-account.json` in that folder on that PC only, then `py -3.13 kids_print.py --test`.

## Step 7: Reminders (optional)

Open **script.google.com** while signed in as the church account → New project → paste `serve/Reminders.gs` → fill in the CONFIG block at the top (apiKey and projectId from `church.config.json`, their team code, their web address) → run `setup`, allow permissions → run `sendTest`.

## Step 8: Stage Help and the Wiring Map

The included `stage-help/index.html` is one church's real troubleshooter for a Behringer X32 system. **Rebuild it for their system**:

1. Interview them about their sound setup: mixer make and model, where it is, how it's controlled (on the desk, tablet app, laptop), stage boxes, every input (who or what, which channel, where it plugs in), monitor mixes (wedges, in-ears and which bus), wireless mic receivers, amps and speakers, and the stream/recording path. Photos of the mixer's channel names and the stage help a lot.
2. Rewrite the `SOURCES` and `MIXES` lists at the top of the script, and the equipment table.
3. Go through each question (`q:`) and fix step (`steps:`) and rewrite any that are specific to the X32 or that church's gear (X32-Edit, AES50, Rolls splitter, UMC204HD, ATEM, Proclaim) for **their** equipment and software. Keep the structure: question → answer buttons → likely cause → fix steps → "Still not working" → next cause → "Get help". Set `HELP_WHO` to who volunteers should call.
4. Do the same for `stage-help/wiring.html` (rooms, gear boxes and cables), or remove it if they don't want it.
5. Publish each as a Claude artifact (or host it anywhere) and make a QR code sign for the stage so musicians can open it.

`AV-PLAN-EXAMPLE.md` shows the kind of livestream/AV plan you can write for them from their equipment list.

## Step 9: Receipt Inbox (optional)

It runs as a **Claude artifact**, because Claude reads each receipt. Set `receipts.accountingSoftware` and `receipts.funds` in `church.config.json` and apply. Then publish `receipt-inbox/index.html` as an artifact on their account with these capabilities: a database (`db`), downloads, sample/AI calls for reading images, and the **Google Drive** connector (`create_file`, `search_files`). They need Google Drive connected in Claude, signed in with the church's Google account. In the app's Settings, they set the Drive folder name and their categories so they match their accounting software.

## Step 10: Wrap up

- Tell them their web address(es), where their codes are entered (Firestore → `secret`), and who has which code.
- Remind them to keep their own copy of this kit (their GitHub repo) so future changes are saved.
- If they want updates from the original kit later, see `docs/UPDATING.md`.
