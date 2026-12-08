"""Kids Check-In: label printer program for the check-in computer.

Watches today's check-ins in the Serve app's database and prints a name label for every
child the moment they're checked in (by a parent's phone or at the desk). Also prints
reprints, parent pickup tags and test labels that a leader sends from the volunteer screen.

    python kids_print.py              run it (leave the window open, or use start-printer.bat)
    python kids_print.py --preview    save sample labels as PNG files, print nothing
    python kids_print.py --test       print one sample label without touching the database
    python kids_print.py --usb        list Brother printers connected by USB

Settings are in config.json next to this file.
"""
import datetime, json, os, queue, socket, sys, threading, time, traceback

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = {
    "service_account": "service-account.json",
    "printer": "usb://0x04f9:0x209c",    # Brother QL-810W on USB; "tcp://192.168.1.50" on Wi-Fi; "windows:<printer name>" for a Windows printer
    "model": "QL-810W",
    "label": "62red",                    # 62red (DK-2251 black/red), 62 (DK-2205 black), 29x90 (DK-1201 address labels)
    "title": "Kids",
    "rooms": {"kids": "Kids"},          # room id -> name printed on the label (setup/apply.mjs fills this in)
}
try:
    with open(os.path.join(HERE, "config.json"), encoding="utf-8") as f:
        CFG.update(json.load(f))
except FileNotFoundError:
    pass

from PIL import Image, ImageDraw, ImageFont

ROOMS = CFG.get("rooms") or {"kids": "Kids"}
RED = (220, 0, 0)

def log(*a):
    print(datetime.datetime.now().strftime("%H:%M:%S"), *a, flush=True)

# ---------------------------------------------------------------- fonts
def _font_path(bold):
    names = ["arialbd.ttf", "Arial Bold.ttf", "DejaVuSans-Bold.ttf"] if bold else ["arial.ttf", "Arial.ttf", "DejaVuSans.ttf"]
    dirs = [os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts"), "/usr/share/fonts/truetype/dejavu", "/Library/Fonts", HERE]
    for d in dirs:
        for n in names:
            p = os.path.join(d, n)
            if os.path.exists(p):
                return p
    return None

def font(size, bold=True):
    p = _font_path(bold)
    return ImageFont.truetype(p, size) if p else ImageFont.load_default(size)

def fit(draw, text, max_w, start, bold=True, min_size=18):
    s = start
    while s > min_size:
        f = font(s, bold)
        if draw.textlength(text, font=f) <= max_w:
            return f
        s -= 2
    return font(min_size, bold)

# ---------------------------------------------------------------- label pictures
def canvas():
    """A white label in the printer's own pixels (landscape: wide x tall)."""
    lab = CFG["label"]
    if lab == "29x90":
        return Image.new("RGB", (991, 306), "white")           # 90 x 29 mm
    if str(CFG["printer"]).startswith("windows:"):
        return Image.new("RGB", (1050, 338), "white")          # DYMO 30252, 3.5 x 1.125 in at 300 dpi
    return Image.new("RGB", (696, 420), "white")               # 62 mm wide, 36 mm long

def has_red():
    return CFG["label"] == "62red"

def child_label(c):
    img = canvas(); d = ImageDraw.Draw(img); W, H = img.size
    m = int(W * 0.03); code_w = int(W * 0.27)
    left_w = W - code_w - 3 * m
    first = (c.get("first") or "").strip() or "?"
    last = (c.get("last") or "").strip()
    room = ROOMS.get(c.get("room"), c.get("room") or "")
    date = datetime.date.fromisoformat(c["date"]).strftime("%a %b %-d" if os.name != "nt" else "%a %b %#d") if c.get("date") else ""
    note = (c.get("label") or "").strip()
    y = m
    f1 = fit(d, first, left_w, int(H * 0.30)); d.text((m, y), first, font=f1, fill="black"); y += f1.size + int(H * 0.02)
    if last:
        f2 = fit(d, last, left_w, int(H * 0.13), bold=False); d.text((m, y), last, font=f2, fill="black"); y += f2.size + int(H * 0.04)
    line = f"{room}  ·  {date}"; f3 = fit(d, line, left_w, int(H * 0.085)); d.text((m, y), line, font=f3, fill="black")
    if note:
        band_h = int(H * 0.2); top = H - m - band_h
        fn = fit(d, note, left_w - 24, int(band_h * 0.62))
        if has_red():
            d.rectangle([m, top, m + left_w, top + band_h], fill=RED)
            d.text((m + 12, top + (band_h - fn.size) // 2 - 2), note, font=fn, fill="white")
        else:
            d.rectangle([m, top, m + left_w, top + band_h], fill="black")
            d.text((m + 12, top + (band_h - fn.size) // 2 - 2), note, font=fn, fill="white")
    # pickup code box on the right
    x0 = W - m - code_w; d.rounded_rectangle([x0, m, W - m, H - m], radius=18, outline="black", width=5)
    fs = font(int(H * 0.075), True); t = "PICKUP"; d.text((x0 + (code_w - d.textlength(t, font=fs)) / 2, m + int(H * 0.08)), t, font=fs, fill="black")
    code = c.get("code") or ""
    fc = fit(d, code, code_w - 44, int(H * 0.22))
    d.text((x0 + (code_w - d.textlength(code, font=fc)) / 2, (H - fc.size) / 2 + int(H * 0.04)), code, font=fc, fill="black")
    return img

def parent_tag(job):
    img = canvas(); d = ImageDraw.Draw(img); W, H = img.size; m = int(W * 0.03)
    f = font(int(H * 0.1), True); d.text((m, m), "PARENT PICKUP TAG", font=f, fill=RED if has_red() else "black")
    names = ", ".join(job.get("names") or [])
    fn = fit(d, names, W - 2 * m, int(H * 0.12), bold=False); d.text((m, m + f.size + 8), names, font=fn, fill="black")
    code = job.get("code") or ""
    fc = fit(d, code, W - 2 * m, int(H * 0.38)); d.text(((W - d.textlength(code, font=fc)) / 2, int(H * 0.36)), code, font=fc, fill="black")
    fs = font(int(H * 0.07), False); t = "Show this tag at pickup"; d.text((W - m - d.textlength(t, font=fs), H - m - fs.size), t, font=fs, fill="black")
    return img

def test_label():
    return child_label({"first": "Test", "last": "Label", "room": "kids", "label": "ALLERGY: sample", "code": "K7Q2", "date": datetime.date.today().isoformat()})

# ---------------------------------------------------------------- printing
def to_printer(img):
    p = str(CFG["printer"])
    if p.startswith("windows:"):
        return print_windows(img, p.split(":", 1)[1])
    from brother_ql.conversion import convert
    from brother_ql.backends.helpers import send
    from brother_ql.raster import BrotherQLRaster
    qlr = BrotherQLRaster(CFG["model"]); qlr.exception_on_warning = True
    # 62 mm tape: the picture is already 696 px across the tape. 29x90: turn the 90 mm side along the feed.
    rotate = "90" if CFG["label"] == "29x90" else "0"
    instr = convert(qlr=qlr, images=[img], label=CFG["label"], rotate=rotate, threshold=70.0, dither=False,
                    compress=True, red=has_red(), dpi_600=False, hq=True, cut=True)
    if p.startswith("tcp://"):
        return send_network(instr, p[6:])
    if p.startswith("usb://"):
        _libusb_on_path()
    res = send(instructions=instr, printer_identifier=p, backend_identifier="pyusb", blocking=True)
    if isinstance(res, dict) and res.get("outcome") == "error":
        raise RuntimeError(f"Printer reported an error: {res.get('printer_state')}")

def send_network(data, address):
    """Send one label over Wi-Fi and wait for the printer to say it finished.
    (brother_ql's own network sender hangs up right away, which on a weak Wi-Fi link
    can cut a label off halfway and leave the printer flashing red.)"""
    import socket
    from brother_ql.reader import interpret_response
    host, _, port = address.partition(":")
    s = socket.create_connection((host, int(port or 9100)), timeout=15)
    try:
        s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        s.sendall(data)
        s.settimeout(1.0)
        buf, start, heard = b"", time.time(), False
        while time.time() - start < 20:
            try:
                chunk = s.recv(256)
            except socket.timeout:
                if heard and time.time() - start > 3:
                    break            # it answered and has gone quiet: done
                if not heard and time.time() - start > 8:
                    break            # no status at all: give the printer time, then move on
                continue
            if not chunk:
                break                # printer closed the connection
            heard = True
            buf += chunk
            while len(buf) >= 32:
                status, buf = buf[:32], buf[32:]
                try:
                    r = interpret_response(status)
                except Exception:
                    continue
                if r.get("errors"):
                    raise RuntimeError("Printer reported: " + ", ".join(r["errors"]))
                if r.get("status_type") == "Printing completed":
                    return
    finally:
        try:
            s.shutdown(socket.SHUT_WR)
            s.settimeout(2.0)
            while s.recv(256):       # read what's left so the connection closes gently
                pass
        except Exception:
            pass
        s.close()

def _libusb_on_path():
    """Let pyusb find the libusb DLL that comes with the libusb-package download (Windows has none built in)."""
    if getattr(_libusb_on_path, "done", False):
        return
    try:
        import libusb_package
        lib = str(libusb_package.get_library_path())
        os.environ["PATH"] = os.path.dirname(lib) + os.pathsep + os.environ.get("PATH", "")
        if hasattr(os, "add_dll_directory"):
            os.add_dll_directory(os.path.dirname(lib))
    except Exception as e:
        log("libusb not found (pip install libusb-package):", e)
    _libusb_on_path.done = True

def list_usb():
    _libusb_on_path()
    import usb.core
    found = list(usb.core.find(find_all=True, idVendor=0x04F9))
    if not found:
        print("No Brother printer found on USB. Is it plugged in and on? Did Zadig switch it to WinUSB?")
    for d in found:
        print(f"Found Brother device usb://0x{d.idVendor:04x}:0x{d.idProduct:04x}")

def print_windows(img, name):
    import win32print, win32ui                     # pip install pywin32
    from PIL import ImageWin
    hdc = win32ui.CreateDC(); hdc.CreatePrinterDC(name)
    pw, ph = hdc.GetDeviceCaps(8), hdc.GetDeviceCaps(10)   # printable width/height in printer dots
    im = img
    if (pw < ph) != (im.width < im.height):
        im = im.rotate(90, expand=True)
    scale = min(pw / im.width, ph / im.height)
    w, h = int(im.width * scale), int(im.height * scale)
    hdc.StartDoc(CFG["title"] + " label"); hdc.StartPage()
    ImageWin.Dib(im.convert("RGB")).draw(hdc.GetHandleOutput(), (0, 0, w, h))
    hdc.EndPage(); hdc.EndDoc(); hdc.DeleteDC()

# ---------------------------------------------------------------- the database side
def run():
    import firebase_admin
    from firebase_admin import credentials, firestore
    from google.cloud.firestore_v1.base_query import FieldFilter
    sa = CFG["service_account"]; sa = sa if os.path.isabs(sa) else os.path.join(HERE, sa)
    firebase_admin.initialize_app(credentials.Certificate(sa))
    db = firestore.client()
    work = queue.Queue(); state = {"status": "ok", "message": "", "printed": 0}
    queued = set()

    def heartbeat():
        try:
            db.document("kidsSettings/printer").set({"seen": firestore.SERVER_TIMESTAMP, "status": state["status"], "message": state["message"],
                "host": socket.gethostname(), "printer": str(CFG["printer"]), "label": CFG["label"], "printedToday": state["printed"]})
        except Exception as e:
            log("Couldn't reach the database:", e)

    def enqueue(kind, ref):
        key = (kind, ref.id)
        if key not in queued:
            queued.add(key); work.put((kind, ref, 0))

    def watch(date):
        q1 = db.collection("kidsCheckins").where(filter=FieldFilter("date", "==", date)).where(filter=FieldFilter("printed", "==", False))
        q2 = db.collection("kidsPrint").where(filter=FieldFilter("date", "==", date)).where(filter=FieldFilter("done", "==", False))
        w1 = q1.on_snapshot(lambda docs, ch, rt: [enqueue("checkin", d.reference) for d in docs])
        w2 = q2.on_snapshot(lambda docs, ch, rt: [enqueue("job", d.reference) for d in docs])
        return [w1, w2]

    def do(kind, ref):
        snap = ref.get()
        if not snap.exists:
            return
        x = snap.to_dict()
        if kind == "checkin":
            if x.get("printed"):
                return
            to_printer(child_label(x))
            ref.update({"printed": True, "printedAt": firestore.SERVER_TIMESTAMP})
            log("Printed", x.get("first"), x.get("last"), "·", x.get("room"))
        else:
            if x.get("done"):
                return
            t = x.get("type")
            if t == "child":
                c = db.document("kidsCheckins/" + x.get("ref", "")).get()
                if c.exists:
                    to_printer(child_label(c.to_dict())); log("Reprinted", c.to_dict().get("first"))
            elif t == "parent":
                to_printer(parent_tag(x)); log("Printed parent tag", x.get("code"))
            elif t == "test":
                to_printer(test_label()); log("Printed test label")
            ref.update({"done": True, "doneAt": firestore.SERVER_TIMESTAMP})
        state["printed"] += 1

    def worker():
        while True:
            kind, ref, tries = work.get()
            try:
                do(kind, ref)
                queued.discard((kind, ref.id))
                if state["status"] != "ok":
                    state.update(status="ok", message=""); heartbeat()
            except Exception as e:
                msg = f"{type(e).__name__}: {e}"
                log("Print problem:", msg)
                state.update(status="error", message=f"Last label didn't print ({msg}). Check the printer is on, has labels and is on Wi-Fi.")
                heartbeat()
                time.sleep(min(60, 5 * (tries + 1)))
                work.put((kind, ref, tries + 1))

    threading.Thread(target=worker, daemon=True).start()
    log(f"{CFG['title']} printer program started. Printer: {CFG['printer']}  Labels: {CFG['label']}")
    date = None; watchers = []; last_beat = 0
    while True:
        today = datetime.date.today().isoformat()
        if today != date:
            for w in watchers:
                try: w.unsubscribe()
                except Exception: pass
            date = today; state["printed"] = 0; watchers = watch(date)
            log("Watching check-ins for", date)
        if time.time() - last_beat > 60:
            heartbeat(); last_beat = time.time()
        time.sleep(5)

if __name__ == "__main__":
    if "--preview" in sys.argv:
        today = datetime.date.today().isoformat()
        child_label({"first": "Maya", "last": "Rivera", "room": "kids", "label": "ALLERGY: peanut", "code": "A6NC", "date": today}).save(os.path.join(HERE, "preview-child.png"))
        child_label({"first": "Leo", "last": "Rivera", "room": list(ROOMS)[-1], "label": "", "code": "A6NC", "date": today}).save(os.path.join(HERE, "preview-child-2.png"))
        parent_tag({"code": "A6NC", "names": ["Maya", "Leo"]}).save(os.path.join(HERE, "preview-parent-tag.png"))
        print("Saved preview-child.png, preview-child-2.png and preview-parent-tag.png")
    elif "--usb" in sys.argv:
        list_usb()
    elif "--test" in sys.argv:
        to_printer(test_label()); print("Sent a test label to", CFG["printer"])
    else:
        while True:
            try:
                run()
            except KeyboardInterrupt:
                break
            except Exception:
                traceback.print_exc(); log("Restarting in 30 seconds…"); time.sleep(30)
