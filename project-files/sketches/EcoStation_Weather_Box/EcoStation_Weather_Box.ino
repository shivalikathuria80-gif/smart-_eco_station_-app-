// Smart Eco Station - Weather Box (Arduino Uno, stand-alone)
// MQ-135 DO -> D3 (digital, no analog reading) | DHT22 DATA -> D2
// 16x2 I2C LCD (0x27) SDA -> A4, SCL -> A5
// Libraries: "DHT sensor library" (Adafruit) + "LiquidCrystal I2C"
// MQ-135 DO is LOW when air is bad (module's DO LED turns on).
// Set the GOOD/BAD point with the small blue knob on the MQ-135 board.

#include <DHT.h>
#include <LiquidCrystal_I2C.h>

#define DHTPIN 2
#define AIRPIN 3          // MQ-135 DO pin

DHT dht(DHTPIN, DHT22);
LiquidCrystal_I2C lcd(0x27, 16, 2);   // try 0x3F if the screen stays blank

void setup() {
  Serial.begin(9600);
  pinMode(AIRPIN, INPUT);
  dht.begin();
  lcd.init();
  lcd.backlight();
  for (int s = 120; s > 0; s--) {
    lcd.setCursor(0, 0); lcd.print("Eco Weather Box ");
    lcd.setCursor(0, 1); lcd.print("Warming up ");
    lcd.print(s); lcd.print("s  ");
    delay(1000);
  }
  lcd.clear();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  bool bad = (digitalRead(AIRPIN) == LOW);

  lcd.setCursor(0, 0);
  if (isnan(t) || isnan(h)) {
    lcd.print("DHT error       ");
  } else {
    lcd.print("T:"); lcd.print(t, 1); lcd.print("C ");
    lcd.print("H:"); lcd.print(h, 0); lcd.print("%   ");
  }
  lcd.setCursor(0, 1);
  if (bad) lcd.print("Air: BAD        ");
  else     lcd.print("Air: GOOD       ");

  Serial.print("T="); Serial.print(t);
  Serial.print(" H="); Serial.print(h);
  Serial.print(" Air="); Serial.println(bad ? "BAD" : "GOOD");
  delay(2000);
}
