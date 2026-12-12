# Smart Eco Station – Firmware

Sketches that talk to the same Firebase database as the website
(`Desktop/eco station/Nyrc/smart eco station.html`).

| Folder | Board | Job |
|---|---|---|
| `EcoStation_Main/` | ESP32 DevKit | **The one we use.** RFID, MG996R metal-gear flap servo, 2 bin ultrasonics, 1 ultrasonic "eyes" above the flap, moisture sensor (wet/dry), LCD, Wi-Fi → Firebase. The ESP32 runs from the computer's USB; the servos from a 5 V 5 A adapter. The two servo-driven compactors (one MG996R per bin) are planned in `project-files/plans/FINAL_NATIONALS_STACK.md` section 11 and not in the sketch yet. Wiring: [WIRING.md](WIRING.md) |
| `Backup_Camera/` | ESP32-CAM | Camera sketches. The current live-feed sketch for the GC2145 camera is in `project-files/sketches/Backup_Camera/`. See [Backup_Camera/README.md](Backup_Camera/README.md) |

## Wiring (ESP32 DevKit)

| Part | Pin | ESP32 |
|---|---|---|
| RC522 RFID (3.3 V!) | SDA/SS · SCK · MOSI · MISO · RST | 5 · 18 · 23 · 19 · 27 |
| I2C LCD 16×2 | SDA · SCL | 21 · 22 |
| Flap servo MG996R (signal, orange) | SIG | 13 (red to the 5 V 5 A adapter, brown to GND) |
| WET compactor servo MG996R | SIG | 17 (planned, same power as the flap servo) |
| DRY compactor servo MG996R | SIG | 4 (planned, same power as the flap servo) |
| Ultrasonic – WET bin | TRIG · ECHO | 32 · 33 |
| Ultrasonic – DRY bin | TRIG · ECHO | 25 · 14 |
| Ultrasonic – EYES (above flap) | TRIG · ECHO | 26 · 35 |
| Moisture sensor | AO · VCC · GND | 34 · 16 · GND |
| Buzzer (optional) | + | 4 in the sketch now; moves to 2 when the DRY compactor is wired |

- HC-SR04 ECHO outputs 5 V → use a 1 kΩ / 2.2 kΩ divider before the ESP32 pin (1 kΩ on the ECHO side, 2.2 kΩ to GND).
- Power: the computer's USB cable into the ESP32. VIN feeds the LCD and ultrasonics; 3V3 feeds the RC522. The 3 MG996R servos run from a 5 V 5 A adapter whose GND is joined to the ESP32's GND, with a 1000 µF capacitor at each servo plug, so a servo moving doesn't restart the ESP32 (WIRING.md section 1a).
- All grounds must be connected together.
- Switch on with the flap **empty and dry**: the station measures it at boot. Calibrate the moisture threshold with WIRING.md section 4.

## Setup

1. **Libraries** (Library Manager): `ESP32Servo`, `LiquidCrystal I2C`, `MFRC522`.
   Upload `EcoStation_Main` (board: ESP32 Dev Module).
2. **Main sketch:** set `WIFI_SSID`, `WIFI_PASSWORD`, `STATION_ID`, `BIN_DEPTH_CM`.
   If your Firebase rules block unauthenticated writes, put a database secret in `FIREBASE_AUTH`.
3. Register cards on the website's Authority Portal. No card UIDs are written in
   the sketch: the station looks every tap up in Firebase `/users`, so a card works
   the moment it is registered (no re-upload). To add a new card, tap it at the
   station: the LCD shows **Not registered** plus its UID (e.g. `41 9E FE 03`), and
   the portal lists it under **Cards tapped but not registered**. Click it, type the
   name, press Register. The UID format (capitals, a space between bytes) is the
   same on the ESP32 and the website, and the website tidies typed UIDs
   (`419efe03` becomes `41 9E FE 03`).

## What goes to Firebase

- `/users/{UID}/points` – +10 per sorted item
- `/bins/STATION-01` – `{ zone, columns: { wet, dry }, updated }` every 15 s → Authority Portal bin cards (warning ≥75 %, critical ≥95 %)
- `/logs` – scans, rewards and "bin full" alerts → portal event feed
