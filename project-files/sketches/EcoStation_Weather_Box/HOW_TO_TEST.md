# Weather Box (Arduino Uno) – How to test

## Wiring
| Part | Pin | Uno |
|---|---|---|
| MQ-135 | VCC | 5V |
| MQ-135 | GND | GND |
| MQ-135 | AO | A0 |
| LCD I2C | VCC | 5V |
| LCD I2C | GND | GND |
| LCD I2C | SDA | A4 |
| LCD I2C | SCL | A5 |

## Library (Arduino IDE > Library Manager)
- **LiquidCrystal I2C** by Frank de Brabander

The box has no temperature or humidity sensor. The DHT22 was taken out on 12 Dec 2026.

## Steps
1. Board: Arduino Uno. Upload `EcoStation_Weather_Box.ino`.
2. Open Serial Monitor at **9600** baud.
3. LCD counts down 120 s (MQ-135 warm-up). Keep the sensor in clean air during this time.
4. It then quietly takes a 20-reading baseline (nothing is printed).
5. Every 2 s: LCD line 1 = Eco Weather Box, line 2 = Air: GOOD / OK / BAD (no number). The Serial Monitor shows `Air=GOOD`, `Air=OK` or `Air=BAD`.
6. Test: breathe on the MQ-135 or hold a sanitizer cap near it. The label should switch to OK or BAD.

## Tips
- Screen blank but backlit: change `0x27` to `0x3F`, or turn the blue contrast screw on the back.
- Label never reaches BAD: lower `POOR_JUMP` (for example 40 -> 25). Lower `OK_JUMP` too if OK never shows.
- No air numbers are shown anywhere; the label compares against the start-up baseline.
