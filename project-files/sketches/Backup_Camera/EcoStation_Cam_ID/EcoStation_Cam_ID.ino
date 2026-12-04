/*
 *  ESP32-CAM CAMERA ID CHECK (AI-Thinker board)
 *  Wakes the camera chip and asks it directly what it is.
 *  No Wi-Fi, no libraries. Serial Monitor 115200, press RST.
 *  Board: "AI Thinker ESP32-CAM" (ESP32 board package 3.x)
 */
#include <Wire.h>

#define PWDN_PIN  32
#define XCLK_PIN   0
#define SDA_PIN   26
#define SCL_PIN   27

int read8(uint8_t addr, uint8_t reg) {
  Wire.beginTransmission(addr); Wire.write(reg);
  if (Wire.endTransmission(true) != 0) return -1;
  if (Wire.requestFrom(addr, (uint8_t)1) != 1) return -1;
  return Wire.read();
}
int read16reg(uint8_t addr, uint16_t reg) {
  Wire.beginTransmission(addr); Wire.write(reg >> 8); Wire.write(reg & 0xFF);
  if (Wire.endTransmission(true) != 0) return -1;
  if (Wire.requestFrom(addr, (uint8_t)1) != 1) return -1;
  return Wire.read();
}
void write8(uint8_t addr, uint8_t reg, uint8_t val) {
  Wire.beginTransmission(addr); Wire.write(reg); Wire.write(val); Wire.endTransmission(true);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n===== CAMERA ID CHECK =====");

  pinMode(PWDN_PIN, OUTPUT);
  digitalWrite(PWDN_PIN, HIGH); delay(10);
  digitalWrite(PWDN_PIN, LOW);  delay(10);          // camera ON
  bool clk = ledcAttach(XCLK_PIN, 20000000, 1);     // 20 MHz clock to the camera
  ledcWrite(XCLK_PIN, 1);
  Serial.println(clk ? "  Camera clock: ON" : "  Camera clock: FAILED to start");
  delay(100);

  Wire.begin(SDA_PIN, SCL_PIN, 100000);

  Serial.println("[1] Who answers on the camera wires?");
  int found = 0;
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) { Serial.printf("  Chip at address 0x%02X\n", a); found++; }
  }
  if (!found) {
    Serial.println("  NOTHING answered. Ribbon not making contact, or camera is dead.");
    return;
  }

  Serial.println("[2] Chip ID registers:");
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() != 0) continue;
    Serial.printf("  Address 0x%02X:\n", a);
    // GC-family (GC2145 / GC032A / GC0308): page 0, regs F0/F1 (and 00)
    write8(a, 0xFE, 0x00);
    Serial.printf("    reg F0,F1 = %02X %02X   (GC2145 = 21 45, GC032A = 23 2A)\n", read8(a, 0xF0) & 0xFF, read8(a, 0xF1) & 0xFF);
    Serial.printf("    reg 00    = %02X      (GC0308 = 9B)\n", read8(a, 0x00) & 0xFF);
    // OV2640: bank 1, regs 0A/0B
    write8(a, 0xFF, 0x01);
    Serial.printf("    reg 0A,0B = %02X %02X   (OV2640 = 26 42)\n", read8(a, 0x0A) & 0xFF, read8(a, 0x0B) & 0xFF);
    // OV3660 / OV5640: 16-bit regs 300A/300B
    Serial.printf("    reg 300A,300B = %02X %02X (OV3660 = 36 60, OV5640 = 56 40)\n",
                  read16reg(a, 0x300A) & 0xFF, read16reg(a, 0x300B) & 0xFF);
  }
  Serial.println("\nCopy everything above and send it.");
}

void loop() {}
