/*
 * ============================================================================
 *  SMART ECO STATION  -  SOLAR STATION (Arduino Nano)
 * ============================================================================
 *  Shows how much the solar panel is making, on its own 16x2 LCD (LCD 3).
 *  For the indoor demo, shine a phone torch on the panel and watch it rise.
 *
 *    Line 1:  Solar  5.84 V
 *    Line 2:  a bar graph + SUN STRONG / GOOD / WEAK / DARK,
 *             switching every 3 s with the highest voltage seen since power-on
 *
 *  It is NOT wired to the ESP32. It only measures the panel.
 *  The same code also runs on an Arduino Uno (same pins: A0, A4, A5).
 *
 *  ---- WIRING -----------------------------------------------------------------
 *   Every resistor here is 1 k = brown-black-red-gold.
 *   Panel +  -> 1 k -> 1 k -> 1 k -> 1 k -> A0 -> 1 k -> GND
 *              (four 1 k in a row on the panel side = R1, 4 k;
 *               one 1 k from A0 to GND = R2)
 *   Panel -  -> GND  (Nano GND)
 *   Optional: 100 nF capacitor from A0 to GND (steadier reading)
 *   LCD (I2C backpack):  VCC -> 5V,  GND -> GND,  SDA -> A4,  SCL -> A5
 *   Nano power: its USB cable
 *
 *   With 4 k / 1 k the Nano can measure up to 25 V, so a 6 V, 9 V, 12 V or
 *   18 V panel is safe. Only three 1 k for the panel side? Set R1_OHMS to
 *   3000.0 (range 20 V). Only two? 2000.0 (range 15 V, fine for 6 V or 9 V
 *   panels, not for 12 V or more). NEVER connect the panel straight to A0
 *   without the resistors: anything above 5 V on A0 damages the Nano.
 *
 *   Using a ready "voltage sensor module" (small red board with S, +, -)
 *   instead? It has 30 k / 7.5 k inside: set R1_OHMS 30000.0, R2_OHMS 7500.0. Panel to its
 *   VCC/GND screw terminals, S -> A0, - -> GND, leave its + pin empty.
 *   Different resistors? Change R1_OHMS and R2_OHMS below.
 *
 *  ---- CHECK IT ---------------------------------------------------------------
 *   Measure the panel with a multimeter at the same moment as the LCD.
 *   If they differ, set CALIBRATION = multimeter / LCD (for example 6.10 / 5.95 = 1.025).
 *
 *  Library (Library Manager): LiquidCrystal I2C (Frank de Brabander)
 *  Board: "Arduino Nano" (Processor: ATmega328P; if upload fails try
 *         "ATmega328P (Old Bootloader)"). For an Uno pick "Arduino Uno".
 * ============================================================================
 */

#include <Wire.h>
#include <LiquidCrystal_I2C.h>

// ---------------------------------------------------------------- SETTINGS --
const float R1_OHMS       = 4000.0;    // panel + side: four 1 k in series (red module: 30000.0)
const float R2_OHMS       = 1000.0;    // GND side: one 1 k (red module: 7500.0)
const float PANEL_RATED_V = 6.0;       // the voltage printed on your panel (open-circuit if given)
const float CALIBRATION   = 1.000;     // multimeter / LCD, see "CHECK IT" above
const bool  SERIAL_PLOT   = true;      // prints "Solar_V:5.84" every 0.5 s (Tools > Serial Plotter)

#define PANEL_PIN A0
#define LCD_ADDR  0x27                 // try 0x3F if the screen stays blank
                                       // (two LCDs on one board need different addresses)

LiquidCrystal_I2C lcd(LCD_ADDR, 16, 2);

float peakV = 0;
float shownV = 0;                      // smoothed value on the LCD

// Bar graph blocks: 0..5 columns lit in one character
byte bars[6][8];

void makeBars() {
  for (int n = 0; n <= 5; n++) {
    byte row = 0;
    for (int c = 0; c < n; c++) row |= (0x10 >> c);
    for (int r = 0; r < 8; r++) bars[n][r] = (r == 0 || r == 7) ? 0 : row;   // thin gap top and bottom
    lcd.createChar(n, bars[n]);
  }
}

// The Nano's "5 V" from USB is often 4.6-5.1 V. This measures it against the
// chip's own 1.1 V reference, so the panel reading stays right either way.
long readVccMilliVolts() {
  ADMUX = _BV(REFS0) | _BV(MUX3) | _BV(MUX2) | _BV(MUX1);   // AVcc ref, read 1.1 V bandgap
  delay(2);
  ADCSRA |= _BV(ADSC);
  while (bit_is_set(ADCSRA, ADSC));
  long raw = ADCL;
  raw |= ADCH << 8;
  if (raw == 0) return 5000;
  return 1125300L / raw;                                       // 1.1 * 1023 * 1000
}

float readPanelVolts() {
  long vcc = readVccMilliVolts();
  analogRead(PANEL_PIN);                                       // first read after switching is junk
  long sum = 0;
  for (int i = 0; i < 32; i++) { sum += analogRead(PANEL_PIN); delay(1); }
  float pinV = (sum / 32.0) * (vcc / 1000.0) / 1023.0;
  return pinV * (R1_OHMS + R2_OHMS) / R2_OHMS * CALIBRATION;
}

const char* sunWord(float v) {
  float f = v / PANEL_RATED_V;
  if (f >= 0.80) return "STRONG";
  if (f >= 0.40) return "GOOD";
  if (f >= 0.10) return "WEAK";
  return "DARK";
}

// 6-character bar (30 steps) for 0 .. PANEL_RATED_V
void drawBar(float v) {
  int steps = constrain((int)(v / PANEL_RATED_V * 30.0 + 0.5), 0, 30);
  for (int i = 0; i < 6; i++) {
    int n = constrain(steps - i * 5, 0, 5);
    lcd.write((uint8_t)n);
  }
}

void setup() {
  Serial.begin(9600);
  lcd.init();
  lcd.backlight();
  makeBars();
  lcd.setCursor(0, 0); lcd.print("Smart Eco Solar");
  lcd.setCursor(0, 1); lcd.print("Starting...");
  delay(1500);
  lcd.clear();
  shownV = readPanelVolts();
}

void loop() {
  static unsigned long lastLcd = 0, lastSwap = 0;
  static bool showPeak = false;

  float v = readPanelVolts();
  if (v < 0.05) v = 0;                         // noise when the panel is unplugged / dark
  shownV = shownV * 0.6 + v * 0.4;             // smooth, but still follows a torch quickly
  if (shownV > peakV) peakV = shownV;

  if (millis() - lastSwap > 3000) { showPeak = !showPeak; lastSwap = millis(); }

  if (millis() - lastLcd > 500) {
    lastLcd = millis();
    float maxV = 5.0 * (R1_OHMS + R2_OHMS) / R2_OHMS;

    lcd.setCursor(0, 0);
    lcd.print("Solar ");
    if (shownV < 10) lcd.print(' ');
    lcd.print(shownV, 2);
    lcd.print(" V   ");

    lcd.setCursor(0, 1);
    if (shownV > maxV * 0.95) {
      lcd.print("TOO HIGH >");      // over the divider's range: disconnect the panel
      lcd.print((int)maxV);
      lcd.print("V   ");
    } else if (showPeak) {
      lcd.print("Peak ");
      if (peakV < 10) lcd.print(' ');
      lcd.print(peakV, 2);
      lcd.print(" V    ");
    } else {
      drawBar(shownV);
      lcd.print(' ');
      const char* w = sunWord(shownV);
      lcd.print(w);
      for (int i = strlen(w); i < 9; i++) lcd.print(' ');
    }

    if (SERIAL_PLOT) { Serial.print("Solar_V:"); Serial.println(shownV, 2); }
  }
  delay(50);
}
