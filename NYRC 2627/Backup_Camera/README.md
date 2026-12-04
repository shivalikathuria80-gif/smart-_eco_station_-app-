# ESP32-CAM sketches

The ESP32-CAM (GC2145 sensor, ribbon "RHYX M21-45") is back in the nationals build for
**live monitoring of the flap**, mainly to watch dry waste. The moisture sensor on the main
ESP32 still decides wet or dry.

| Folder | Board | Job |
|---|---|---|
| `../../project-files/sketches/Backup_Camera/EcoStation_Cam_LiveFeed/` | ESP32-CAM + CAM-MB | **Current.** Live video of the flap in a browser. GC2145 has no JPEG, so it grabs RGB565 and converts with `frame2jpg` (needs esp32 core 3.x).  |
| `../../project-files/sketches/Backup_Camera/EcoStation_Cam_ID/` | ESP32-CAM | Prints which camera sensor is fitted (used to find out it is a GC2145) |
| `EcoStation_Cam_Test/` | ESP32-CAM | Older stand-alone camera tester |
| `EcoStation_Main_Camera/` | ESP32 DevKit | Older main sketch where the camera decided wet/dry. Kept for reference only |

Removed (old approaches, not used any more): the Edge Impulse on-camera classifier
(`EcoStation_Cam`), the Teachable Machine photo server (`EcoStation_Cam_Server` +
`ClassifierServer`), and the old 12 V / LM2596 camera wiring.
