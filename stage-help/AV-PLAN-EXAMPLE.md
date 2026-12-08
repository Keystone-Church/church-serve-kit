# Example Church Livestream & AV Plan

> This is a real plan from one small church, shared as an example. Your setup will be different. Ask Claude to write your own version from your equipment list (see CLAUDE.md, step 6).

Last updated: Nov 19, 2026

> A real-world plan for a small church running Proclaim, a Blackmagic ATEM Mini, OBS to YouTube Live, and two linked Behringer X32 Rack mixers. Adapt the specifics to your own room.

> **Stage troubleshooting app:** [`troubleshooter/index.html`](troubleshooter/index.html) walks volunteers through problems question by question and ends with the likely cause and fix. Open it in any browser, or edit the `SOURCES` and `MIXES` lists at the top of its script when the setup changes.

## Our system today

The equipment is already good enough for a strong stream. Most of the gains come from settings and a few low-cost parts, not new gear.

| Area | Equipment | Location | What it does |
| --- | --- | --- | --- |
| Main mixer | Behringer X32 Rack with X-USB 32-channel card (IP 192.168.1.2) | Stage-left rack | Mixes all 32 channels and runs the clock |
| Stage box | Second X32 Rack, linked to the main mixer over AES50 A | Stage-right rack | Supplies channels 17–32 and carries outputs 9–12 |
| Amps | 2× Crown XLS1500 (mains, subs), Bose 802-C II controller, 2× Rockville RPA5 (monitors) | Stage racks | Drive the room speakers and wedges |
| Wireless mics | Shure BLX88, Audio-Technica receivers | Stage racks | Handheld and headset mics |
| Mix control | Surface laptop running X32-Edit over a private Wi-Fi access point (no internet) | Booth | Sound mixing only |
| Video switcher | Blackmagic ATEM Mini: CAM 1 center stage, CAM 2 stage left, CAM 3 wide overview, input 4 empty (never use) | Booth | Feeds OBS over USB-C |
| Room video feed | Stream PC display 3 (OBS Program Projector) → OREI UHDS-104 1x4 HDMI splitter → booth Dell monitor, fellowship hall TVs (2), cry room | Booth | Same picture as YouTube: camera, lyrics, scenes |
| Stream computer | One PC running Proclaim and OBS: Ryzen 7 3700X, 16 GB RAM, Radeon RX 570 8 GB, 477 GB SSD, wired Ethernet | Booth | Sanctuary screens and YouTube Live |
| Stream audio | X32 Bus 5 "Live Feed" → Output 5 → Rolls HA243 splitter at the booth → ATEM mic 2 (Rolls out 4) and RadioShack amp (Rolls out 3) | Stage to booth | Audio for the stream |
| Other rooms | RadioShack MPA-200B amp | Booth | Fellowship hall and cry room speakers |
| Lighting | Chauvet DMX LED controller | Booth | Stage lights |

**Signal flow:** stage mics → stage-box X32 → (AES50) → main X32 → amps/speakers; main X32 Bus 5 "Live Feed" → booth → USB audio interface → OBS; 3 cameras → ATEM Mini → (USB) → OBS; Proclaim → (NDI) → OBS lyrics overlay; OBS → YouTube Live.

The USB audio interface is the one new part in the signal path; everything else is already in place.

Both X32 units have a USB card; use the stage-left (main) one for multitrack recording. The AES50 link cable appears unshielded but has caused no clicks or dropouts; replace it with shielded cable when convenient.

## Changes in priority order

Start with the stream audio and the lyrics overlay: together they cost under $100 and change the stream the most.

| # | Change | Why it matters | Approx. cost |
| --- | --- | --- | --- |
| 1 | Tune the Live Feed bus (Bus 5) on the X32 | Vocals and preaching stay clear and even on the stream | Free |
| 2 | USB audio interface at the booth for the Live Feed line | Clean, hum-free audio into OBS instead of the ATEM's 3.5 mm jack | $50–100 |
| 3 | Proclaim lyrics into OBS over NDI, plus proper scenes | Lyrics over the camera shot instead of cutting away to slides | Free |
| 4 | Backup recordings in OBS and on the X32 USB recorder | A clean copy even if the internet or OBS fails | Free |
| 5 | ~~Turn on XMP for the stream PC's RAM~~ Done Nov 19 | RAM now runs at 3200 MT/s instead of 2133 | Free |
| 6 | Replace bare speaker wire on the Crown amps with speakON cables; clean amp fans; bundle and label cables | Prevents shorts, overheating and Sunday-morning surprises | $50–100 |
| 7 | ~~Run Cat6 from the mixer's access point to the booth~~ Tabled Dec 3: Wi-Fi control has been reliable | Would remove Wi-Fi dependence for mixing control | $30–60 + USB Ethernet adapter |
| 8 | Stream Deck with Bitfocus Companion | One button panel for the ATEM, OBS, Proclaim and the X32 | $100–150 |
| 9 | Two room mics aimed at the congregation, sent only to Bus 5 | Online viewers hear the church singing | $100–200 |
| 10 | Front wash lights at about 45° on the pulpit and singers | Faces look clear on camera instead of shadowed | $150–400 |
| 11 | Small PC at the stage-left main mixer running Reaper for 32-track recording | Virtual soundcheck and volunteer training | $60 software + $150–250 PC |
| 12 | Later: budget NVIDIA graphics card for the stream PC | Better stream image quality (NVENC encoder) | $200–300 |

## Progress

| Date | Done |
| --- | --- |
| Dec 3, 2026 | Behringer UMC204HD installed: Rolls out 4 → UMC input 1 (LINE, 48V off) → USB to stream PC; Stream Audio switched to it (Mono); ATEM Mic 2 off. Interactive wiring map added (wiring/index.html) |
| Nov 23, 2026 | Fellowship hall, cry room and booth Dell now fed from the OBS Program Projector (stream PC display 3 into the HDMI splitter); ATEM input 4 emptied; stray-cursor glitch fixed by toggling Proclaim On Air |
| Nov 22, 2026 | First Sunday on the new setup. Stream would not start at first; pressing ATEM CAM 4 sent a green, garbled picture to the fellowship hall. Stream audio moved to the Live scene only. Proclaim outputs reassigned by display number |
| Nov 19, 2026 | Proclaim lyrics overlay over the live camera via NDI; songs set to Foreground Only; ATEM inputs identified; Video Capture fixed (Device Default); XMP on, RAM at 3200 MT/s |
| Nov 18, 2026 | X32 multitrack card routing; OBS 1080p30, x264 6000 kbps, auto-record, scenes and Studio Mode; AES50 link fixed |

Still to do: set UMC204HD gain and lip-sync delay (Sunday Dec 6, before service), Bus 5 Live Feed tuning, a private test stream, verify the dashed cables on the wiring map. Decided against: countdown clock on the stream, Be Right Back scene. Tabled: Cat6 run for mixer control.

## X32 settings

Save a scene first (Library → Scenes) so any change can be undone with one click.

**Current output map (main mixer)**

| Output | Source | Feeds |
| --- | --- | --- |
| 1 | Bus 1 | LF Singer wedge |
| 2 | Bus 2 | IE Bass |
| 3 | Bus 3 | LF Piano wedge |
| 4 | Bus 4 | IE Piano |
| 5 | Bus 5 | Live Feed (stream) |
| 6 | Bus 6 | IE L-Guitar |
| 7–8 | Main L/R | Mains |
| 9–12 | Buses 9–12 | Drum stage, RF Singers, Drums, IE R-Guitar (via AES50 to the stage box) |

Unused and available: Buses 7–8 and Matrix 1–6.

**Changes**

1. **Live Feed (Bus 5) sends:** set every channel's Bus 5 send to post-fader, so muting a mic in the room also mutes it on the stream.
2. **Live Feed balance:** push vocals and Mic 4 "Preach" about 3–6 dB above the room balance; pull drums and guitars back.
3. **Live Feed compressor:** turn on Bus 5 dynamics, ratio about 3:1, threshold set for 3–6 dB of gain reduction on loud songs.
4. **Room mics:** plug two condenser mics into spare inputs and send them only to Bus 5, never to Main L/R.
5. **Multitrack recording:** on Routing → Card, set Card 1–16 to Local 1–16, Card 17–24 to AES50-A 1–8 and Card 25–32 to AES50-A 9–16. Every input then reaches the USB card.
6. **Backup recording:** put a thumb drive in the front USB port and set the recorder source to the Live Feed in X32-Edit's recorder settings. If your firmware only offers Main L/R, use that.

**Other settings to review (seen in the board photos)**

Save and name a scene first (for example "Sunday baseline"), then work through these at a rehearsal, not during a service.

| Area | What I saw | Suggested change |
| --- | --- | --- |
| Gain staging | Several faders sit far below 0 dB: Bass −30.9, Piano −15.8, Left Guitar −14.7, Video −14.1, Mic 4 Preach −14.1 | Lower each channel's preamp gain by about the same amount, then raise its fader toward 0 dB. Do it with the musicians present: in-ear and wedge sends are usually pre-fader, so their monitor mixes will change too |
| Stage box preamps | Channels 17–32 come from the stage-right unit | Checked: the stage box has HA Remote set to AES50 Port A, so the main mixer's Gain controls do set the stage box preamps. Several drum inputs are already at minimum gain, so their low faders are expected and fine. Low drum faders are partly normal (electronic kit with hot line-level outputs), but raise the drums' Bus 5 sends so the stream still hears them |
| Stage box levels | The stage-right unit's own Main L/R meters were hitting red | Check what its Outputs 1–3 carry (Routing → XLR Out on that unit). If its Main L/R feeds nothing, pull that fader down; if it does, lower it until peaks stay out of the red |
| Ch 1 lead vocal dynamics | Compressor threshold at −42 dB | Check the ratio; set the threshold for 3–6 dB of gain reduction on loud phrases (often around −20 to −10 dB) |
| Mutes | Ch 3 and Aux 6 showed muted | Confirm they're meant to be off |
| Output names | Outputs 7 and 8 (Main L/R) have no names | Name them "Main L" and "Main R" so routing pages read clearly |
| AES50 routing | Some AES50-A outputs send the stage box's own inputs back to it, and FX buses 13–16 ride the link | Harmless; leave as is unless you're tidying up |
| Stage box clock | The stage-right unit shows the wrong time (23:42) | Set date and time under Setup → Global so recordings get correct timestamps |
| USB recorder | "No USB drive" on the main mixer | Leave the new thumb drive plugged into the main (stage-left) unit |

## OBS and Proclaim settings

Proclaim sends lyrics to OBS over NDI on the same computer, laid over the ATEM camera feed. Set up and tested Nov 19, 2026.

**Proclaim** (Settings → Display)

1. Virtual screen **Internet output** (Alternate Content, 16:9) carries the livestream version of each slide.
2. Custom output **Livestream NDI** (type NDI) shows Internet output. NDI keeps true transparency, so no green screen or keying is needed.
3. On each song's **Internet output** tab: set the dropdown to **Slide**, click **Remove background**, and move the text to the lower third. The tab then reads "Internet output (Foreground Only)". Songs keep this in the Song Library. The virtual screen itself has no Foreground Only default, so set it per song. Leave announcements, videos and logos on Mirror so the stream shows the full slide.
4. Proclaim must be **On Air** for NDI to send. While not On Air, its outputs can show the Windows desktop picture.
5. Outputs go by Windows display **number**, not name (names shifted after cables moved): 1 = confidence (stage TV) → Confidence; 2 = audience TVs → Slides; 3 = room video feed → **Not used** (OBS owns it); 4 = widescreen → Not used. Check with Settings → Display → Identify displays.
6. Proclaim's own Settings → Video Input stays off, so it doesn't hold the ATEM's USB video.
7. If a mouse cursor ever shows in the lyrics feed and follows the mouse, turn Proclaim's On Air off and back on.

**OBS sources** (scene **Live**, top to bottom)

1. **Proclaim Lyrics**: NDI Source (DistroAV plugin plus the free NDI Runtime), source name YOURCHURCH (Proclaim - Livestream NDI). Its audio is muted in the Audio Mixer. Set Timeout to clear or hide, so a frozen slide never covers the camera.
2. **Video Capture**: device Blackmagic Design (the ATEM Mini over USB), Resolution/FPS Type **Device Default**. "Custom" 1920×1080 at 30 gave a black picture. Fit to screen with Ctrl+F.
3. **Stream Audio**: Audio Input Capture, device **UMC204HD** (input 1), in the **Live** scene only, so PreService and Post Service are silent. **Mono** checked in Advanced Audio Properties (input 1 feeds the left channel only). Gain: loud moments peak −12 to −6 dB in OBS. Sync Offset set by clap test (typically +100–200 ms). The global Mic/Auxiliary Audio device is Disabled in Settings → Audio; ATEM Mic 2 is Off. Keep Desktop Audio muted.
4. Filters on the stream audio: Compressor (ratio 4:1, threshold −18 dB), then Limiter (threshold −3 dB).
5. Sync: clap on camera and set Advanced Audio Properties → Sync Offset until lips and sound line up.

**ATEM Mini inputs**

| Input | Source |
| --- | --- |
| CAM 1 | Center stage |
| CAM 2 | Stage-left view |
| CAM 3 | Wide overview of the stage |
| 4 | **Empty. Never press 4.** A computer feed here garbled the room video on Nov 22. Free for a fourth camera later |

**OBS output** (Settings → Output, Advanced mode)

| Setting | Value |
| --- | --- |
| Video resolution | 1920×1080, 30 fps |
| Stream encoder | x264, "veryfast" preset (AMD HW H.264 also works) |
| Rate control / bitrate | CBR, 6000 kbps |
| Keyframe interval | 2 s |
| Recording format | MKV, with Settings → Advanced → "Automatically remux to mp4" on |
| Auto-record | Settings → General → Output → "Automatically record when streaming" |
| Process priority | Settings → Advanced → Above Normal |

**Scenes** (profile and scene collection: Sunday; Studio Mode on)

| Scene | Contents |
| --- | --- |
| PreService | Logo and "service begins soon" text |
| Live | ATEM camera + Proclaim lyrics overlay (lyrics disappear on blank slides) |
| Post Service | "Thanks for joining" slide |

**Room video (fellowship hall, cry room, booth Dell)**

1. In OBS, right-click the Program picture → **Open Program Projector** → the display that is Windows display 3 (feeds the splitter).
2. OBS Settings → General → **Save projectors on exit**, so it reopens with OBS.
3. If the picture turns green or blocky: AMD Software → Display → display 3 → Pixel Format **RGB 4:4:4 Full RGB**, 1920×1080 at 60 Hz.
4. OBS must be open for these rooms to have a picture; when it is closed they show the desktop wallpaper.
5. The old cable from the ATEM's HDMI OUT is unplugged at the splitter; plug it back into the splitter IN to return to the old setup.

## Stream computer tweaks

The stream PC (Ryzen 7 3700X, 16 GB, RX 570) can handle Proclaim, streaming and recording together after these free changes.

1. **XMP (done Nov 19):** BIOS → M.I.T. → Advanced Memory Settings → Extreme Memory Profile (X.M.P.) → Profile1, F10 to save. RAM now runs at 3200 MT/s. During startup the BIOS may appear on the sanctuary TVs or confidence monitor instead of the main monitor; unplug the other displays first if needed, then check Proclaim's outputs afterward.
2. **Power plan:** set Windows to High performance and turn off sleep.
3. **Windows Update:** set active hours to cover Sunday services so updates never restart the PC mid-service.
4. **Upload speed:** run speedtest.net on this PC; it needs at least 10 Mbps upload for a 6000 kbps stream.
5. **During services:** close web browsers and anything else not needed.
6. **Storage:** about 290 GB free; delete service recordings once they are on YouTube.

## Shopping list

The must-haves come to roughly $250–400; everything else can wait. Prices are approximate estimates, not current quotes.

| Priority | Item | Example | Approx. cost |
| --- | --- | --- | --- |
| Done | USB audio interface | Behringer UMC204HD, installed Dec 3, fed from Rolls output 4 with a TRS-to-dual-TS insert cable | ~$98 |
| Now | speakON speaker cables for the Crown amps | 12–14 gauge, lengths to match current runs | $50–100 |
| Now | Cable ties, velcro straps, labels, USB thumb drive for the X32 backup recording | Assorted | $20–30 |
| Tabled | Cat6 cable, booth to stage access point | 100 ft run + USB-to-Ethernet adapter for the Surface; not needed while Wi-Fi is reliable | $30–60 |
| Soon | Stream Deck | Elgato Stream Deck MK.2 (15 keys) | $100–150 |
| Soon | Two room condenser mics + stands or hangers | Small-diaphragm condenser pair | $100–200 |
| Soon | Front wash lights | Two LED PAR or wash fixtures on DMX | $150–400 |
| Later | Small PC for multitrack recording + Reaper | Used mini PC with USB 2.0 | $210–310 |
| Later | NVIDIA graphics card for the stream PC | RTX 3050 or 4060 class | $200–300 |
| If needed | Shielded AES50 cable | Shielded Cat5e (SF/UTP) with etherCON ends; current cable appears unshielded, no dropouts so far | $30–50 |

## Sunday volunteer checklist

Start 45 minutes before service; the stream goes live 10 minutes before start.

**Before service**

- [ ] Power on the stage racks, then the amps last
- [ ] Open X32-Edit on the Surface and confirm it connects
- [ ] Power on the ATEM Mini and all three cameras; disable camera auto power-off
- [ ] Start Proclaim, load today's service and click On Air (the lyrics overlay only sends while On Air)
- [ ] Start OBS; check the camera, lyrics and audio sources all show
- [ ] Sound check: confirm the Live Feed meter moves in OBS and peaks below −6 dB
- [ ] Clap test for lip sync
- [ ] Insert the thumb drive into the X32 and start the backup recording

**Going live**

- [ ] Switch OBS to the Pre-service scene and click Start Streaming (recording starts automatically)
- [ ] Check the stream on a phone with the volume up

**After service**

- [ ] Switch to Post-service for 2–3 minutes, then Stop Streaming
- [ ] Stop the X32 recording
- [ ] Power down amps first, then the stage racks
