# Stage Help and Wiring Map

- `index.html`: **Stage Help**. Volunteers pick a problem ("no sound from a mic", "can't hear myself", "stream has no sound"), answer a few questions, and get the likely cause and the fix, step by step. "Still not working" moves to the next likely cause, and finally to who to call.
- `wiring.html`: **Wiring Map**. A map of the stage, booth and other rooms, with every cable. Tap a cable to trace it.
- `AV-PLAN-EXAMPLE.md`: an example livestream and AV improvement plan.

These are a **worked example** from one church's real setup (two Behringer X32 Rack mixers, X32-Edit, an ATEM Mini, OBS and Proclaim). The structure works for any system, but the questions and fixes need to match your gear.

To make yours, ask Claude: *"Rebuild Stage Help for our sound system"*, and it will interview you (see ../CLAUDE.md, step 8). To edit by hand, start with the `SOURCES` and `MIXES` lists near the top of the script in `index.html`.

Each page is a single HTML file: publish it as a Claude artifact, or put it on any web host, and post a QR code on the stage.
