# Smart Eco Station

A cardboard model (about 30 x 30 x 15 cm) of a smart waste station: tap an RFID card, drop your
waste, and the station sorts it into WET, DRY or METAL and adds points to your card in Firebase.

## What's where
| Path | What it is |
|---|---|
| `smart eco station.html` | Public website (Vercel project `smart-eco-station`) |
| `certificates.js`, `vendor/jspdf.umd.min.js` | "My certificates" on the Rewards page and the PDF maker (jsPDF 4.2.1, MIT) |
| `authority/authority.html` | PIN-protected Authority Portal: register / delete cards, adjust points, bin levels, live log (its own Vercel project) |
| `NYRC 2627/` | Firmware README, wiring, components and Firebase rules |
| `project-files/sketches/` | Arduino sketches: `EcoStation_Main` (ESP32), `EcoStation_Camera` (ESP32-CAM, Groq counting), `EcoStation_Solar_Station`, `EcoStation_Weather_Box` (Uno), plus `Backup_Camera/` testers |
| `project-files/models/` | 3D models: `Cardboard_Station_3D` (whole station) and `Print_Ready_Parts` (ultrasonic bracket STL) |
| `project-files/plans/` | Nationals plans (`FINAL_NATIONALS_STACK.md` is the latest) |
| `project-files/wiring/`, `charts/`, `presentation/` | Wiring notes, poster charts, the deck |
| `project-files/video/` | 2D explainer video (MP4) and its HTML Canvas source |

## Where we track work
Planning, issues and comments live in the **EcoPulse** project in Linear (Nova workspace). Its *Decisions log* is the source of truth when files disagree. Put the issue key in the branch name or PR title (for example `NOV-14: compactor angles`) so the PR links itself.

## Current stack
ESP32 DevKit brain (computer USB) · RC522 RFID · 16x2 I2C LCD · ultrasonic "eyes" · moisture
sensor decides wet/dry · ESP32-CAM (GC2145) live view, mainly for dry waste · MG996R metal-gear servo
tipping a double-layer cardboard flap (taped, no acrylic) · inductive metal sensor + side metal tray with IR drop check ·
2 bin-fill ultrasonics · 2 servo-driven compactors (one MG996R metal-gear servo per bin swings a
press plate) · 5 V 5 A servo supply, common GND ·
separate Arduino Uno weather box (analog MQ-135 air quality only, GOOD / OK / BAD, LCD 2) · solar panel for display only.

No longer used: SG90 servo, load cell / HX711, bag splitter, threaded-rod compactor, rain sensor, solenoid,
buttons, 12 V supply, perfboard.

## Certificates
Points come from `/users/<UID>/points` (10 points = one item sorted; one metal piece is also 10).
On the Rewards page, **My certificates** looks a card up by UID or name, reads its points fresh from
Firebase, cross-checks them against the `reward` entries in `/logs`, and lists every tier.

| Tier | Points | About |
|---|---|---|
| Green Beginner | 50 | 5 items |
| Eco Starter | 250 | 25 items |
| Recycling Champion | 500 | 50 items |
| Sustainability Leader | 1000 | 100 items |
| Climate Hero | 2500 | 250 items |
| Planet Guardian | 5000 | 500 items |

Tiers live in `CERT_TIERS` in `smart eco station.html` (the dashboard bars and the wheel use the same list).
Points are re-read at download time. Each earned certificate downloads as an A4 PDF that is one
flattened 300 dpi image (no selectable text) and is encrypted with print-only permissions and a
random, discarded owner password. It carries a certificate number made from the card UID and tier.
The cross-check is shown, not enforced: the log matches by name and may have been cleared, so the
database balance decides.
