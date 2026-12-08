# Kids check-in label printer: setup

This program runs on the check-in computer. It watches the day's check-ins and prints a name label for each child as soon as they're checked in, from a parent's phone or at the desk. It also prints parent pickup tags, reprints and test labels.

Built for the Brother **QL-810W** label printer. Other Brother QL models that print over the network, like the QL-820NWB, should also work. No Brother driver is needed: the program sends labels straight to the printer over Wi-Fi.

## 1. Printer

- Load the label roll and turn the printer on.
- If it has an **Editor Lite** light (QL-810W/820NWB), turn it off: hold the Editor Lite button until the green light goes out.
- Connect the printer to the same Wi-Fi as the check-in computer (Brother's instructions for your model, or the WPS button).
- Find its IP address (print a settings page by holding the cut button, or look in your router's app). In your router, **reserve** that address so it never changes.
- That address goes in `church.config.json` → `kids.printer.address` as `tcp://192.168.x.x`. Run `node setup/apply.mjs` so it lands in `config.json` here.

## 2. Python (one time)

- Install **Python 3.13** from python.org (on Windows, "Windows installer (64-bit)"). Tick **Add python.exe to PATH**.
- Every command below uses `py -3.13` so it always picks that Python.

## 3. This folder

- Copy this whole `print-agent` folder to the check-in computer, for example to `C:\ChurchPrinter`.
- In that folder, right-click an empty spot → **Open in Terminal**, and run:

      py -3.13 -m pip install -r requirements.txt

## 4. Settings: config.json

Made for you by `setup/apply.mjs`. To check it:

- `printer`: `tcp://<printer IP>` for Wi-Fi, or `usb://0x04f9:0x209c` for a QL-810W on USB (USB on Windows also needs the WinUSB driver from Zadig).
- `label`: `62` for DK-2205 rolls, `62red` for DK-2251 (allergies print in red), `29x90` for DK-1201 address labels.
- `rooms`: your kids room ids and the names printed on labels.

## 5. Database key (one time)

- Firebase console → your project → gear icon → **Project settings** → **Service accounts** → **Generate new private key**.
- Save the file in this folder as `service-account.json`.
- Keep it **only on this computer**. Never email it, put it on a shared drive or commit it to GitHub. Anyone with it can read your kids' information.

## 6. Try it

    py -3.13 kids_print.py --preview     saves sample labels as PNG files, prints nothing
    py -3.13 kids_print.py --test        prints one sample label
    start-printer.bat                     runs it for real

The volunteer check-in screen shows **Printer ready** within a minute.

## 7. Start it automatically

- Press Win+R, type `shell:startup`, press Enter, and put a shortcut to `start-printer.bat` in that folder.
- Settings → System → Power: never sleep when plugged in.
