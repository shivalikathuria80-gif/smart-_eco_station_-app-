# Smart Eco Station: Final Nationals Stack

Written 22 Nov 2026, updated 12 Dec 2026 (servo-driven compactors with metal-gear servos, no load cell) and 30 Dec 2026 (cardboard flap, weather box AQI only). The live list of decisions is the *Decisions log* in the EcoPulse project on Linear; if this file and the log disagree, the log wins. This is the stack we build for nationals. Where an older file in the project says something different (an older 3D model, WIRING.md, the item-counting doc), **this document wins**. Section 18 lists those differences so nothing contradicts by surprise.

---

## 1. The station in one paragraph

A user taps their RFID card and puts up to 5 items on the cardboard flap. A camera above the flap takes a photo, sends it to a vision AI hosted by Groq, and gets back how many items there are and whether they are wet or dry. A moisture sensor on the flap double-checks wet or dry and an inductive sensor in the flap checks for metal. An MG996R metal-gear servo tips the flap left (WET) or right (DRY). Metal goes by hand into a side tray, and points are given only if an IR beam sees it drop in. Each bin has a fill ultrasonic and its own **servo-driven compactor**: a second MG996R metal-gear servo swings a press plate down and squeezes the waste when the bin reaches 70%. Points go live to Firebase, the website and the Authority Portal. A separate Arduino Uno weather box shows air quality (MQ-135, GOOD / OK / BAD).

---

## 2. Full parts list (final)

| # | Part | Job | Board it connects to |
|---|---|---|---|
| 1 | ESP32 DevKit | Main brain | — |
| 2 | RC522 RFID reader + cards (UIDs 1 to 3) | Identifies the user | ESP32 (SPI) |
| 3 | 16x2 LCD with I2C backpack (LCD 1, address 0x27) | Messages, timers, points, fill levels | ESP32 (I2C) |
| 4 | MG996R metal-gear servo (flap) | Tips the flap WET / DRY | ESP32 GPIO 13, power from the 5 V adapter |
| 5 | Flap, 200 x 160 mm, double-layer cardboard covered with tape/plastic | Where waste is placed | On the flap servo's horn and axle |
| 6 | HC-SR04 "eyes" (above the flap) | Sees that something was put down, and that the flap is empty again after a tip | ESP32 |
| 7 | 2 x HC-SR04 bin-fill sensors | Fill % of WET and DRY bins; start and check the compactor | ESP32 |
| 8 | Soil moisture sensor (on the flap) | Wet / dry check by touch | ESP32 |
| 9 | ESP32-CAM + white LED ring (in the lid) | Live monitoring + item counting with Groq vision | Answers the ESP32 over Wi-Fi (UART wire as backup) |
| 10 | LJ18A3-8-Z/BX **5 V** inductive proximity sensor | Detects metal on the flap | ESP32 GPIO 39 (see section 12) |
| 11 | Metal side tray + IR break-beam pair | Checks metal really dropped in | ESP32 GPIO 15 |
| 12 | Buzzer (optional) | Beeps for tap, success, error | ESP32 GPIO 2 |
| 13 | 2 x MG996R metal-gear servos (compactors), one per bin | Swing a press plate down to squeeze each bin | ESP32 GPIO 17 (WET) and GPIO 4 (DRY), power from the 5 V adapter |
| 14 | 2 x press plates (one per bin) | The part that squeezes the waste | Screwed to each compactor servo's horn |
| 15 | Arduino Uno + MQ-135 + LCD 2 | Weather box (air quality only, no DHT22, no rain sensor) | Stand-alone |
| 16 | 5 V 5 A adapter + 1000 µF capacitors | Powers the 3 servos and the camera | Common GND with ESP32 |
| 17 | Solar panel | Display only, not wired | — |
| 18 | Station body with lid | Body | Servos screw to stiff mounts, not to thin card or plywood alone |

**Removed for good:** SG90 servo, load cell + HX711 (removed 4 Dec), threaded-rod compactors and everything that went with them (gear motors, DRV8833 driver, PCF8574 expander, M8 rods, bearings, top micro switches), bag splitter, rain sensor, perfboard, crank and scissor compactors, L298N, 12 V supply, solenoid.

---

## 3. One deposit, step by step

1. **Tap.** RC522 reads the card. The ESP32 looks up `/users/<UID>` in Firebase. Not registered: "Card not registered". Registered: "Hi <name>" and a beep.
2. **Place.** LCD: "Put up to 5 items, spread out". A 10 s timer starts.
3. **Detect.** The eyes ultrasonic sees the distance to the flap get shorter.
4. **Metal check first.** If the inductive sensor says METAL, the flap stays locked level and the metal path runs (section 10). Nothing else happens until that's done.
5. **Camera.** The ESP32 tells the ESP32-CAM to take a snapshot. The CAM sends it to Groq and gets back something like `count 4, dry 4, wet 0`, then passes that line to the ESP32.
6. **Count limit.** Allowed count = the lower of the camera count and 5.
7. **Wet / dry decision.**
   - All DRY by camera **and** moisture reads dry: tip right into DRY.
   - All WET by camera **and** moisture reads wet: tip left into WET.
   - Mixed, or camera and moisture disagree: the flap stays level and the LCD says "Remove the wet item". The user fixes it and the scan runs again.
8. **Tip.** The MG996R sweeps slowly to the bin side and back to level.
9. **Verify.** The eyes ultrasonic must read the empty-flap distance again. Only then are points added (10 per item).
10. **Finish.** The user taps again (or the session times out). Points are saved once to Firebase, so the website and portal update.
11. **Bins.** Fill levels are read after every tip and every 15 s. At 70% that bin's servo compactor runs, but only when no one is using the station (section 11).

---

## 4. ESP32 DevKit (the brain)

**What it is:** a dual-core 240 MHz microcontroller with Wi-Fi. It runs everything except the camera's photo work and the weather box.

**What it does here:**
- Reads the card, the eyes, both bin ultrasonics, the moisture sensor, the IR beam and the inductive sensor.
- Talks to Firebase over Wi-Fi (users, points, bin levels).
- Drives all three MG996R servos: the flap and the two compactors.
- Shows everything on LCD 1.

**Power:** stays on its own USB cable (computer or a 5 V phone charger). Its GND is joined to the 5 V adapter's GND. Do **not** also feed the adapter into VIN while USB is plugged in.

**Pin note:** the ESP32 is nearly full. Section 12 shows every pin.

---

## 5. RC522 RFID reader

**What it is:** a 13.56 MHz card reader. Each card has a fixed UID.

**How it works here:** the UID is the user's key. Cards are registered on the Authority Portal, which writes `/users/<UID>` with the name and points. The ESP32 looks the card up live, so a new card works without re-uploading code.

**Wiring:** SDA 5, SCK 18, MOSI 23, MISO 19, RST 27, power on **3V3 only** (5 V damages it). It uses the ESP32's second GND pin; leave that wire where it is.

**Tap twice rule:** the first tap starts the session, the second tap (or a timeout) ends it and saves the points once.

---

## 6. LCD 1 (16x2, I2C)

**What it is:** a 2-line, 16-character screen with an I2C backpack, so it needs only SDA and SCL.

**Shows:** greeting, "Put up to 5 items", camera result ("4 DRY"), "Remove the wet item", the 10 s metal timer, points earned, bin fill %, "Compacting...", "Compactor check bin".

**Wiring:** SDA 21, SCL 22, VCC 5 V rail, GND. Address 0x27. If the screen is dim, check the backlight jumper on the backpack (that was the cause last time).

---

## 7. The flap, the MG996R servo and the sensors on the flap

### 7a. The flap
- **Double-layer cardboard, 200 x 160 mm, covered with tape or plastic** (decided 4 Dec 2026; no acrylic at all). Glue the two layers with the corrugation crossed so it stays flat, and wrap it so it can be wiped. Use a plain matte colour on top (green or black) so the camera gets a clean background.
- Holes to drill: an **18 mm hole** for the inductive sensor, a cutout so the moisture probe forks sit flush with the top, and the axle holes. Cut them with a sharp craft knife and tape the edges.
- Weight: well under 100 g plus the sensors. Easy for the MG996R.

### 7b. MG996R metal-gear servo
- **Why the change:** the SG90 is plastic-geared and weak (about 1.8 kg-cm). The MG996R gives roughly 9 to 11 kg-cm, so it can tip the flap with a full batch and the sensors on it.
- **Power:** straight from the **5 V 5 A adapter**, not from the ESP32. It can pull over 2 A when it starts or stalls, which is exactly what caused brown-out resets with USB power before.
- **Signal:** orange wire to GPIO 13. Brown to GND, red to the adapter's 5 V.
- **1000 µF capacitor** across the servo's 5 V and GND, right at the plug (long leg to 5 V).
- **Moves slowly** (the code already sweeps 1° every 8 ms), which is gentler on gears and power.
- Angles from the current code: 90 level, 150 WET, 30 DRY (swapped on 17 Nov because the bins sit reversed). Recheck after mounting.

### 7c. Moisture sensor
- Two forks that measure how well the item conducts. Wet items conduct, so the reading drops.
- At power-on the station reads the empty dry flap. An item is WET when the reading drops more than `MOISTURE_DROP` below that. The current code uses 60 (tuned so fruit reads wet).
- AO to GPIO 34, VCC from GPIO 16 (switched on only while reading, so the forks corrode slower), GND to GND.
- **Weakness:** it only sees what touches the forks. That's why the camera must agree with it before a tip.
- Wipe the forks after a very wet item.

### 7d. The "eyes" ultrasonic
- HC-SR04 above the flap, facing straight down, at least 10 cm away.
- When an item lands, the distance gets shorter. That wakes up the rest of the check.
- TRIG GPIO 26, ECHO GPIO 35 through a 1 kΩ / 2.2 kΩ divider (ECHO is 5 V, the ESP32 takes 3.3 V). VCC/GND go in the breadboard holes right next to where the VIN/GND jumpers enter (that's the fix that worked on 17 Nov).

---

## 8. Camera counting: ESP32-CAM with Groq vision

### 8a. What "Groq" really is (say this correctly to judges)
Groq is a company that **hosts** large AI models on fast chips and lets you call them over the internet. We **do not train** anything on Groq. We send it a photo plus a written instruction (a "prompt"), and a vision model that already exists answers. The right way to say it is:

> "The ESP32-CAM takes a photo of the tray and sends it to a vision AI model hosted on Groq. We prompt it to count the items and label each one wet or dry, and it replies in a fixed format our station reads."

Not "we trained a Groq model". If the team wants a model they trained themselves, that is the Edge Impulse **FOMO** object-detection model (trained on 150 to 300 of our own photos, runs on the ESP32-CAM, no internet). That stays as the backup (section 8e).

### 8b. How one scan works
1. The ESP32 asks the CAM for a scan (section 8d). The CAM turns on the LED ring and takes a JPEG at 640 x 480.
2. The CAM sends the photo (as base64) by HTTPS to Groq's chat API with a vision model (for example Llama 4 Scout, if Groq still lists it; check their model list when coding).
3. The prompt says, in short: *"Count the separate waste items on the green tray. Label each as WET (food, peels, wet tissue) or DRY (paper, plastic, wrappers). Reply only as JSON: {"count":N,"wet":W,"dry":D}."*
4. The CAM checks the reply is valid JSON and that wet + dry = count. If not, it asks once more, then reports an error.
5. The CAM answers the ESP32 with one line, for example `N=4,DRY=4,WET=0`.

### 8c. Live monitoring
The CAM can also stream video on the local Wi-Fi, so a laptop can show the tray live during judging. The stream pauses for the second it takes to grab a scan photo, because the ESP32-CAM can't comfortably stream and upload at the same time.

### 8d. How the ESP32 and the CAM talk, wiring and power
- Both boards are on the same Wi-Fi (the hotspot). The CAM runs a small web server anyway (for the live stream), so the ESP32 just opens `http://<cam-address>/scan`. The CAM takes the photo, asks Groq, and answers that same request with `N=4,DRY=4,WET=0`. No extra pins are needed for the trigger.
- **Backup link:** one wire from CAM **U0T (TX) to ESP32 GPIO 36** (input-only, receive only) plus a shared GND, as in the item-counting plan. Keep it wired; the code can use it if the local web request fails.
- Power: 5 V from the 5 V 5 A adapter, not from the ESP32's 3V3.
- Mounted in the 6 mm plywood lid, about 200 mm above the tray, pointing straight down, with the white LED ring around it for even light.

### 8e. Risks and the backup
- **Needs internet.** Bring a phone hotspot. Each scan takes about 1 to 3 s.
- **Needs an API key** stored in the CAM sketch. Never put it on the website or in the public repo.
- **Free-plan rate limits** exist; fine for a demo, not for hundreds of scans a minute.
- **Backups, in order:** (1) Edge Impulse FOMO model on the CAM, no internet; (2) one-item-at-a-time mode with the moisture sensor only, which already works today.

---

## 9. Load cell (removed)

The 5 kg load cell and HX711 were removed from the build on 4 Dec 2026. The count is now limited by the camera count and the 5-item cap (section 3, step 6), and the eyes ultrasonic checks that the flap is empty after a tip (step 9). GPIO 39 and GPIO 17, which the HX711 used, now go to the inductive sensor and the WET compactor servo.

---

## 10. Metal stream: inductive sensor + side tray + IR break beam

### 10a. Inductive proximity sensor (LJ18A3-8-Z/BX-5V)
- **What it is:** a sensor with a coil that makes a small magnetic field. Metal near its face changes the field and the output switches. It ignores paper, plastic and food.
- **Buy the 5 V version.** The normal LJ18A3 needs 6 to 36 V and the station has no 12 V.
- **Mounting:** in the 18 mm hole in the cardboard flap, face **flush** with the top surface, held by its two nuts on a printed clamp under the flap. Paint a ring around it: the "metal check spot".
- **Range:** rated 8 mm for steel. Aluminium cans are sensed at only about a third of that, so the can must sit right on the spot. That's why the face must be flush with nothing over it.
- **Output:** NPN open collector (pulls low on metal). It goes to **GPIO 39** with a **10 kΩ pull-up to 3V3** (GPIO 39 has no internal pull-up). If your sensor's output reads 5 V when no metal is near, put it through the same 1 kΩ / 2.2 kΩ divider as the ultrasonic ECHO pins first.

### 10b. The side tray
- A small open tray glued and taped to the right side of the station body, sized to the body (the cardboard model's tray is in `models/Cardboard_Station_3D`). No compactor.

### 10c. IR break beam
- A 5 mm IR emitter on one side of the tray mouth, a receiver on the other, 30 mm below the rim, running front to back.
- The emitter is always on (5 V through its resistor). The receiver output goes to **GPIO 15** with INPUT_PULLUP.

### 10d. The rule that stops cheating
1. Metal seen on the flap: flap locks level, LCD "METAL: put it in side tray", 10 s countdown. The beam is now **armed**.
2. Beam broken while armed: **+10 points**, beam disarms.
3. Beam broken while **not** armed (someone throws paper straight in): ignored, 0 points.
4. 10 s pass with no drop: no points, beam disarms.

---

## 11. THE COMPACTORS: servo-driven (detailed)

### 11a. The design
Each bin (WET and DRY) has its own **MG996R metal-gear servo**. The servo's shaft is the hinge of a **press plate**. The plate parks upright against the back wall of the bin, and when the bin is full the servo swings it down onto the waste, holds it for a moment, then swings it back up. This is what the cardboard 3D model, the website and the explainer video already show.

The threaded-rod compactor from the 22 Nov version of this document is **not** being built, and neither are its gear motors, DRV8833 driver, PCF8574 expander, bearings, rods or top switches.

### 11b. The parts (per bin)

| Part | Qty per bin | What it does |
|---|---|---|
| MG996R metal-gear servo | 1 | Swings the plate. About 9 to 11 kg-cm. |
| Press plate (thick grey board, doubled cardboard or thin plywood) | 1 | Presses the waste. Slightly smaller than the bin opening so it never rubs the walls. |
| Metal servo horn (round or cross) | 1 | Screwed to the plate with M2/M3 screws (plus glue) so the plate can't slip on the shaft. |
| Servo mount | 1 | Holds the servo on the divider or back wall. Use a doubled-up card or printed bracket with screws, so the servo body can't twist when it pushes. |
| 1000 µF capacitor | 1 | Across that servo's 5 V and GND, at its plug (long leg to 5 V). |

### 11c. How it moves
1. **Parked:** plate upright against the back wall (angle `PARK`). The fill ultrasonic sees straight down into the bin past it.
2. **Press:** the servo sweeps slowly (about 1° every 10 ms) to the `PRESS` angle, so the plate comes down onto the waste.
3. **Hold** 2 s, then sweep back to `PARK` and stop sending pulses (detach), so the servo isn't straining while parked.
4. The fill ultrasonic re-reads the bin.

`PARK` and `PRESS` angles are set in testing once the servo is mounted. Start with small moves and check the direction before a full sweep.

### 11d. Honest numbers
- A servo pushes hardest close to its shaft. With about 10 kg-cm, a plate whose middle is 10 cm from the shaft presses with roughly 1 kg there, less further out. That is enough to squash paper, peels and crumpled wrappers in the model, not to crush bottles. Say "squeezes the waste down" to judges, not "crushes".
- Each MG996R can pull up to about 2.5 A when it starts or stalls. That's why only one servo moves at a time (section 13).

### 11e. When it starts and stops (control logic)
**Start:** a bin's fill ultrasonic reads **70% or more**, no user session is running, the flap servo isn't moving, and the other compactor isn't running. If both bins hit 70%, WET goes first, then DRY.

**Stop:** after one press-hold-park cycle. If the fill reading hasn't dropped after the cycle, try once more; if it still hasn't dropped, show **"Compactor check bin"** on LCD 1 and log an alert (the portal shows it), and don't try again until the bin is emptied or the station restarts. This stops the servo from pressing a stuck or overfull bin again and again.

**If someone taps a card while it's compacting:** LCD "Compacting, please wait" and the session starts when the plate is parked.

### 11f. Wiring

| From | To |
|---|---|
| WET compactor servo signal (orange) | ESP32 **GPIO 17** |
| DRY compactor servo signal (orange) | ESP32 **GPIO 4** |
| Both compactor servos red / brown | 5 V 5 A adapter + / GND |
| Adapter GND | ESP32 GND (common ground) |

**Rules:** only one servo moves at a time (flap or a compactor), never during a user session, and the plate always parks before the flap moves.

### 11g. Building it (order)
1. Mount each servo on the divider or back wall so the shaft sits at the top back edge of its bin. It must not wobble when you push the horn by hand (unpowered).
2. Cut the plate to fit the bin with a few mm of gap on every side.
3. Screw the metal horn to the plate, then fit the horn on the servo at the `PARK` position.
4. Power the servo alone from the adapter and test small moves, then a full press.
5. Add the capacitor at the plug, then join the GND to the ESP32.

### 11h. Testing checklist
- [ ] The plate parks upright and doesn't block the fill ultrasonic or the waste coming in.
- [ ] The press sweep goes down, not up (else swap `PARK` and `PRESS`).
- [ ] A pile of crumpled paper at 70% comes down to roughly half after one cycle.
- [ ] The servo doesn't buzz or get hot while parked (it should be detached).
- [ ] The ESP32 doesn't reset when a compactor servo starts (adapter + common GND + capacitor).
- [ ] A compactor never moves during a session or while the flap moves (code lock).
- [ ] A bin that won't go down shows "Compactor check bin" after two tries.

---

## 12. ESP32 pin map (complete)

| GPIO | Used by |
|---|---|
| 5, 18, 19, 23, 27 | RC522 (SS, SCK, MISO, MOSI, RST) |
| 21, 22 | I2C: LCD 1 (0x27) |
| 13 | Flap MG996R signal |
| 17 | WET compactor MG996R signal |
| 4 | DRY compactor MG996R signal |
| 32 / 33 | WET bin ultrasonic TRIG / ECHO (divider) |
| 25 / 14 | DRY bin ultrasonic TRIG / ECHO (divider) |
| 26 / 35 | Eyes ultrasonic TRIG / ECHO (divider) |
| 34 | Moisture AO |
| 16 | Moisture VCC (switched) |
| 36 | ESP32-CAM TX (backup UART receive; main link is Wi-Fi) |
| 39 | Inductive sensor output (10 kΩ pull-up to 3V3) |
| 15 | IR break-beam receiver (INPUT_PULLUP) |
| 2 | Buzzer (optional) |

**What's left:** GPIO 0 and 12, which are "boot" pins that can stop the ESP32 starting or uploading if something pulls them the wrong way. Don't use them. GPIO 1 and 3 are the USB serial.

**Flags:**
1. **GPIO 15 and GPIO 2 are boot pins too**, but the forgiving ones. A break-beam receiver on 15 is fine. If uploading ever fails with the buzzer on GPIO 2, unplug the buzzer while uploading (or leave it out; it's optional).
2. **GPIO 39 is input-only** and has no internal pull-up, so the inductive sensor needs the external 10 kΩ pull-up to 3V3.
3. The buzzer moved from GPIO 4 to GPIO 2 so GPIO 4 can drive the DRY compactor servo. Change `BUZZER_PIN` in the main sketch when you wire this.

---

## 13. Power

| Load | Supply |
|---|---|
| ESP32 DevKit, RC522, LCD 1, HC-SR04s, moisture, inductive sensor, IR beam, buzzer | ESP32's USB (computer or 5 V phone charger) |
| Flap MG996R | 5 V 5 A adapter |
| 2 x compactor MG996R | 5 V 5 A adapter |
| ESP32-CAM + LED ring | 5 V 5 A adapter |
| Arduino Uno weather box | its own USB |

- **Common GND:** the adapter's GND, the ESP32's GND and the CAM's GND are all joined. Without this, the servos and the UART won't work properly.
- **1000 µF capacitor** at each servo plug.
- **Peak current check:** one MG996R up to about 2.5 A (the code moves only one servo at a time), CAM + LED ring about 0.5 A. That stays under 5 A.
- A DC barrel jack to screw-terminal adapter takes the 5 V 5 A plug onto the rails.
- The inductive sensor is the 5 V version: power it from the ESP32's VIN (USB 5 V) rail, not the 3V3 pin.

---

## 14. Weather box (Arduino Uno)

- **Arduino Uno** with **MQ-135** (air quality, shown as GOOD / OK / BAD), showing on **LCD 2**. **No DHT22** (removed 12 Dec 2026) and **no rain sensor.**
- The MQ-135 gives a **relative** air index (GOOD / MODERATE / POOR) compared with clean air at start-up, after about 3 minutes of warm-up. It is not a calibrated ppm meter, so don't claim exact CO₂ numbers.
- It's stand-alone: the Uno has no Wi-Fi, so these readings show on LCD 2 only, not on the website. (If you want them online later, that needs a Wi-Fi board; the main ESP32 has no free pin to take them.)

---

## 15. Website, Authority Portal and data

- **Firebase Realtime Database:** `/users/<UID>` (name, points), `/bins/<id>` (WET and DRY fill %), deposits saved once per session.
- **Website:** the public page with live points.
- **Authority Portal:** its own Git-connected Vercel project. Registers cards, shows bin fill levels and alerts. The admin PIN is stored only as a SHA-256 hash.
- **To add for nationals:** compactor status (idle / compacting / error), metal points, camera counts. The website currently says there's no camera or AI (that was true on 16 Nov); it needs updating now the camera is back.
- **Idea, not decided yet:** a Telegram "bin full" message to the cleaner. Only if you say yes.

---

## 16. Solar panel and station body

- **Solar:** display only, labelled, not wired to anything. Explain it as how a real station would be powered (for example a 20 W panel with a 12 V 7 Ah battery).
- **Body:** the cardboard model, about 300 W x 300 H x 150 D mm (see `models/Cardboard_Station_3D`). The 660 x 400 x 800 mm plywood cabinet in the 22 Nov version is not being built. The roof carries the camera and LED ring. The three servos (flap and two compactors) sit on stiff mounts glued and screwed to the divider or walls, so they can't twist the cardboard when they push.

---

## 17. Points

| Action | Points |
|---|---|
| Each verified WET or DRY item | 10 |
| Each verified metal drop (beam armed) | 10 |
| Item grabbed back, beam not armed, timer ran out, or weight didn't return to 0 | 0 |

Points are saved to Firebase **once** at the end of the session.

---

## 18. Things in older files that this document overrides

| Older file says | Final decision |
|---|---|
| Counting model / item-counting doc: load cell (1 kg or 5 kg) | **No load cell** (removed 4 Dec) |
| Counting model: 3D-printed flap, SG90, batch limit 150 g | **Cardboard flap, MG996R** |
| This document before 30 Dec, README: 3 mm acrylic flap | **Double-layer cardboard flap covered with tape/plastic, no acrylic** (decided 4 Dec) |
| This document before 30 Dec: weather box shows temperature and humidity | **Weather box shows air quality only** (DHT22 removed, PR 32) |
| Counting doc: Edge Impulse FOMO is the counter | **Groq vision is the main counter**, FOMO is the backup |
| WIRING.md / COMPONENTS.md before 12 Dec: SG90 on computer USB | **MG996R metal-gear servos on the 5 V 5 A adapter**, common GND |
| This document's 22 Nov version: threaded-rod compactors, gear motors, DRV8833, PCF8574, top switches | **Servo-driven compactors: one MG996R per bin swinging a press plate** (section 11) |
| Metal model notes / 22 Nov version: inductive sensor on PCF8574 P6 | Inductive on **GPIO 39** (10 kΩ pull-up), beam on **GPIO 15** |
| Nationals plan: DHT22 / rain / MQ-135 on the ESP32 | Weather on the **Uno**, MQ-135 only (no DHT22, no rain sensor) |
| Shopping list: MG90S servos, raindrop sensor, 5 V 3 A adapter | Not needed. Use MG996R servos and a **5 V 5 A** adapter |
| Website + deck: "no camera, no AI" | Need updating for the camera + Groq |

---

## 19. Shopping still needed (no prices checked)

- 3 x MG996R metal-gear servos (1 flap + 2 compactors), with metal horns
- 5 V 5 A adapter + barrel-jack screw terminal
- LJ18A3-8-Z/BX **5 V** inductive sensor + one 10 kΩ resistor
- IR break-beam pair (5 mm)
- White LED ring for the camera
- Thick cardboard / grey board for the flap and press plates, plus clear packing tape
- 1000 µF capacitors (one per servo)
- Already have (assumed): ESP32, ESP32-CAM, Uno, RC522 + cards, LCDs, HC-SR04s, moisture sensor, MQ-135, buzzer, solar panel

Strike off anything you already have.

---

## 20. Build order (suggested)

1. Weather box: case and decoration (the circuit already works).
2. Station body, bins and side tray.
3. Cardboard flap + flap MG996R; tip test with the 5 V 5 A adapter.
4. Moisture, eyes, inductive, IR beam on the flap/tray.
5. Servo compactors: mount, set `PARK` / `PRESS`, test each alone.
6. ESP32-CAM in the lid; Groq scan test on its own.
7. Join everything in the main sketch; full deposit tests.
8. Website and portal updates.

