# Smart Eco Station: Wiring

> Updated 25 Dec 2026 to match the sketches on GitHub main:
> `EcoStation_Main` (ESP32 DevKit), `EcoStation_Camera` (ESP32-CAM + Groq AI),
> `EcoStation_Solar_Station` (Arduino Nano) and `EcoStation_Weather_Box` (Arduino Uno).
> Every pin here is the one the code uses. If the code and this page ever disagree, the code wins.

**The build (nationals):** cardboard station about 30 × 30 × 15 cm. No load cell, no bag
splitter, no rain sensor, no DHT22, no 12 V, no acrylic.

| Part | Job |
|---|---|
| ESP32 DevKit | The brain (`EcoStation_Main`) |
| Computer USB | Powers the ESP32 and its sensors |
| 5 V 5 A adapter | Powers the 3 servos and the ESP32-CAM (GND joined to the ESP32's GND) |
| RC522 RFID | Reads the user's card |
| 16×2 I2C LCD (LCD 1) | Messages and fill levels |
| MG996R servo (flap) | Tips the flap into the WET or DRY bin |
| 2 × MG996R servo (compactors) | One per bin: presses the waste down at 70% full |
| 2 × HC-SR04 (bin ultrasonics) | Fill level of the WET and DRY bins |
| 1 × HC-SR04 ("eyes") | Above the flap: sees waste land |
| Moisture sensor | On the flap: wet or dry |
| Inductive sensor LJ18A3-8-Z/BX **5 V** | In the flap: sees metal |
| IR break beam (emitter + receiver) | Side-tray mouth: counts metal drops |
| ESP32-CAM (GC2145 camera) | Live video + Groq AI count (`EcoStation_Camera`) |
| PCF8574T board + 6 LEDs (optional) | Bin fill LEDs: green / blue / red |
| Buzzer (optional) | Beeps |
| Arduino Nano + LCD 3 + solar panel | Solar station (`EcoStation_Solar_Station`), not wired to the ESP32 |
| Arduino Uno + MQ-135 + LCD 2 | Weather box (`EcoStation_Weather_Box`), not wired to the ESP32 |

**Parts you haven't wired yet?** At the top of `EcoStation_Main.ino` there are switches:
`USE_CAMERA`, `USE_GROQ`, `USE_METAL`, `USE_COMPACTORS`, `USE_FILL_LEDS`. Set a switch to
`false` for anything that isn't connected, or the station will look for it.

---

## 1. Power

```
Computer USB ──► ESP32 micro-USB
                    │
                    ├── VIN (≈5 V) ──► breadboard 5 V rail (red)
                    │                     ├── HC-SR04 WET VCC
                    │                     ├── HC-SR04 DRY VCC
                    │                     ├── HC-SR04 EYES VCC
                    │                     ├── LCD 1 VCC
                    │                     ├── inductive sensor brown (+5 V)
                    │                     ├── IR emitter (through its resistor) and IR receiver VCC
                    │                     └── PCF8574 VCC (if used)
                    ├── 3V3 ──► RC522 3.3V   (NOT 5 V)  and the 10 kΩ pull-up for GPIO 39
                    └── GND ──► breadboard GND rail (blue) ──► every module's GND

5 V 5 A adapter + ──► servo rail + ──► red of flap, WET compactor, DRY compactor servos
                                  └──► ESP32-CAM 5V pin
5 V 5 A adapter − ──► servo rail − ──► brown of all 3 servos, ESP32-CAM GND,
                                       AND one wire to the ESP32 GND rail (common GND)
```

- **Common GND is a must.** Without the wire from the adapter's − to the ESP32's GND, the
  servos jitter or don't move.
- **1000 µF capacitor at each servo plug:** long leg to 5 V, striped leg to GND (3 in total).
- **One servo moves at a time.** The code never moves two servos together, never runs a
  compactor during a card session, and never pings the ultrasonics while a servo is powered.
- **Servos are switched off between moves** (no pulses), so they don't buzz or get hot.
- ESP32 keeps restarting when a servo moves? Check the common GND wire first, then try a
  5 V 2 A phone charger instead of the laptop USB.
- Ultrasonic VCC/GND: plug them into the holes right next to where the VIN/GND jumpers
  enter the breadboard (this fixed the "no echo" problem on 17 Nov).

> **Servos not tested yet.** Test them when you build the circuit, one at a time, with small
> moves first (see section 6c).

---

## 2. ESP32 DevKit pins (`EcoStation_Main`)

| Module | Module pin | ESP32 pin | In the code |
|---|---|---|---|
| RC522 RFID | SDA (SS) | GPIO 5 | `RFID_SS_PIN` |
| RC522 RFID | SCK / MOSI / MISO | GPIO 18 / 23 / 19 | SPI |
| RC522 RFID | RST | GPIO 27 | `RFID_RST_PIN` |
| RC522 RFID | 3.3V / GND | **3V3** / GND | |
| LCD 1 (I2C) | SDA / SCL | GPIO 21 / 22 | address `0x27` (try `0x3F`) |
| PCF8574T (optional) | SDA / SCL | GPIO 21 / 22 (same wires as the LCD) | address `0x20` |
| Flap servo MG996R | signal (orange) | GPIO 13 | `SERVO_PIN` |
| WET compactor MG996R | signal (orange) | GPIO 17 | `WET_COMPACT_PIN` |
| DRY compactor MG996R | signal (orange) | GPIO 4 | `DRY_COMPACT_PIN` |
| All servos | red / brown | adapter 5 V / GND | |
| HC-SR04 WET bin | TRIG / ECHO | GPIO 32 / GPIO 33 (divider) | `WET_TRIG_PIN` / `WET_ECHO_PIN` |
| HC-SR04 DRY bin | TRIG / ECHO | GPIO 25 / GPIO 14 (divider) | `DRY_TRIG_PIN` / `DRY_ECHO_PIN` |
| HC-SR04 EYES | TRIG / ECHO | GPIO 26 / GPIO 35 (divider) | `ITEM_TRIG_PIN` / `ITEM_ECHO_PIN` |
| Moisture sensor | AO | GPIO 34 | `MOISTURE_PIN` |
| Moisture sensor | VCC | GPIO 16 (switched on only while reading) | `MOISTURE_PWR` |
| Moisture sensor | GND / DO | GND / not connected | |
| Inductive sensor | black (signal) | GPIO 39 + **10 kΩ pull-up to 3V3** | `METAL_PIN` |
| Inductive sensor | brown / blue | 5 V rail / GND | |
| IR beam receiver | OUT | GPIO 15 | `BEAM_PIN` (internal pull-up) |
| IR beam emitter | + / − | 5 V rail (through its resistor) / GND | always on |
| Buzzer (optional) | + / − | **GPIO 2** / GND | `BUZZER_PIN` |

**Changed on 25 Dec:** the buzzer moved from GPIO 4 to **GPIO 2**, because GPIO 4 now
drives the DRY compactor. If your buzzer is still on 4, move that wire to 2.

**Free pins left:** none you should use. GPIO 0 and 12 are boot pins (don't use), GPIO 1 and
3 are the USB serial, GPIO 36 is spare (input only).

Notes:
- **GPIO 34, 35 and 39 are input-only.** Fine: they only read (AO, ECHO, metal).
- **GPIO 39 has no internal pull-up**, so the inductive sensor needs the 10 kΩ resistor from
  GPIO 39 to 3V3. The sensor pulls the pin LOW when metal is near. If your sensor's black
  wire reads 5 V with no metal near, put it through a 1 kΩ / 2.2 kΩ divider like the ECHO pins.
- **GPIO 2 and 15 are boot pins**, but the forgiving ones. If an upload fails, unplug the
  buzzer while uploading.
- The moisture AO must be on GPIO 32-39 (other analog pins stop working with Wi-Fi on).

### 2a. ECHO voltage divider (all three HC-SR04s)

ECHO gives 5 V; ESP32 pins take 3.3 V. One 1 kΩ + one 2.2 kΩ per sensor.

```
HC-SR04 ECHO ──[ 1 kΩ ]──┬── ESP32 GPIO (33, 14 or 35)
                          │
                      [ 2.2 kΩ ]
                          │
                         GND
```

1 kΩ = brown-black-red, 2.2 kΩ = red-red-red. Don't swap them.

### 2b. Fill LEDs on the PCF8574T (optional, `USE_FILL_LEDS = true`)

| PCF8574 pin | LED |
|---|---|
| P0 / P1 / P2 | WET bin green / blue / red |
| P3 / P4 / P5 | DRY bin green / blue / red |
| P6, P7 | spare |

Each LED: **5 V rail → 330 Ω resistor → LED long leg; LED short leg → PCF pin.** The pin
pulls LOW to light it. Green below 50%, blue 50-69%, red 70% and up.
A0, A1, A2 jumpers all to GND = address `0x20`.

---

## 3. ESP32-CAM (`EcoStation_Camera`)

**No data wires to the ESP32.** The two boards talk over the same Wi-Fi: the main ESP32
finds the camera by its name `ecocam`.

| ESP32-CAM pin | To |
|---|---|
| 5V | 5 V 5 A adapter + |
| GND | adapter − (common GND) |

- **Uploading:** use the MB programmer board, Board = "AI Thinker ESP32-CAM", esp32 board
  package 3.x. The camera clock is **10 MHz** in the code (20 MHz gave error 0x106).
- **Mounting:** in the roof, pointing straight down at the flap, about 20 cm above it, with
  even light. Keep the flap **empty** when the camera starts: it learns the empty flap.
- **Groq key:** `EcoStation_Camera\secrets.h` (next to the .ino), one line:
  `#define GROQ_API_KEY "gsk_..."`. It is never uploaded to GitHub. The camera needs
  internet for Groq (a phone hotspot is fine).
- **Live view:** open the address the camera prints on Serial Monitor (115200) in a browser
  on the same Wi-Fi. The page shows the video, an "item on flap" line and an "Ask Groq AI" button.
- If the main ESP32 can't find `ecocam`, copy the camera's IP into `CAM_IP` in `EcoStation_Main`.

---

## 4. Where things go on the station

```
             ESP32-CAM (roof, looking down)     HC-SR04 EYES (looking down, 10-20 cm up)
                     \/                                    \/
   ┌───────────────────────────────────────────┐
   │  waste lands here                          │ <- flap: double-layer cardboard,
   │  ═══ moisture probe ═══   (O) metal spot   │    covered with tape/plastic, on the
   └──────────────────┬────────────────────────┘    flap MG996R's metal horn
               flap MG996R pivot
     WET bin  ◄──              ──►  DRY bin              side tray (metal) with IR beam
   (compactor servo                (compactor servo       across its mouth
    at the top back edge)           at the top back edge)
```

- **Eyes ultrasonic:** above the middle of the flap, pointing straight down, at least 10 cm away.
- **Moisture probe:** flat on the flap, forks facing up, where the waste lands. Leave the
  wires loose so the flap can tip both ways.
- **Inductive sensor:** in an 18 mm hole in the flap, face **flush** with the top, held by
  its two nuts. Mark a ring around it ("metal check spot"). It senses steel at about 8 mm and
  aluminium cans at only about a third of that, so the can must sit right on the spot.
- **IR beam:** emitter on one side of the side tray's mouth, receiver opposite, about 3 cm
  below the rim.
- **Bin ultrasonics:** at the top of each bin, pointing straight down.
- **Compactors:** each MG996R on a stiff mount on the divider or back wall, shaft at the top
  back edge of its bin. The shaft is the hinge of the press plate, which parks upright so it
  doesn't block the bin ultrasonic or falling waste. Screw the metal horn to the plate.
- **Flap horn:** fix it to the cardboard flap with screws as well as glue so it can't slip.

---

## 5. How a session runs

1. User taps a card. The ESP32 looks it up live in Firebase `/users` (cards are registered
   on the Authority Portal). Unknown card: LCD shows "Not registered" and the UID.
2. "Hi <name>". The user puts waste on the flap (10 s for the first item, 8 s for each next one).
3. The **eyes or the camera** see it land. After 1.5 s the station asks **Groq** (LCD "Asking AI...").
4. Groq answers how many items there are and which are WET / DRY / METAL.
   - **Mixed waste:** LCD shows "Take off:" and names each item to remove. Metal → "Metal->side
     tray"; each drop through the IR beam gets **+10**. Every 5 s the camera asks Groq again;
     you have 20 s.
   - **One type left:** the flap tips (WET 150°, DRY 30°, back to 90°) and **+10 per item**.
     If Groq says DRY but the moisture probe is wet, it goes to the WET bin.
   - Still mixed after 20 s: "Still mixed: not sorted".
5. **No answer from Groq** (no internet, no key): one item at a time. The inductive sensor
   checks for metal (→ side tray, beam drop +10), otherwise moisture decides WET or DRY (+10).
6. Up to **5 items per tap**. Points are saved to Firebase **once** at the end, and the LCD
   shows the new total.
7. Bin fill levels go to LCD 1, the website and the Authority Portal every 15 s and after each
   session. A bin at 90% or more sends a "please empty" alert.
8. **Compactors:** when a bin reads **70% or more** and nobody is using the station, its
   servo presses the waste (WET first, one at a time), holds 2 s and parks. If the bin is still
   at 70% or more after 2 presses, LCD shows "Compactor check bin" and an alert is logged; it
   tries again only after the bin is emptied.

---

## 6. Calibrating

### 6a. Moisture sensor
At power-on the station reads the **empty, dry flap**. An item is WET when the reading drops
more than `MOISTURE_DROP` (**60**) below that.

1. Switch on with the flap empty and dry. Serial Monitor at 115200 prints every 2 s:
   `[Moisture] now=... dry-flap=... (WET below ...)  flap=15.2 cm  metal=0 beam=1`
2. Put a dry item, then a wet item, on the probe and note `now` for each.
3. "WET below" should sit between them. Wet shows as DRY? make `MOISTURE_DROP` smaller.
   Dry shows as WET? make it bigger.
4. `metal=` should turn 1 when a can sits on the metal spot; `beam=` should change when
   you put your hand through the beam.

### 6b. Camera "item on flap"
Open the camera page. Empty flap should say "Flap empty". If it says there's an item, raise
`MIN_CHANGED` (try 15) in `EcoStation_Camera`. Small items missed? lower it (try 5).
Press "Flap is empty: learn it" after the light in the room changes.

### 6c. Compactor angles (when you test the servos)
`WET_PARK / WET_PRESS` and `DRY_PARK / DRY_PRESS` (10 / 100) are **starting guesses**.
Test each servo alone: first set PRESS only 20° away from PARK and check the plate goes
**down**, then widen it. If it goes up, swap the two numbers.

---

## 7. Solar station (Arduino Nano, `EcoStation_Solar_Station`)

Not connected to the ESP32. Shows the panel's voltage on its own LCD (LCD 3). The same code
runs on the Uno with the same pins.

| From | To |
|---|---|
| Panel + | 1 kΩ → 1 kΩ → 1 kΩ → 1 kΩ (four in a row) → **A0** → 1 kΩ → GND |
| Panel − | Nano GND |
| (optional) 100 nF capacitor | A0 to GND |
| LCD 3 VCC / GND | 5V / GND |
| LCD 3 SDA / SCL | **A4 / A5** |
| Nano power | its USB cable |

- Every resistor is **1 kΩ = brown-black-red-gold**. Five in total: four on the panel side
  (`R1_OHMS 4000.0`), one from A0 to GND (`R2_OHMS 1000.0`).
- With 4 k / 1 k it can measure up to 25 V. **Never connect the panel straight to A0.**
- Only three 1 kΩ for the panel side? Set `R1_OHMS` to `3000.0` (range 20 V). Only two?
  `2000.0` (range 15 V: fine for a 6 V or 9 V panel, not 12 V or more).
- Using a ready "voltage sensor module" (red board, S + −) instead? It has 30 k / 7.5 k inside,
  so set `R1_OHMS` to `30000.0` and `R2_OHMS` to `7500.0`. Panel to its screw terminals, **S → A0**, **− → GND**, leave + empty.
- Set `PANEL_RATED_V` in the sketch to your panel's voltage (6 V is a guess).
- Check it with a multimeter and set `CALIBRATION` if the LCD is off.

---

## 8. Weather box (Arduino Uno, `EcoStation_Weather_Box`)

Stand-alone, not online. Air quality only (no DHT22, no rain sensor).

| From | To |
|---|---|
| MQ-135 AO | **A0** |
| MQ-135 VCC / GND | 5V / GND |
| LCD 2 SDA / SCL | A4 / A5 |
| LCD 2 VCC / GND | 5V / GND |

Warms up for 2 minutes, then shows GOOD / OK / BAD (no numbers). Switch it on in fresh air.

---

## 9. Checklist before plugging in

- [ ] RC522 on **3V3**, not 5 V.
- [ ] LCD, all three HC-SR04s, inductive sensor and IR beam on the **5 V rail** (ESP32 VIN).
- [ ] All 3 servos and the ESP32-CAM on the **5 V 5 A adapter**, adapter GND joined to the ESP32 GND.
- [ ] A 1000 µF capacitor at each servo plug (long leg to 5 V).
- [ ] All three ECHO wires through their 1 kΩ / 2.2 kΩ dividers.
- [ ] Moisture AO on GPIO 34, VCC on GPIO 16, DO empty.
- [ ] Inductive signal on GPIO 39 **with the 10 kΩ pull-up to 3V3**.
- [ ] Buzzer (if any) on **GPIO 2**, not 4.
- [ ] Wi-Fi name and password typed into **both** `EcoStation_Main` and `EcoStation_Camera`
      (same network), Groq key in the camera's `secrets.h`.
- [ ] `USE_...` switches set to `false` for anything not wired yet.
- [ ] **The flap is empty and dry when you switch on** (both the ESP32 and the camera).
