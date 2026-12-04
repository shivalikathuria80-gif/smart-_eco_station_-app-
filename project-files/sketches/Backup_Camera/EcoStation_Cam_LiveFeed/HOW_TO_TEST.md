# ESP32-CAM live feed test

Goal: see the camera's live video in your browser. Nothing else.
No extra libraries. No other wires. Main ESP32 DevKit is NOT used.

## 1. Connect
1. Push the ESP32-CAM onto the CAM-MB (camera facing up, pins fully in).
2. USB cable from the CAM-MB to the laptop.

## 2. Edit the sketch
Open `EcoStation_Cam_LiveFeed.ino` and change lines 23 and 24:
```
const char* WIFI_SSID     = "your wifi name";
const char* WIFI_PASSWORD = "your wifi password";
```
Wi-Fi must be **2.4 GHz** (the ESP32 cannot see 5 GHz). A phone hotspot works.

## 3. Board package (once)
Your camera is a **GC2145** (ribbon says RHYX M21-45). It needs the newer ESP32 package.
1. **Tools > Board > Boards Manager**, search **esp32** (by Espressif).
2. If the version is below **3.0**, pick the newest 3.x and click **Update/Install**.

## 4. Tools menu
- Board: **AI Thinker ESP32-CAM**
- Port: the COM port of the CAM-MB

## 5. Upload
Press Upload. If it sticks at `Connecting....`: hold **IO0** on the CAM-MB, tap **RST**, let go of IO0.

## 6. Get the address
1. Open Serial Monitor, set speed to **115200**.
2. Press **RST** on the board.
3. You will see:
```
[1] Starting camera...
  Sensor ID: 0x2145 (GC2145)
  Camera OK
[2] Connecting to Wi-Fi "..."....
  Wi-Fi OK
[3] READY
  OPEN THIS IN YOUR BROWSER:  http://192.168.1.45
```

## 7. Watch the feed
Type that address into Chrome on a laptop or phone that is on the **same Wi-Fi**.
The live video appears. Serial Monitor prints `Browser connected, streaming...`.

Only one browser tab at a time can watch the video.

## If something fails
| What you see | Fix |
|---|---|
| Stuck at `Connecting....` during upload | Hold IO0, tap RST, let go of IO0 |
| Garbage characters in Serial Monitor | Speed is not 115200 |
| `Camera error code: 0x106` | Board package below 3.x: update it (step 3). Already on 3.x: run the `EcoStation_Cam_ID` sketch and send the output |
| `Camera error code: 0x105` or `0x20004` | Reseat the camera ribbon, press RST |
| `no Wi-Fi after 20 s` | Wrong name/password, or Wi-Fi is 5 GHz |
| `Brownout detector was triggered` / keeps restarting | Weak USB power. Use a different USB port or a shorter, thicker cable |
| Page opens but no picture | Laptop/phone is on a different Wi-Fi, or another tab is already watching |
