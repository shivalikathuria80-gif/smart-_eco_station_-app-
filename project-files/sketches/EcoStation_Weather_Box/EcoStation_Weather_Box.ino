// Smart Eco Station - Weather Box (Arduino Uno, stand-alone)
// MQ-135 AO -> A0 | DHT22 DATA -> D2 | 16x2 I2C LCD (0x27) SDA -> A4, SCL -> A5
// Libraries: "DHT sensor library" (Adafruit) + "LiquidCrystal I2C"
// Air is read on A0 but only GOOD / OK / BAD is shown (no numbers).

// TEMPORARY (12 Dec 2026): the DHT22 is reading 75.6 C / 0% and is switched off,
// so the box runs on the MQ-135 only. To bring the DHT22 back, set USE_DHT to 1.
#define USE_DHT 0

#if USE_DHT
#include <DHT.h>
#endif
#include <LiquidCrystal_I2C.h>

#define DHTPIN 2
#define AIRPIN A0
#define POOR_JUMP 40     // change above baseline = BAD
#define OK_JUMP   15     // change above baseline = OK

#if USE_DHT
DHT dht(DHTPIN, DHT22);
#endif
LiquidCrystal_I2C lcd(0x27, 16, 2);   // try 0x3F if the screen stays blank

int baseline = 0;

void setup() {
  Serial.begin(9600);
#if USE_DHT
  dht.begin();
#endif
  lcd.init();
  lcd.backlight();
  for (int s = 120; s > 0; s--) {
    lcd.setCursor(0, 0); lcd.print("Eco Weather Box ");
    lcd.setCursor(0, 1); lcd.print("Warming up ");
    lcd.print(s); lcd.print("s  ");
    delay(1000);
  }
  long sum = 0;
  for (int i = 0; i < 20; i++) { sum += analogRead(AIRPIN); delay(100); }
  baseline = sum / 20;
  lcd.clear();
}

void loop() {
  int change = analogRead(AIRPIN) - baseline;
  const char* q = "GOOD";
  if (change > POOR_JUMP)    q = "BAD ";
  else if (change > OK_JUMP) q = "OK  ";

  lcd.setCursor(0, 0);
#if USE_DHT
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  if (isnan(t) || isnan(h)) {
    lcd.print("DHT error       ");
  } else {
    lcd.print("T:"); lcd.print(t, 1); lcd.print("C ");
    lcd.print("H:"); lcd.print(h, 0); lcd.print("%   ");
  }
  Serial.print("T="); Serial.print(t);
  Serial.print(" H="); Serial.print(h);
  Serial.print(" ");
#else
  lcd.print("Eco Weather Box ");
#endif
  lcd.setCursor(0, 1);
  lcd.print("Air: "); lcd.print(q); lcd.print("       ");

  Serial.print("Air="); Serial.println(q);
  delay(2000);
}
