# Smart Eco Station: cardboard build (3D)

> Update 4 Dec 2026: the 5 kg load cell and HX711 have been removed from the build. The model below was made before that, so it still shows them under the flap servo.

Open `cardboard_viewer.html` in any browser (it works offline). Drag to rotate, scroll to zoom, right-drag to pan.
Walls: **Solid** shows the cardboard look, **See-through** shows the inside, **Hidden** shows only the parts.
Sizes are real, in mm: the box is 300 W x 300 H x 150 D.

## The 36-second animation
1. Tap the RFID card on the RC522. LCD 1 says "Hi! Card 1".
2. Drop a wet item (fruit peel) through the opening in the roof.
3. It falls through the side "eye" ultrasonic beam (turns red) and lands on the acrylic flap. The load cell weighs it.
4. The ESP32-CAM scans from above (blue cone) and the moisture sensor says WET.
5. The MG996R tips the flap LEFT. The item slides into the WET bin (+10). The fill ultrasonic re-measures: 72%.
6. A dry item (paper ball): same steps, flap tips RIGHT into the DRY bin (+10).
7. A drink can lands on the orange metal spot. The inductive sensor says METAL and the flap stays level.
8. LCD 1 says "Put it in the side tray" with a 10 s timer. The can breaks the IR beam in the side tray (green): +10.
9. The WET bin is over 70%, so its big servo swings the press plate down, squashes the waste to 45%, and parks upright again.
10. Points saved: 10 + 10 + 10 = 30.
11. The Arduino Uno weather box keeps showing temperature, humidity and air quality on LCD 2 the whole time.

## Where everything goes
- **Front:** RFID RC522 (left) and LCD 1 (right).
- **Roof:** drop opening (front), ESP32-CAM on a hot-glued cardboard bracket looking straight down on the flap, ESP32 DevKit on a foam pad, breadboard, solar panel (display only, not wired).
- **Inside, top:** "eye" HC-SR04 on the left wall looking across the opening. Flap = 3 mm acrylic on the MG996R horn. The servo sits on a cardboard platform on top of the bare 5 kg load cell (one block under the back end, one block on top of the front end). HX711 on the shelf. Moisture sensor and inductive sensor (metal spot) on the flap.
- **Inside, bottom:** WET bin (left) and DRY bin (right), split by the cardboard divider. A fill HC-SR04 above each bin, on the front wall.
- **Compactors:** one big MG996R per bin, glued to the divider. Its shaft is the hinge of a grey-board press plate that parks upright against the back wall and swings down into the bin.
- **Right side:** metal side tray (glued and taped on) with an IR break-beam across its mouth.
- **Behind:** 5V 5A adapter for the 3 servos only, with GND shared with the ESP32. The ESP32 runs from the computer USB.
- **Left, separate:** Arduino Uno weather box with LCD 2 and an MQ-135 air quality sensor on top (the 3D model still shows the old DHT22, which is no longer used). It has its own USB.

Not in the build any more: bag splitter, threaded-rod compactor, rain sensor, perfboard, solenoid, buttons, 12V.

## Files
- `cardboard_viewer.html`: the animated, labelled viewer
- `cardboard_station.glb`: the whole model with named parts
- `stl/cardboard_station_full.stl`: the whole model as one STL (for viewing; this build is cardboard, not printed)
- `previews/`: 9 pictures
- `cardboard_viewer_source.html`: editable source (it loads three.js from a CDN)
