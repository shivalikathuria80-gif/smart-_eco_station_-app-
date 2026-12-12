# Weather Box (Arduino Uno) – How to test

## Wiring
| Part | Pin | Uno |
|---|---|---|
| MQ-135 | VCC | 5V |
| MQ-135 | GND | GND |
| MQ-135 | AO | A0 |
| DHT22 | + | 5V |
| DHT22 | - | GND |
| DHT22 | out | D2 |
| LCD I2C | VCC | 5V |
| LCD I2C | GND | GND |
| LCD I2C | SDA | A4 |
| LCD I2C | SCL | A5 |

Your DHT22 is the 3-pin module (+, -, out). It has the resistor built in, so no extra 10k resistor is needed.

## Libraries (Arduino IDE > Library Manager)
1. **DHT sensor library** by Adafruit (say "Install all" so Adafruit Unified Sensor comes too)
2. **LiquidCrystal I2C** by Frank de Brabander

## Steps
1. Board: Arduino Uno. Upload `EcoStation_Weather_Box.ino`.
2. Open Serial Monitor at **9600** baud.
3. LCD counts down 120 s (MQ-135 warm-up). Keep the sensor in clean air during this time.
4. It then quietly takes a 20-reading baseline (nothing is printed).
5. Every 2 s: LCD line 1 = temperature and humidity, line 2 = Air: GOOD / OK / BAD (no number).
   **For now the DHT22 is switched off** (`USE_DHT 0` near the top of the sketch), so line 1 just says "Eco Weather Box" and the Serial Monitor shows only `Air=`. Set `USE_DHT` to 1 to bring temperature and humidity back.
6. Test: breathe on the MQ-135 or hold a sanitizer cap near it. The label should switch to OK or BAD.

## Tips
- Screen blank but backlit: change `0x27` to `0x3F`, or turn the blue contrast screw on the back.
- "DHT error": check out is on D2 and the sensor is DHT22 (not DHT11).
- Label never reaches BAD: lower `POOR_JUMP` (for example 40 -> 25). Lower `OK_JUMP` too if OK never shows.
- No air numbers are shown anywhere; the label compares against the start-up baseline.
