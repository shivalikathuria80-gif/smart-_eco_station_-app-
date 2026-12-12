# Smart Eco Station: Final Nationals Stack

Written 22 Nov 2026. This is the stack we build for nationals. Where an older file in the project says something different (an older 3D model, WIRING.md, the item-counting doc), **this document wins**. Section 18 lists those differences so nothing contradicts by surprise.

---

## 1. The station in one paragraph

A user taps their RFID card and puts up to 5 items on a clear acrylic flap. A camera above the flap takes a photo, sends it to a vision AI hosted by Groq, and gets back how many items there are and whether they are wet or dry. A moisture sensor on the flap double-checks wet or dry, an inductive sensor in the flap checks for metal, and a load cell under the flap weighs everything so the count can't be faked. A metal servo tips the flap left (WET) or right (DRY). Metal goes by hand into a side tray, and points are given only if an IR beam sees it drop in. Each bin has a fill ultrasonic and its own motor-driven threaded-rod compactor that squeezes the waste down when the bin reaches 70%. Points go live to Firebase, the website and the Authority Portal. A separate Arduino Uno weather box shows temperature, humidity and air quality.

---

## 2. Full parts list (final)

| # | Part | Job | Board it connects to |
|---|---|---|---|
| 1 | ESP32 DevKit | Main brain | — |
| 2 | RC522 RFID reader + cards (UIDs 1 to 3) | Identifies the user | ESP32 (SPI) |
| 3 | 16x2 LCD with I2C backpack (LCD 1, address 0x27) | Messages, timers, points, fill levels | ESP32 (I2C) |
| 4 | MG996R metal-gear servo | Tips the flap WET / DRY | ESP32 GPIO 13, power from the 5 V adapter |
| 5 | Flap, 200 x 160 mm, 3 mm acrylic | Where waste is placed | Sits on the load cell |
| 6 | HC-SR04 "eyes" (above the flap) | Sees that something was put down | ESP32 |
| 7 | 2 x HC-SR04 bin-fill sensors | Fill % of WET and DRY bins; also the compactor's bottom stop | ESP32 |
| 8 | Soil moisture sensor (on the flap) | Wet / dry check by touch | ESP32 |
| 9 | ESP32-CAM + white LED ring (in the lid) | Live monitoring + item counting with Groq vision | Answers the ESP32 over Wi-Fi (UART wire as backup) |
| 10 | 5 kg load cell + HX711 | Weighs the flap: guards the count, verifies the tip | ESP32 |
| 11 | LJ18A3-8-Z/BX **5 V** inductive proximity sensor | Detects metal on the flap | PCF8574 (see section 12) |
| 12 | Metal side tray + IR break-beam pair | Checks metal really dropped in | ESP32 |
| 13 | Buzzer | Beeps for tap, success, error | ESP32 GPIO 4 |
| 14 | 2 x threaded-rod compactors | Squeeze each bin | DRV8833 driven through PCF8574 |
| 15 | DRV8833 dual motor driver | Runs both compactor motors | PCF8574 |
| 16 | PCF8574T I2C expander (address 0x20) | 8 extra pins on the LCD's 2 wires | ESP32 (I2C) |
| 17 | Arduino Uno + MQ-135 + LCD 2 | Weather box (air quality only, no DHT22, no rain sensor) | Stand-alone |
| 18 | 5 V 5 A adapter + 1000 µF capacitor | Powers servo, motors, camera | Common GND with ESP32 |
| 19 | Solar panel | Display only, not wired | — |
| 20 | 6 mm plywood lid, cabinet 660 x 400 x 800 mm | Body | Heavy parts bolt to bin frames |

**Removed for good:** bag splitter, rain sensor, perfboard, servo/crank/scissor compactors, L298N, SG90 on the flap, 12 V supply, solenoid.

---

## 3. One deposit, step by step

1. **Tap.** RC522 reads the card. The ESP32 looks up `/users/<UID>` in Firebase. Not registered: "Card not registered". Registered: "Hi <name>" and a beep.
2. **Place.** LCD: "Put up to 5 items, spread out". A 10 s timer starts.
3. **Detect.** The eyes ultrasonic sees the distance to the flap get shorter. The load cell waits for a steady weight (no change for about 1 s).
4. **Metal check first.** If the inductive sensor says METAL, the flap stays locked level and the metal path runs (section 10). Nothing else happens until that's done.
5. **Camera.** The ESP32 tells the ESP32-CAM to take a snapshot. The CAM sends it to Groq and gets back something like `count 4, dry 4, wet 0`, then passes that line to the ESP32.
6. **Count guard.** Allowed count = the lowest of: camera count, grams ÷ 3, and 5. Weight outside the window means "Check items".
7. **Wet / dry decision.**
   - All DRY by camera **and** moisture reads dry: tip right into DRY.
   - All WET by camera **and** moisture reads wet: tip left into WET.
   - Mixed, or camera and moisture disagree: the flap stays level and the LCD says "Remove the wet item". The user fixes it and the scan runs again.
8. **Tip.** The MG996R sweeps slowly to the bin side and back to level.
9. **Verify.** The load cell must read back near 0 g. Only then are points added (10 per item).
10. **Finish.** The user taps again (or the session times out). Points are saved once to Firebase, so the website and portal update.
11. **Bins.** Fill levels are read after every tip and every 15 s. At 70% that bin's compactor runs, but only when no one is using the station.

---

## 4. ESP32 DevKit (the brain)

**What it is:** a dual-core 240 MHz microcontroller with Wi-Fi. It runs everything except the camera's photo work and the weather box.

**What it does here:**
- Reads the card, the eyes, both bin ultrasonics, the moisture sensor, the load cell, the IR beam and the inductive sensor.
- Talks to Firebase over Wi-Fi (users, points, bin levels).
- Drives the servo and, through the PCF8574 and DRV8833, both compactors.
- Shows everything on LCD 1.

**Power:** stays on its own USB cable (computer or a 5 V phone charger). Its GND is joined to the 5 V adapter's GND. Do **not** also feed the adapter into VIN while USB is plugged in.

**Pin note:** the ESP32 is now completely full. Section 12 shows every pin.

---

## 5. RC522 RFID reader

**What it is:** a 13.56 MHz card reader. Each card has a fixed UID.

**How it works here:** the UID is the user's key. Cards are registered on the Authority Portal, which writes `/users/<UID>` with the name and points. The ESP32 looks the card up live, so a new card works without re-uploading code.

**Wiring:** SDA 5, SCK 18, MOSI 23, MISO 19, RST 27, power on **3V3 only** (5 V damages it). It uses the ESP32's second GND pin; leave that wire where it is.

**Tap twice rule:** the first tap starts the session, the second tap (or a timeout) ends it and saves the points once.

---

## 6. LCD 1 (16x2, I2C)

**What it is:** a 2-line, 16-character screen with an I2C backpack, so it needs only SDA and SCL.

**Shows:** greeting, "Put up to 5 items", camera result ("4 DRY"), "Remove the wet item", the 10 s metal timer, points earned, bin fill %, "Compacting...", "COMPACTOR ERROR".

**Wiring:** SDA 21, SCL 22, VCC 5 V rail, GND. Address 0x27. The PCF8574 shares these same two wires at address 0x20. If the screen is dim, check the backlight jumper on the backpack (that was the cause last time).

---

## 7. The flap, the MG996R servo and the sensors on the flap

### 7a. The flap
- **3 mm clear acrylic, 200 x 160 mm.** Not printed. Acrylic is stiff, flat, easy to wipe, and the camera sees items well against it. Put a plain matte sheet (green or black card) under it or paint the underside so the camera gets a clean background.
- Holes to drill: an **18 mm hole** for the inductive sensor, a cutout so the moisture probe forks sit flush with the top, and the axle holes. Drill acrylic slowly with a step drill and tape over the spot so it doesn't crack.
- Weight: about 115 g of acrylic plus the sensors. Easy for the MG996R.

### 7b. MG996R metal-gear servo
- **Why the change:** the SG90 is plastic-geared and weak (about 1.8 kg-cm). The MG996R gives roughly 9 to 11 kg-cm, so it can tip a heavier acrylic flap with a full batch on it.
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

## 9. The 5 kg load cell + HX711

**What it is:** a metal bar with strain gauges that bends very slightly under weight. The HX711 turns that tiny signal into a number.

**Where:** under the whole flap unit (flap, posts, servo bracket), so it weighs everything on the tray. The stack: fixed block, load cell bar, spacer, platform. Bolt the fixed end to the frame, never to the plywood lid.

**What it does (and doesn't):**
- **Guards the count.** Allowed count = lowest of (camera count, grams ÷ 3, 5). Nobody gets 5 items of points for one tissue.
- **Weight window.** Below 3 g: nothing there. Above the batch limit: "Too heavy, remove some". Start with 3 to 500 g and set the final limit in testing.
- **Verifies the tip.** After the flap tips, weight must go back to near 0 g. If an item is stuck or the user grabbed it back, no points.
- It **never decides** wet or dry, and never decides the count by itself.

**Wiring:** DT GPIO 39, SCK GPIO 17, VCC 3V3, GND. Tare (zero) at power-on with the flap empty, then calibrate once with a known weight (a full 500 ml water bottle is about 500 g plus the bottle).

**Why 5 kg and not 1 kg:** the acrylic flap, the MG996R and its bracket all sit on the cell. A 1 kg cell would already be near its limit before any waste goes on.

---

## 10. Metal stream: inductive sensor + side tray + IR break beam

### 10a. Inductive proximity sensor (LJ18A3-8-Z/BX-5V)
- **What it is:** a sensor with a coil that makes a small magnetic field. Metal near its face changes the field and the output switches. It ignores paper, plastic and food.
- **Buy the 5 V version.** The normal LJ18A3 needs 6 to 36 V and the station has no 12 V.
- **Mounting:** in the 18 mm hole in the acrylic flap, face **flush** with the top surface, held by its two nuts on a printed clamp under the flap. Paint a ring around it: the "metal check spot".
- **Range:** rated 8 mm for steel. Aluminium cans are sensed at only about a third of that, so the can must sit right on the spot. That's why the face must be flush with nothing over it.
- **Output:** NPN open collector (pulls low on metal). It goes to PCF8574 P6 (section 12).

### 10b. The side tray
- 180 x 240 x 560 mm, standing on the floor to the right of the cabinet, bolted to the cabinet wall with 2 steel L-brackets (M4). No compactor.

### 10c. IR break beam
- A 5 mm IR emitter on one side of the tray mouth, a receiver on the other, 30 mm below the rim, running front to back.
- The emitter is always on (5 V through its resistor). The receiver output goes to **GPIO 15** with INPUT_PULLUP.

### 10d. The rule that stops cheating
1. Metal seen on the flap: flap locks level, LCD "METAL: put it in side tray", 10 s countdown. The beam is now **armed**.
2. Beam broken while armed: **+10 points**, beam disarms.
3. Beam broken while **not** armed (someone throws paper straight in): ignored, 0 points.
4. 10 s pass with no drop: no points, beam disarms.

---

## 11. THE COMPACTORS (detailed)

### 11a. Why we changed the design
The old servo + crank + scissor compactor could not push hard enough. A small servo gives a few kg-cm, and a crank loses most of that. The plate would just stop on the first crumpled bottle. The new design uses a **screw**: a motor turns a threaded rod, and a nut riding on it is pushed down with a huge mechanical advantage. This is how real presses, 3D printers and car jacks get big force from a small motor.

### 11b. One compactor per bin, mounted behind the bin
Each bin (WET and DRY, about 250 x 320 x 380 mm) gets its own identical compactor. The whole drive column stands **behind** the bin and is bolted to the **bin frame**, never to the 6 mm plywood shelf or lid (plywood would flex and the screws would tear out).

### 11c. The parts, bottom to top

| Part | Qty per bin | What it does |
|---|---|---|
| **25GA-370 gear motor, 6 V, 130 RPM** | 1 | Stands at the bottom, shaft pointing up. Turns the rod. |
| **Motor mount** (3D printed) | 1 | Holds the motor on the frame. |
| **Coupler, 4 mm to 8 mm** (3D printed, 2 M3 grub screws) | 1 | Joins the 4 mm motor shaft to the M8 rod. Robu has no 4 x 8 mm coupler in stock, so we print it. |
| **M8 threaded rod, 330 mm** | 1 | The screw. Each full turn moves the nut 1.25 mm. |
| **608ZZ ball bearings** in 2 printed bearing blocks | 2 | Hold the rod straight at the top and bottom so it spins freely. |
| **Lock nuts** squeezing the **top** bearing | 2 | Take all the pushing force into the frame, so the motor's gearbox only has to turn, never carry load. |
| **8 mm smooth guide rods, 316 mm** | 2 | Keep the carriage from spinning with the rod and from wobbling. |
| **Carriage** (3D printed) with an M8 nut + 2 **LM8UU** linear bearings | 1 | Rides up and down. The nut is driven by the rod; the LM8UU slide on the guide rods. |
| **Neck** on the carriage | 1 | Passes through a 16 mm slot in the back wall of the bin. |
| **Press plate, 236 x 300 mm, 6 mm plywood**, 60 mm hole in the middle | 1 | The part that actually squeezes the waste. The hole lets the fill ultrasonic see through. |
| **Micro switch (KW10 short lever)** under the top block | 1 | Tells the ESP32 the plate is home (parked at the top). |

### 11d. How it moves
1. The DRV8833 turns the motor forward. The rod spins in its bearings.
2. The carriage can't spin (the guide rods stop it), so the nut is forced to travel **down** the rod, 1.25 mm per turn.
3. The plate, attached through the back slot, goes down into the bin and presses the waste.
4. Reverse the motor and the plate goes back up.
5. **Self-locking:** an M8 thread is so shallow that pressing on the plate can't spin the rod backwards. When the motor stops, the plate stays exactly where it is, even under load. No brake needed.

### 11e. The numbers
- **Speed:** the motor gets about 4.7 V from the DRV8833, so about 100 RPM. 100 x 1.25 mm = **about 125 mm per minute**.
- **Travel:** plate parked at 386 mm, lowest point 160 mm, so 226 mm of travel. Down takes about 1.8 min, up about 1.8 min. A full cycle is **about 3.5 minutes**. That's fine, because it only runs when a bin reaches 70% and the station is idle.
- **Force:** the motor gives about 1.5 kg-cm on the rod. A greased M8 screw is about 20% efficient. Force = 2π x torque x efficiency ÷ pitch = **about 150 N (15 kg)** of steady push, and over 300 N near stall. The old servo design couldn't get anywhere near this.
- **Squeeze:** pressing takes the bin from about 70% down to about 46%.
- **Fits:** the top bearing block ends at 416 mm, just under the 420 mm shelf.

### 11f. When it starts and stops (control logic)
**Start:** a bin's fill ultrasonic reads **70% or more**, no user session is running, the flap servo isn't moving, and the other compactor isn't running. If both bins hit 70%, WET goes first, then DRY.

**Going down, it stops when the first of these happens:**
1. The fill reading **hasn't changed for 2 s** (the waste is squeezed as far as it will go), or
2. The bin reads **40%** (the plate never touches the bottom), or
3. **150 s** have passed (safety timeout).

There is no bottom switch: the fill ultrasonic, looking down through the 60 mm hole in the plate, *is* the bottom sensor.

**Going up:** the motor reverses until the **top micro switch** clicks. If it doesn't click within 150 s, the motor stops and LCD 1 shows **"COMPACTOR ERROR"** (and the portal can show it too).

**If someone taps a card while it's compacting:** LCD "Compacting, please wait" and the session starts when the plate is home. (My suggestion, so a user never tips waste onto a moving plate.)

### 11g. DRV8833 motor driver
- **Why DRV8833 and not L298N:** the L298N wastes about 2 V inside itself. On 5 V the motor would get only about 3 V: about 35% slower, about 35% weaker, and the L298N gets hot. The DRV8833 loses only about 0.3 V, works with 3.3 V or 5 V logic, drives **both** motors from one board, and costs ₹79 on Robu (L298N ₹131).
- Rated about 1.5 A per motor continuous, with built-in over-current and over-heat shutdown. The 150 s timeout and "stops changing for 2 s" rule keep the motor from sitting at stall.

**How the inputs work (per motor):**

| IN1 | IN2 | Motor |
|---|---|---|
| LOW | LOW | Off (coasts) |
| HIGH | LOW | Forward (plate down) |
| LOW | HIGH | Reverse (plate up) |
| HIGH | HIGH | Brake |

Nice side effect: the PCF8574's pins all start HIGH at power-on, which means **brake**, so the compactors can't jump on by themselves when the station boots. If a plate goes up when it should go down, swap that motor's two wires.

### 11h. PCF8574 (why it's needed)
The ESP32 has no free pins left. The PCF8574 board sits on the same SDA/SCL wires as the LCD and gives 8 more pins.
- Address jumpers A0, A1, A2 all to GND: address **0x20** (LCD stays at 0x27).
- P0 / P1: DRV8833 IN1 / IN2 (WET motor)
- P2 / P3: DRV8833 IN3 / IN4 (DRY motor)
- P4: WET top switch (NO), switch COM to GND
- P5: DRY top switch (NO), switch COM to GND
- P6: inductive sensor output (section 10)
- P7: spare

### 11i. Compactor wiring

| From | To |
|---|---|
| PCF8574 VCC / GND | 5 V rail / GND |
| PCF8574 SDA / SCL | GPIO 21 / GPIO 22 (same wires as LCD 1) |
| DRV8833 VM (VCC) / GND | 5 V 5 A adapter / GND (common GND with the ESP32) |
| DRV8833 SLP or EEP pin (if your board has one) | 5 V |
| DRV8833 OUT1 / OUT2 | WET motor |
| DRV8833 OUT3 / OUT4 | DRY motor |

**Rules:** only one compactor at a time, never while the flap servo moves, never during a user session.

### 11j. Changes to each bin
- **Back slot:** 16 mm wide, from the rim down to 150 mm, in the middle of the back wall. Stick a brush or rubber strip over it so waste can't squeeze out.
- **Side window:** 180 x 80 mm, high up on the inner side (290 to 370 mm). The chute from the flap ends here, so waste drops in **under** the parked plate.
- Leave about **60 mm free behind each bin** for the drive column.
- Bins still slide out of the front for emptying when the plate is parked at the top.

### 11k. Building it (order)
1. Cut the M8 threaded rod into 2 x 330 mm. Cut the smooth rods into 4 x 316 mm (3 from the 1000 mm rod, 1 from the 400 mm rod). Hacksaw, then file the ends.
2. Press the 608 bearings into the printed bearing blocks. Press the LM8UU and the M8 nut into the carriage.
3. Bolt the bottom bearing block and motor mount to the bin frame. Fit the motor and coupler.
4. Slide the guide rods and carriage on, thread the rod through the nut, fit the top bearing block. Tighten the two lock nuts on the top bearing (snug, not crushing).
5. Grease the threaded rod.
6. Cut the back slot and side window in the bin. Fit the brush strip.
7. Fix the plywood press plate to the carriage neck. Check it moves the full height by turning the rod by hand first.
8. Fit the micro switch so the carriage clicks it when the plate is just above the rim.
9. Wire the DRV8833 and PCF8574. Test each motor's direction at low duty before running a full cycle.

### 11l. Testing checklist
- [ ] Turning the rod by hand moves the plate smoothly top to bottom, no binding.
- [ ] Motor "down" really moves the plate down (else swap motor wires).
- [ ] Top switch stops the motor every time.
- [ ] Pressing a pile of crumpled paper stops by the "no change for 2 s" rule.
- [ ] Pulling the switch wire off makes it show "COMPACTOR ERROR" after the timeout.
- [ ] Servo moving while a compactor runs never happens (code lock).
- [ ] ESP32 doesn't reset when a motor starts (adapter + common GND).

### 11m. Compactor cost (Robu, checked 22 Nov)

| Item | Total |
|---|---|
| 2 x 25GA-370 motor (₹399) | ₹798 |
| DRV8833 | ₹79 |
| PCF8574T | ₹79 |
| 4 x 608ZZ (₹73) | ₹292 |
| 4 x LM8UU (₹44) | ₹176 |
| 8 mm smooth rod 1000 mm + 400 mm | ₹528 |
| 2 x micro switch (₹8) | ₹16 |
| **Robu total** | **₹1,968** |
| Hardware shop (M8 rod, nuts, screws, plywood plates, brush strip), estimate | about ₹330 |
| 3D prints (2 carriages, 4 bearing blocks, 2 motor mounts, 2 couplers), estimate | about ₹500 to ₹700 |
| **Both compactors** | **about ₹2,800 to ₹3,000** |

---

## 12. ESP32 pin map (complete) and the pin problem

The ESP32 DevKit has about 25 usable pins. After all the new sensors, here is everything:

| GPIO | Used by |
|---|---|
| 5, 18, 19, 23, 27 | RC522 (SS, SCK, MISO, MOSI, RST) |
| 21, 22 | I2C: LCD 1 (0x27) + PCF8574 (0x20) |
| 13 | MG996R signal |
| 4 | Buzzer |
| 32 / 33 | WET bin ultrasonic TRIG / ECHO (divider) |
| 25 / 14 | DRY bin ultrasonic TRIG / ECHO (divider) |
| 26 / 35 | Eyes ultrasonic TRIG / ECHO (divider) |
| 34 | Moisture AO |
| 16 | Moisture VCC (switched) |
| 36 | ESP32-CAM TX (backup UART receive; main link is Wi-Fi) |
| 39 | HX711 DT |
| 17 | HX711 SCK |
| 15 | IR break-beam receiver (INPUT_PULLUP) |
| PCF8574 P0 to P5 | Compactor motors + top switches |
| PCF8574 P6 | Inductive sensor |

**What's left:** GPIO 0, 2 and 12, which are "boot" pins that can stop the ESP32 starting or uploading if something pulls them the wrong way. Don't use them. GPIO 1 and 3 are the USB serial. So the ESP32 is **full**.

**Two honest flags:**
1. **GPIO 15 is also a boot pin**, but the harmless one: if it's low at power-on it only hides some boot messages. A break-beam receiver is fine there.
2. Earlier notes said the inductive sensor goes straight to an ESP32 pin. There's no pin for it, so it moves to **PCF8574 P6**. That's fine because the metal check is slow (a can sits there for a second), unlike the beam, which must be caught in milliseconds and so stays on a real ESP32 pin.

---

## 13. Power

| Load | Supply |
|---|---|
| ESP32 DevKit, RC522, LCD 1, PCF8574, HC-SR04s, moisture, HX711, IR beam, buzzer | ESP32's USB (computer or 5 V phone charger) |
| MG996R servo | 5 V 5 A adapter |
| DRV8833 (both compactor motors) | 5 V 5 A adapter |
| ESP32-CAM + LED ring | 5 V 5 A adapter |
| Arduino Uno weather box | its own USB |

- **Common GND:** the adapter's GND, the ESP32's GND and the CAM's GND are all joined. Without this, the servo and the UART won't work properly.
- **1000 µF capacitor** at the servo plug.
- **Peak current check:** servo up to about 2.5 A, one compactor motor up to about 1.5 A (never both at once by the code rule), CAM + LED ring about 0.5 A. That stays under 5 A.
- A DC barrel jack to screw-terminal adapter takes the 5 V 5 A plug onto the rails.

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

## 16. Solar panel and cabinet

- **Solar:** display only, labelled, not wired to anything. Explain it as how a real station would be powered (for example a 20 W panel with a 12 V 7 Ah battery).
- **Cabinet:** 660 x 400 x 800 mm. Lid is 6 mm plywood and carries only the camera and LED ring. Everything heavy (compactors, load cell base, servo bracket) bolts to the bin frames or the frame, never hangs from the plywood.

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
| Counting model / item-counting doc: 1 kg load cell | **5 kg** load cell |
| Counting model: 3D-printed flap, SG90, batch limit 150 g | **3 mm acrylic flap, MG996R**, batch limit set in testing (start 500 g) |
| Counting doc: Edge Impulse FOMO is the counter | **Groq vision is the main counter**, FOMO is the backup |
| WIRING.md: SG90, everything on computer USB, no camera | Old build. Needs rewriting once the new build is wired |
| Metal model notes: inductive sensor on an ESP32 pin | Inductive on **PCF8574 P6**, beam on **GPIO 15** |
| Nationals plan: DHT22 / rain / MQ-135 on the ESP32 | Weather on the **Uno**, MQ-135 only (no DHT22, no rain sensor) |
| Shopping list: MG90S servos, raindrop sensor, 5 V 3 A adapter | Not needed. Use MG996R and a **5 V 5 A** adapter |
| Robu cart: 9 print parts, ₹1,210 | Only the **3 ultrasonic brackets (₹141)** are still useful. The servo-compactor parts (₹668) and bag-splitter parts (₹542, which overlaps one mount and one bracket) can come out |
| Website + deck: "no camera, no AI" | Need updating for the camera + Groq |

---

## 19. Shopping still needed (no prices checked unless shown)

- MG996R servo
- 5 V 5 A adapter + barrel-jack screw terminal
- 5 kg load cell + HX711
- LJ18A3-8-Z/BX **5 V** inductive sensor
- IR break-beam pair (5 mm)
- White LED ring for the camera
- 3 mm acrylic sheet (flap)
- All compactor parts in section 11m (₹1,968 on Robu, checked 22 Nov)
- Already have (assumed): ESP32, ESP32-CAM, Uno, RC522 + cards, LCDs, HC-SR04s, moisture sensor, MQ-135, buzzer, solar panel

---

## 20. Build order (suggested)

1. Cabinet, bins, bin frames, side tray.
2. Compactors mechanically (turn by hand), then wired and tested alone.
3. Load cell + acrylic flap + MG996R; tip test with the 5 V 5 A adapter.
4. Moisture, eyes, inductive, IR beam on the flap/tray.
5. ESP32-CAM in the lid; Groq scan test on its own.
6. Join everything in the main sketch; full deposit tests.
7. Weather box.
8. Website and portal updates.
