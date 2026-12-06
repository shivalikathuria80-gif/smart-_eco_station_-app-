// Smart Eco Station - Weather Box (Arduino Uno, stand-alone)
// MQ-135 AO -> A0 | DHT22 DATA -> D2 | 16x2 I2C LCD (0x27) SDA -> A4, SCL -> A5
// Libraries: "DHT sensor library" (Adafruit) + "LiquidCrystal I2C"

#include <DHT.h>
#include <LiquidCrystal_I2C.h>

#define DHTPIN 2
#define AIRPIN A0
#define POOR_JUMP 40     // change above baseline = POOR
#define OK_JUMP   15     // change above baseline = OK

DHT dht(DHTPIN, DHT22);
LiquidCrystal_I2C lcd(0x27, 16, 2);   // try 0x3F if the screen stays blank

int baseline = 0;

void setup() {
  Serial.begin(9600);
  dht.begin();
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
  Serial.print("Baseline: "); Serial.println(baseline);
  lcd.clear();
}

void loop() {
  float t = dht.readTemperature();
  float h = dht.readHumidity();
  int air = analogRead(AIRPIN);
  int change = air - baseline;
  const char* q = "GOOD";
  if (change > POOR_JUMP)    q = "BAD ";
  else if (change > OK_JUMP) q = "OK  ";
  lcd.setCursor(0, 0);
  if (isnan(t) || isnan(h)) {
    lcd.print("DHT error       ");
  } else {
    lcd.print("T:"); lcd.print(t, 1); lcd.print("C ");
    lcd.print("H:"); lcd.print(h, 0); lcd.print("%   ");
  }
  lcd.setCursor(0, 1);
  lcd.print("Air:"); lcd.print(air); lcd.print(" ");
  lcd.print(q); lcd.print("     ");
  Serial.print("Temp: "); Serial.print(t, 1); Serial.print(" C   ");
  Serial.print("Humidity: "); Serial.print(h, 0); Serial.print(" %   ");
  Serial.print("Air: "); Serial.print(air);
  Serial.print(" (change "); Serial.print(change); Serial.print(")  ");
  Serial.println(q);
  delay(2000);
}
