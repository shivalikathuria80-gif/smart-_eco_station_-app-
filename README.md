# Smart Eco Station

A cardboard model (about 30 x 30 x 15 cm) of a smart waste station: tap an RFID card, drop your
waste, and the station sorts it into WET, DRY or METAL and adds points to your card in Firebase.

## What's where
| Path | What it is |
|---|---|
| `smart eco station.html` | Public website (Vercel project `smart-eco-station`) |
| `authority/authority.html` | PIN-protected Authority Portal: register / delete cards, adjust points, bin levels, live log (its own Vercel project) |
| `NYRC 2627/` | Firmware README, wiring, components and Firebase rules |
| `project-files/sketches/` | Arduino sketches: `EcoStation_Main` (ESP32) and the ESP32-CAM live feed |
| `project-files/models/` | 3D models: `Cardboard_Station_3D` (whole station), `Metal_Tray_3D`, `Servo_Push_Plate`, ultrasonic bracket STL |
| `project-files/plans/` | Nationals plans (`FINAL_NATIONALS_STACK.md` is the latest) |
| `project-files/wiring/`, `charts/`, `presentation/` | Wiring notes, poster charts, the deck |

## Current stack
ESP32 DevKit brain (computer USB) · RC522 RFID · 16x2 I2C LCD · ultrasonic "eyes" · moisture
sensor decides wet/dry · ESP32-CAM (GC2145) live view, mainly for dry waste · MG996R-class servo
tipping a 3 mm acrylic flap · inductive metal sensor + side metal tray with IR drop check ·
2 bin-fill ultrasonics · 2 big servo compactors · 5 V 5 A servo supply, common GND ·
separate Arduino Uno weather box (DHT22 + air quality, LCD 2) · solar panel for display only.

No longer used: load cell / HX711, bag splitter, threaded-rod compactor, rain sensor, solenoid,
buttons, 12 V supply, perfboard.
