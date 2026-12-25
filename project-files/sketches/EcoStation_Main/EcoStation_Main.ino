/*
 * ============================================================================
 *  SMART ECO STATION  -  MAIN CONTROLLER (ESP32 DevKit)  -  NATIONALS BUILD
 * ============================================================================
 *  One session:
 *    1. User taps RFID card (RC522)           -> checked live in Firebase /users
 *    2. User puts waste on the flap (one item, or a few with Groq)
 *    3. The item is seen by the "eyes" ultrasonic OR by the ESP32-CAM
 *       (sketch EcoStation_Camera; it catches flat dry waste the ultrasonic misses)
 *       GROQ AI (USE_GROQ): the camera asks a vision AI model on Groq how many
 *       items there are and which are WET / DRY / METAL. If the flap has mixed
 *       waste, the LCD names what to TAKE OFF (metal -> side tray), then the
 *       rest tips into one bin and EVERY item counted gets points.
 *       Groq not answering? The station falls back to one item at a time.
 *    4. Inductive sensor on the flap says METAL?
 *         yes -> flap stays level, user puts it in the side tray, IR beam
 *                checks the drop (+10)
 *         no  -> moisture sensor decides WET or DRY, MG996R tips the flap (+10)
 *    5. Up to MAX_ITEMS items per tap. Points are saved ONCE at the end.
 *    6. Two bin ultrasonics -> LCD + Firebase /bins (website + portal).
 *       A bin at 70% or more is squeezed down by its compactor servo when the
 *       station is idle (one servo at a time, never during a session).
 *
 *  KEEP THE FLAP EMPTY AND DRY WHEN YOU SWITCH ON: the station measures the
 *  empty flap (height + dry moisture) at boot, and tells the camera to learn it.
 *
 *  Feature switches below let you run without the parts you haven't built yet
 *  (camera, metal sensor + beam, compactors, fill LEDs). With all four set to
 *  false the station behaves like the tested moisture + eyes build.
 *
 *  Firebase paths (same as the website "smart eco station.html"):
 *    /users/{UID}          { name, points }
 *    /bins/{STATION_ID}    { zone, columns: { wet, dry }, updated }
 *    /logs/{pushId}        { type: scan|reward|alert, text, time }
 *
 *  Libraries (Arduino Library Manager):
 *    - MFRC522            (GithubCommunity)
 *    - ESP32Servo         (Kevin Harrington)
 *    - LiquidCrystal I2C  (Frank de Brabander)
 *  Board: "ESP32 Dev Module"  (esp32 core by Espressif, v2.x or v3.x)
 * ============================================================================
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ESPmDNS.h>
#include <SPI.h>
#include <MFRC522.h>
#include <ESP32Servo.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <time.h>

// ---------------------------------------------------------------- SETTINGS --
const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Realtime Database URL from the website's firebaseConfig (no trailing slash)
const char* FIREBASE_URL  = "https://smart-eco-station-default-rtdb.europe-west1.firebasedatabase.app";
// Leave "" if your DB rules allow writes; otherwise put a Database Secret here
const char* FIREBASE_AUTH = "";

const char* STATION_ID    = "STATION-01";     // shows as the bin card title
const char* STATION_ZONE  = "School Block A"; // shows under the bin card title

// ---- Feature switches: true = this part is wired and should be used
const bool USE_CAMERA     = true;   // ESP32-CAM running EcoStation_Camera on the same Wi-Fi
const bool USE_METAL      = true;   // inductive sensor (GPIO 39) + side-tray IR beam (GPIO 15)
const bool USE_COMPACTORS = true;   // two compactor MG996R servos (GPIO 17 wet, GPIO 4 dry)
const bool USE_FILL_LEDS  = false;  // PCF8574 board with 6 fill LEDs (set true once it's wired)
const bool USE_GROQ       = true;   // camera asks Groq AI to count + sort (key goes in the CAMERA's secrets.h)

// ---- Groq AI
const unsigned long REMOVE_TIME        = 20000; // time to take off the items the AI names
const unsigned long GROQ_RECHECK_EVERY = 5000;  // ask the AI again this often while items are taken off
const bool MOISTURE_OVERRIDES_AI       = true;  // AI says DRY but the moisture probe says WET -> WET bin

// ---- Camera link
const char* CAM_NAME = "ecocam";    // the camera's mDNS name (EcoStation_Camera CAM_NAME)
const char* CAM_IP   = "";          // "" = find it by name. If that fails, put the IP the
                                    // camera prints on Serial Monitor here, e.g. "192.168.1.50"

// ---- Points
const int POINTS_PER_ITEM  = 10;    // each WET or DRY item sorted
const int POINTS_PER_METAL = 10;    // each metal piece dropped in the side tray
const int MAX_ITEMS        = 5;     // items per card tap

// Item detection (ultrasonic #3, pointing DOWN at the flap from above)
const float ITEM_MIN_HEIGHT_CM = 0.5;  // item must be at least this much closer than the empty flap
const int   ITEM_CONFIRM_READS = 1;    // readings in a row that must see the item (raise to 2-3 if empty flap triggers)

// Moisture sensor (on the flap). Reads LOWER when wet. WET if the reading
// drops more than MOISTURE_DROP below the dry, empty flap measured at boot.
const int  MOISTURE_DROP  = 60;        // 0..4095 scale. Smaller = more items called WET
const bool MOISTURE_DEBUG = true;      // print the reading every 2 s on Serial Monitor

// Bin geometry (cm) - measure your own bins!
const float BIN_DEPTH_CM = 40.0;  // sensor to bottom of empty bin
const float FULL_GAP_CM  = 5.0;   // sensor to waste when we call it 100%
const int   FULL_ALERT_PERCENT = 90;

// Flap MG996R (5 V 5 A adapter, GND shared with the ESP32).
// Flap tilts the wrong way? swap SERVO_WET and SERVO_DRY.
const int SERVO_CENTER  = 90;
const int SERVO_WET     = 150;   // swapped 2026-11-17: bins are placed reversed
const int SERVO_DRY     = 30;
const int SERVO_MIN_US  = 500;   // pulse range (0 deg .. 180 deg); fine for the MG996R
const int SERVO_MAX_US  = 2400;
const int SERVO_STEP_MS = 8;     // ms per degree (ESP32 restarts when the flap moves? try 12 or 15)

// Compactors (one MG996R per bin). The plate parks upright at PARK and
// presses the waste at PRESS. SET THESE WHEN THE SERVO IS MOUNTED: start with
// PRESS only 20 degrees away from PARK and check it goes DOWN, then widen.
const int COMPACT_AT_PERCENT = 70;     // start squeezing at this fill level
const int WET_PARK  = 10,  WET_PRESS = 100;
const int DRY_PARK  = 10,  DRY_PRESS = 100;
const int COMPACT_STEP_MS   = 10;      // about 1 degree every 10 ms (slow = safer)
const unsigned long COMPACT_HOLD_MS = 2000;
const int COMPACT_MAX_TRIES = 2;       // still >= 70% after this many presses -> "check bin"

// Metal + side tray
const unsigned long METAL_DROP_TIME = 10000;  // time to drop metal in the side tray
const int METAL_LEVEL = LOW;                  // NPN inductive sensor pulls LOW on metal

// Timings (ms)
const unsigned long DEPOSIT_TIME     = 10000;  // time to put the FIRST item on the flap
const unsigned long NEXT_ITEM_TIME   = 8000;   // time to put each next item
const unsigned long ITEM_SETTLE_TIME = 1500;   // wait for item to rest on flap / soak the probe
const unsigned long CAM_POLL_EVERY   = 1000;   // how often to ask the camera while waiting
const unsigned long CAM_REFRESH_EVERY = 300000; // idle: re-learn empty flap every 5 min (if empty)
const unsigned long BIN_UPLOAD_EVERY = 15000;
const unsigned long WIFI_RETRY_EVERY = 10000;

// Ultrasonic reliability on USB power (see WIRING.md 1a)
const int           US_TRIES          = 5;    // pings per reading (median)
const unsigned long US_GAP_MS         = 60;   // pause between pings (and between sensors)
const unsigned long US_AFTER_SERVO_MS = 300;  // wait this long after any servo stops
const int           FLAP_CAL_TRIES    = 10;   // boot calibration attempts for the "eyes"

// ------------------------------------------------------------------- PINS --
// RC522 (SPI): SCK 18, MISO 19, MOSI 23
#define RFID_SS_PIN      5
#define RFID_RST_PIN     27
// I2C: SDA 21, SCL 22  (LCD + optional PCF8574)
#define LCD_ADDR         0x27      // try 0x3F if screen stays blank
#define PCF_ADDR         0x20      // PCF8574T board with A0-A2 all to GND
#define SERVO_PIN        13        // flap MG996R
#define WET_COMPACT_PIN  17        // WET compactor MG996R
#define DRY_COMPACT_PIN  4         // DRY compactor MG996R
#define BUZZER_PIN       2         // optional (unplug it if uploads ever fail)
// Ultrasonic HC-SR04 (ECHO is 5V -> 1k/2.2k voltage divider)
#define WET_TRIG_PIN     32
#define WET_ECHO_PIN     33
#define DRY_TRIG_PIN     25
#define DRY_ECHO_PIN     14
#define ITEM_TRIG_PIN    26        // ultrasonic #3 = the "eyes" above the flap
#define ITEM_ECHO_PIN    35
// Moisture sensor: AO on an ADC1 pin (ADC2 stops working with WiFi on)
#define MOISTURE_PIN     34
#define MOISTURE_PWR     16        // VCC switched: probe lasts longer
// Metal
#define METAL_PIN        39        // inductive sensor output, 10k pull-up to 3V3 (no internal pull-up)
#define BEAM_PIN         15        // IR break-beam receiver (INPUT_PULLUP)

// Fill LEDs on the PCF8574 (pin number on the board). LED + resistor from
// 5V to the PCF pin: the pin pulls LOW to light it.
// green < 50%, blue 50-69%, red >= 70%
#define LED_WET_GREEN 0
#define LED_WET_BLUE  1
#define LED_WET_RED   2
#define LED_DRY_GREEN 3
#define LED_DRY_BLUE  4
#define LED_DRY_RED   5

// ---------------------------------------------------------------- OBJECTS --
MFRC522 rfid(RFID_SS_PIN, RFID_RST_PIN);
LiquidCrystal_I2C lcd(LCD_ADDR, 16, 2);
Servo flap, wetPress, dryPress;

int wetLevel = 0, dryLevel = 0;
bool wetAlertSent = false, dryAlertSent = false;
unsigned long lastBinUpload = 0, lastWifiRetry = 0, lastMoisturePrint = 0;
float flapEmptyCm = 0;      // ultrasonic #3 to the empty flap, measured at boot
int   moistureDry = 4095;   // moisture of the dry, empty flap, measured at boot

// ================================================================ HELPERS ==
void beep(int times, int ms = 80) {
  for (int i = 0; i < times; i++) {
    digitalWrite(BUZZER_PIN, HIGH); delay(ms);
    digitalWrite(BUZZER_PIN, LOW);  delay(ms);
  }
}

void lcdShow(const String& l1, const String& l2) {
  lcd.clear();
  lcd.setCursor(0, 0); lcd.print(l1.substring(0, 16));
  lcd.setCursor(0, 1); lcd.print(l2.substring(0, 16));
}

void lcdIdle() {
  lcdShow("Wet:" + String(wetLevel) + "% Dry:" + String(dryLevel) + "%",
          (wetLevel >= FULL_ALERT_PERCENT || dryLevel >= FULL_ALERT_PERCENT)
            ? "!! BIN FULL !!" : "Tap your card");
}

// "41 9E FE 03" fits the 16-char LCD; longer 7/10-byte UIDs drop the spaces
String lcdUid(const String& uid) {
  if (uid.length() <= 16) return uid;
  String c = uid;
  c.replace(" ", "");
  return c;
}

String timeNow() {
  struct tm t;
  if (!getLocalTime(&t, 100)) return "--:--:--";
  char buf[12];
  strftime(buf, sizeof(buf), "%I:%M:%S %p", &t);
  return String(buf);
}

// UID bytes -> "A3 5F 8C 12" (same format the website registers)
String readUid() {
  String uid;
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (i) uid += " ";
    if (rfid.uid.uidByte[i] < 0x10) uid += "0";
    uid += String(rfid.uid.uidByte[i], HEX);
  }
  uid.toUpperCase();
  return uid;
}

String urlEncode(const String& s) {
  String out;
  for (char c : s) out += (c == ' ') ? String("%20") : String(c);
  return out;
}

String jsonEscape(const String& s) {
  String out;
  for (char c : s) { if (c == '"' || c == '\\') out += '\\'; out += c; }
  return out;
}

// ============================================================== FIREBASE ==
bool firebaseOk = false;   // true if the last firebase() call got HTTP 200

// method: GET / PUT / PATCH / POST. Returns response body, "" on failure.
String firebase(const char* method, const String& path, const String& body = "") {
  firebaseOk = false;
  if (WiFi.status() != WL_CONNECTED) return "";
  WiFiClientSecure client;
  client.setInsecure();                   // skip cert check (fine for a school project)
  HTTPClient http;
  String url = String(FIREBASE_URL) + "/" + path + ".json";
  if (strlen(FIREBASE_AUTH)) url += "?auth=" + String(FIREBASE_AUTH);
  if (!http.begin(client, url)) return "";
  http.addHeader("Content-Type", "application/json");
  int code = http.sendRequest(method, body);
  String resp = (code > 0) ? http.getString() : "";
  http.end();
  if (code != 200) {
    Serial.printf("[Firebase] %s %s -> %d %s\n", method, path.c_str(), code, resp.c_str());
    return "";
  }
  firebaseOk = true;
  return resp;
}

void pushLog(const char* type, const String& text) {
  firebase("POST", "logs",
           "{\"type\":\"" + String(type) + "\",\"text\":\"" + jsonEscape(text) +
           "\",\"time\":\"" + timeNow() + "\"}");
}

// Card looked up live in /users (registered on the Authority Portal).
// "" = not registered. Check firebaseOk: false means "no connection".
String getUserName(const String& uid) {
  String r = firebase("GET", "users/" + urlEncode(uid) + "/name");
  if (!firebaseOk) {                      // one retry: Wi-Fi/TLS hiccups happen
    delay(300);
    r = firebase("GET", "users/" + urlEncode(uid) + "/name");
  }
  r.trim();
  if (r.length() < 2 || r == "null") return "";
  return r.substring(1, r.length() - 1);  // strip JSON quotes
}

// Adds points on the server (atomic increment). Returns new total, -1 on failure.
long addPoints(const String& uid, int delta) {
  String path = "users/" + urlEncode(uid) + "/points";
  String r = firebase("PUT", path, "{\".sv\":{\"increment\":" + String(delta) + "}}");
  r.trim();
  if (r == "") return -1;
  return r.toInt();
}

void uploadBinLevels() {
  firebase("PATCH", "bins/" + String(STATION_ID),
           "{\"zone\":\"" + jsonEscape(STATION_ZONE) + "\","
           "\"columns\":{\"wet\":" + String(wetLevel) + ",\"dry\":" + String(dryLevel) + "},"
           "\"updated\":\"" + timeNow() + "\"}");
}

// ================================================================ CAMERA ==
// Talks to EcoStation_Camera over Wi-Fi. If the camera doesn't answer, the
// station carries on with the ultrasonic only and tries the camera again later.
String camAddr = "";
unsigned long camRetryAt = 0;   // camera skipped until this time after a failure

bool camReady() {
  if (!USE_CAMERA || WiFi.status() != WL_CONNECTED) return false;
  if (millis() < camRetryAt) return false;
  if (camAddr.length()) return true;
  if (strlen(CAM_IP)) { camAddr = CAM_IP; return true; }
  IPAddress ip = MDNS.queryHost(CAM_NAME, 2000);
  if (ip == IPAddress(0, 0, 0, 0)) {
    Serial.println("[Cam] can't find \"ecocam\" - is it on? (or set CAM_IP)");
    camRetryAt = millis() + 30000;
    return false;
  }
  camAddr = ip.toString();
  Serial.println("[Cam] found at " + camAddr);
  return true;
}

String camGet(const char* path, int timeoutMs = 2500) {
  if (!camReady()) return "";
  WiFiClient client;
  HTTPClient http;
  http.setConnectTimeout(1500);
  http.setTimeout(timeoutMs);
  if (!http.begin(client, "http://" + camAddr + path)) return "";
  int code = http.GET();
  String r = (code == 200) ? http.getString() : "";
  http.end();
  if (code != 200) {
    Serial.printf("[Cam] %s failed (%d) - trying again in 30 s\n", path, code);
    camRetryAt = millis() + 30000;
    if (!strlen(CAM_IP)) camAddr = "";       // look it up again next time (IP may change)
  }
  r.trim();
  return r;
}

// 1 = camera sees an item, 0 = flap looks empty, -1 = no answer
int camSeesItem() {
  String r = camGet("/scan");
  if (r.startsWith("ITEM=1")) return 1;
  if (r.startsWith("ITEM=0")) return 0;
  return -1;
}

bool camLearnEmpty() {
  return camGet("/empty", 4000) == "OK";
}

// ---- Groq AI answer from the camera:
//   "OK,N=3,WET=1,DRY=2,METAL=0,SORT=DRY,REMOVE=banana peel;can"
struct AiResult {
  int n = 0, wet = 0, dry = 0, metal = 0;
  String sort = "NONE";        // WET, DRY or NONE (only metal / nothing)
  String remove[5];            // items the user must take off
  int removeN = 0;
};

String field(const String& r, const char* key) {
  String k = String(key) + "=";
  int i = r.indexOf(k);
  if (i < 0) return "";
  i += k.length();
  int j = (strcmp(key, "REMOVE") == 0) ? r.length() : r.indexOf(',', i);
  if (j < 0) j = r.length();
  return r.substring(i, j);
}

// true = the AI answered. Takes 1-5 s (photo goes to Groq and back).
bool aiCount(AiResult& a) {
  if (!USE_GROQ) return false;
  String r = camGet("/count", 45000);
  Serial.println("[AI] " + (r.length() ? r : String("no answer")));
  if (!r.startsWith("OK")) return false;
  a = AiResult();
  a.n = field(r, "N").toInt();
  a.wet = field(r, "WET").toInt();
  a.dry = field(r, "DRY").toInt();
  a.metal = field(r, "METAL").toInt();
  a.sort = field(r, "SORT");
  String rem = field(r, "REMOVE");
  while (rem.length() && a.removeN < 5) {
    int k = rem.indexOf(';');
    String one = (k < 0) ? rem : rem.substring(0, k);
    one.trim();
    if (one.length()) a.remove[a.removeN++] = one;
    rem = (k < 0) ? "" : rem.substring(k + 1);
  }
  if (a.removeN == 0 && a.metal > 0) a.remove[a.removeN++] = "metal";
  return true;
}

// ============================================================ ULTRASONIC ==
unsigned long servoOffAt = 0;   // millis() when a servo was last switched off
bool servoOn = false;           // true while ANY servo is powered

float pingOnce(int trig, int echo) {
  digitalWrite(trig, LOW);  delayMicroseconds(4);
  digitalWrite(trig, HIGH); delayMicroseconds(10);
  digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 30000);
  if (us <= 0) return -1;
  float cm = us * 0.0343 / 2.0;
  return (cm < 2 || cm > 400) ? -1 : cm;
}

// Median of up to US_TRIES good pings. Never pings while a servo is powered.
float readDistanceCm(int trig, int echo, float fallback = BIN_DEPTH_CM) {
  if (servoOn) return fallback;
  unsigned long since = millis() - servoOffAt;
  if (since < US_AFTER_SERVO_MS) delay(US_AFTER_SERVO_MS - since);

  float good[US_TRIES];
  int n = 0;
  for (int i = 0; i < US_TRIES; i++) {
    delay(US_GAP_MS);
    float cm = pingOnce(trig, echo);
    if (cm > 0) good[n++] = cm;
  }
  if (n == 0) return fallback;
  for (int i = 1; i < n; i++) {
    float v = good[i]; int j = i - 1;
    while (j >= 0 && good[j] > v) { good[j + 1] = good[j]; j--; }
    good[j + 1] = v;
  }
  return good[n / 2];
}

int toPercent(float distance) {
  float pct = (BIN_DEPTH_CM - distance) / (BIN_DEPTH_CM - FULL_GAP_CM) * 100.0;
  return constrain((int)pct, 0, 100);
}

// ============================================================ FILL LEDS ==
void setFillLeds() {
  if (!USE_FILL_LEDS) return;
  uint8_t on = 0;                                   // bits of LEDs to light
  on |= 1 << (wetLevel >= COMPACT_AT_PERCENT ? LED_WET_RED : wetLevel >= 50 ? LED_WET_BLUE : LED_WET_GREEN);
  on |= 1 << (dryLevel >= COMPACT_AT_PERCENT ? LED_DRY_RED : dryLevel >= 50 ? LED_DRY_BLUE : LED_DRY_GREEN);
  Wire.beginTransmission(PCF_ADDR);
  Wire.write((uint8_t)~on);                         // LOW = LED on
  Wire.endTransmission();
}

void updateBinLevels() {
  wetLevel = toPercent(readDistanceCm(WET_TRIG_PIN, WET_ECHO_PIN));
  dryLevel = toPercent(readDistanceCm(DRY_TRIG_PIN, DRY_ECHO_PIN));
  Serial.printf("[Bins] wet=%d%% dry=%d%%\n", wetLevel, dryLevel);
  setFillLeds();

  if (wetLevel >= FULL_ALERT_PERCENT && !wetAlertSent) {
    pushLog("alert", String(STATION_ID) + " - WET bin is " + wetLevel + "% full. Please empty.");
    wetAlertSent = true;
  } else if (wetLevel < FULL_ALERT_PERCENT - 20) wetAlertSent = false;

  if (dryLevel >= FULL_ALERT_PERCENT && !dryAlertSent) {
    pushLog("alert", String(STATION_ID) + " - DRY bin is " + dryLevel + "% full. Please empty.");
    dryAlertSent = true;
  } else if (dryLevel < FULL_ALERT_PERCENT - 20) dryAlertSent = false;
}

// ================================================================ SERVOS ==
// PWM only while moving: a detached MG996R draws almost nothing, which keeps
// the 5 V rail clean for the ultrasonics. Only ONE servo is ever powered.
void servoStart(Servo& s, int pin, int angle) {
  s.setPeriodHertz(50);
  s.attach(pin, SERVO_MIN_US, SERVO_MAX_US);
  s.write(angle);
  servoOn = true;
}

void servoStop(Servo& s, int pin) {
  delay(150);                                    // let it finish the last step
  s.detach();
  pinMode(pin, OUTPUT); digitalWrite(pin, LOW);
  servoOn = false;
  servoOffAt = millis();
}

// One degree at a time: smaller current spikes, gentler on the gears
void sweep(Servo& s, int& angle, int target, int stepMs) {
  int step = (target > angle) ? 1 : -1;
  while (angle != target) {
    angle += step;
    s.write(angle);
    delay(stepMs);
  }
}

int flapAngle = SERVO_CENTER;

void tipFlap(bool wet) {
  servoStart(flap, SERVO_PIN, flapAngle);
  sweep(flap, flapAngle, wet ? SERVO_WET : SERVO_DRY, SERVO_STEP_MS);
  delay(800);                                    // let the waste slide off
  sweep(flap, flapAngle, SERVO_CENTER, SERVO_STEP_MS);
  servoStop(flap, SERVO_PIN);
}

// ============================================================ COMPACTORS ==
struct Compactor {
  const char* name;
  Servo* servo;
  int pin, park, press;
  int* level;
  int tries;        // presses since the bin was last below COMPACT_AT_PERCENT
  bool locked;      // "check bin": wait until it's emptied
};
Compactor wetC = { "WET", &wetPress, WET_COMPACT_PIN, WET_PARK, WET_PRESS, &wetLevel, 0, false };
Compactor dryC = { "DRY", &dryPress, DRY_COMPACT_PIN, DRY_PARK, DRY_PRESS, &dryLevel, 0, false };

void pressOnce(Compactor& c) {
  int angle = c.park;
  lcdShow("Compacting " + String(c.name), "Please wait...");
  Serial.printf("[Compactor] %s press (fill %d%%)\n", c.name, *c.level);
  servoStart(*c.servo, c.pin, angle);
  sweep(*c.servo, angle, c.press, COMPACT_STEP_MS);
  delay(COMPACT_HOLD_MS);
  sweep(*c.servo, angle, c.park, COMPACT_STEP_MS);
  servoStop(*c.servo, c.pin);
}

// Parks each plate once at boot so they start in a known place
void parkCompactors() {
  if (!USE_COMPACTORS) return;
  servoStart(wetPress, WET_COMPACT_PIN, WET_PARK); delay(500); servoStop(wetPress, WET_COMPACT_PIN);
  servoStart(dryPress, DRY_COMPACT_PIN, DRY_PARK); delay(500); servoStop(dryPress, DRY_COMPACT_PIN);
}

// Called only when no session is running. WET first, one at a time.
// Returns true if a compactor moved.
bool checkCompactor(Compactor& c) {
  if (*c.level < COMPACT_AT_PERCENT) {           // below 70%: all good
    c.tries = 0;
    if (c.locked && *c.level < COMPACT_AT_PERCENT - 20) {
      c.locked = false;                          // bin was emptied
      Serial.printf("[Compactor] %s unlocked (bin emptied)\n", c.name);
    }
    return false;
  }
  if (c.locked) return false;
  if (c.tries >= COMPACT_MAX_TRIES) {            // pressed twice and still >= 70%
    c.locked = true;
    lcdShow("Compactor", "check " + String(c.name) + " bin");
    pushLog("alert", String(STATION_ID) + " - " + c.name + " compactor: bin still " +
            String(*c.level) + "% after pressing. Please check / empty.");
    beep(3, 200);
    delay(3000);
    return false;
  }
  pressOnce(c);
  c.tries++;
  updateBinLevels();
  uploadBinLevels();
  pushLog("alert", String(STATION_ID) + " - " + c.name + " bin compacted, now " + String(*c.level) + "%");
  return true;
}

void runCompactors() {
  if (!USE_COMPACTORS) return;
  if (checkCompactor(wetC)) { lcdIdle(); return; }   // one per check
  if (checkCompactor(dryC)) lcdIdle();
}

// ===================================================== ITEM + MOISTURE ==
float flapDistanceCm() {
  return readDistanceCm(ITEM_TRIG_PIN, ITEM_ECHO_PIN, flapEmptyCm);
}

bool ultrasonicSeesItem() {
  float limit = flapEmptyCm - ITEM_MIN_HEIGHT_CM;
  for (int i = 0; i < ITEM_CONFIRM_READS; i++) {
    float cm = flapDistanceCm();               // no echo -> flapEmptyCm (= nothing there)
    if (cm >= limit) return false;
    Serial.printf("[Flap] close reading %d/%d: now=%.1f cm  empty=%.1f cm\n",
                  i + 1, ITEM_CONFIRM_READS, cm, flapEmptyCm);
  }
  return true;
}

// Ultrasonic first (fast); camera too, when asked (askCam)
bool itemOnFlap(bool askCam) {
  if (ultrasonicSeesItem()) return true;
  if (askCam && camSeesItem() == 1) { Serial.println("[Cam] item seen by camera"); return true; }
  return false;
}

int readMoisture() {
  digitalWrite(MOISTURE_PWR, HIGH);
  delay(100);
  long sum = 0;
  for (int i = 0; i < 16; i++) { sum += analogRead(MOISTURE_PIN); delay(5); }
  digitalWrite(MOISTURE_PWR, LOW);
  return sum / 16;
}

bool metalOnFlap() {
  if (!USE_METAL) return false;
  int hits = 0;
  for (int i = 0; i < 10; i++) { if (digitalRead(METAL_PIN) == METAL_LEVEL) hits++; delay(20); }
  return hits >= 6;                              // most of 10 reads say metal
}

bool moistureSaysWet() {
  // Wettest of 5 reads over ~1 s: a whole fruit only lightly touches the probe
  int moisture = readMoisture();
  for (int i = 0; i < 4; i++) { delay(100); moisture = min(moisture, readMoisture()); }
  Serial.printf("[Moisture] item=%d dry-flap=%d wet-below=%d\n",
                moisture, moistureDry, moistureDry - MOISTURE_DROP);
  return moisture < moistureDry - MOISTURE_DROP;
}

// Waits up to waitMs for something to land on the flap. false = nothing came.
bool waitForItem(unsigned long waitMs, int itemNo) {
  unsigned long start = millis(), lastCam = 0;
  int shown = -1;
  bool seen = false;
  while (millis() - start < waitMs) {
    int left = (waitMs - (millis() - start) + 999) / 1000;
    if (left != shown) {
      lcdShow(itemNo == 1 ? "Put waste on" : "Item " + String(itemNo) + "? Put it", "the flap... " + String(left) + "s");
      shown = left;
    }
    bool askCam = millis() - lastCam > CAM_POLL_EVERY;
    if (askCam) lastCam = millis();
    if (itemOnFlap(askCam)) { seen = true; break; }
    if (metalOnFlap()) { seen = true; break; }   // a flat can may be too low for the eyes
  }
  if (!seen) return false;
  lcdShow("Item detected", "Checking...");
  delay(ITEM_SETTLE_TIME);                       // let the items settle / user lets go
  return true;
}

// One item, no AI: returns "WET", "DRY", "METAL" or "NONE" (taken back off)
String classifySingle() {
  if (metalOnFlap()) return "METAL";
  if (!itemOnFlap(true)) return "NONE";
  return moistureSaysWet() ? "WET" : "DRY";
}

// ---- IR beam counter: counts drops into the side tray even while the
// station is busy talking to Groq. Only counts while armed.
volatile int beamDrops = 0;
volatile unsigned long beamLastMs = 0;
volatile bool beamArmed = false;
void IRAM_ATTR beamIsr() {
  unsigned long now = millis();
  if (beamArmed && now - beamLastMs > 300) { beamDrops++; beamLastMs = now; }
}
void armBeam(bool on) {
  if (!USE_METAL) return;
  noInterrupts(); beamDrops = 0; beamLastMs = millis(); beamArmed = on; interrupts();
}

// Metal: flap stays level, user moves it to the side tray. The beam only
// counts while armed, so throwing paper straight in gives nothing.
bool metalToTray() {
  beep(1);
  int idle = digitalRead(BEAM_PIN);              // beam state when nothing is falling
  unsigned long start = millis();
  int shown = -1;
  while (millis() - start < METAL_DROP_TIME) {
    int left = (METAL_DROP_TIME - (millis() - start) + 999) / 1000;
    if (left != shown) { lcdShow("METAL! Put it in", "side tray... " + String(left) + "s"); shown = left; }
    if (digitalRead(BEAM_PIN) != idle) {
      delay(5);
      if (digitalRead(BEAM_PIN) != idle) return true;   // still broken: real drop
    }
  }
  return false;
}

// After a tip: if the eyes or camera still see something, tip once more
void checkFlapEmpty(bool wet) {
  if (!itemOnFlap(true)) return;
  Serial.println("[Flap] still something on the flap - tipping again");
  lcdShow("Flap not empty", "Tipping again...");
  tipFlap(wet);
}

// Measures the empty flap with the "eyes". Tries several times.
bool calibrateFlap() {
  for (int i = 0; i < FLAP_CAL_TRIES; i++) {
    float cm = readDistanceCm(ITEM_TRIG_PIN, ITEM_ECHO_PIN, 0);
    if (cm >= 3) { flapEmptyCm = cm; return true; }
    Serial.printf("[Flap] calibration try %d: no reading\n", i + 1);
    delay(200);
  }
  return false;
}

// ============================================================ AI BATCH ==
// Handles a flap the AI has counted. Adds to the session's totals.
// Returns false if the session must stop (bin full, or still mixed).
bool aiBatch(AiResult a, int room, int& items, int& points, int& wetN, int& dryN, int& metalN) {
  lcdShow("AI sees " + String(a.n) + " item" + (a.n == 1 ? "" : "s"),
          "W" + String(a.wet) + " D" + String(a.dry) + " Metal" + String(a.metal));
  beep(1);
  delay(1800);

  // ---- 1. Take off what doesn't belong (metal goes in the side tray)
  int metalSeen = a.metal;
  armBeam(metalSeen > 0);
  unsigned long start = millis(), lastAsk = millis(), lastSwap = 0;
  int showIdx = 0;
  while (a.removeN > 0 && millis() - start < REMOVE_TIME) {
    if (millis() - lastSwap > 1500) {                     // one name at a time
      lastSwap = millis();
      int left = (REMOVE_TIME - (millis() - start) + 999) / 1000;
      String what = a.remove[showIdx % a.removeN];
      bool isMetal = what == "metal" || (a.metal > 0 && showIdx % 2 == 1);
      lcdShow("Take off: " + String(left) + "s", isMetal ? "Metal->side tray" : what);
      showIdx++;
    }
    if (millis() - lastAsk > GROQ_RECHECK_EVERY) {        // did they take it off?
      AiResult b;
      if (aiCount(b)) {
        metalSeen = max(metalSeen, b.metal);
        a = b;
        if (a.n == 0) break;                              // everything taken off
      }
      lastAsk = millis();
      lastSwap = 0;
    }
    delay(50);
  }
  armBeam(false);
  int metalPts = min((int)beamDrops, metalSeen);
  metalPts = min(metalPts, room);
  if (metalPts > 0) {
    metalN += metalPts; items += metalPts; points += metalPts * POINTS_PER_METAL; room -= metalPts;
    lcdShow("Metal OK!", "+" + String(metalPts * POINTS_PER_METAL) + " pts");
    beep(2);
    delay(1500);
  }

  if (a.removeN > 0) {                                    // time ran out, still mixed
    lcdShow("Still mixed:", "not sorted");
    beep(3, 200);
    pushLog("alert", String(STATION_ID) + " - mixed waste left on the flap (" + a.remove[0] + ")");
    delay(3000);
    return false;
  }
  if (a.n == 0 || a.sort == "NONE") return true;          // nothing left to tip

  // ---- 2. Everything left is one type: tip it
  bool wet = (a.sort == "WET");
  int count = wet ? a.wet : a.dry;
  if (!wet && MOISTURE_OVERRIDES_AI && moistureSaysWet()) {
    Serial.println("[AI] AI said DRY but the moisture probe is wet -> WET bin");
    wet = true;
  }
  updateBinLevels();
  if ((wet ? wetLevel : dryLevel) >= 100) {
    lcdShow(wet ? "WET bin FULL" : "DRY bin FULL", "Not sorted");
    beep(3, 200);
    pushLog("alert", String(STATION_ID) + " - " + (wet ? "WET" : "DRY") + " bin full, items rejected");
    delay(3000);
    return false;
  }
  lcdShow(String(count) + (wet ? " WET item" : " DRY item") + (count == 1 ? "" : "s"),
          wet ? "-> Wet bin" : "-> Dry bin");
  tipFlap(wet);
  checkFlapEmpty(wet);
  count = min(max(count, 1), max(room, 0));      // never more than the 5-item cap
  items += count; points += count * POINTS_PER_ITEM;
  if (wet) wetN += count; else dryN += count;
  lcdShow("+" + String(count * POINTS_PER_ITEM) + " pts  (" + String(items) + "/" + String(MAX_ITEMS) + ")",
          "Session: " + String(points));
  beep(1);
  delay(1500);
  return true;
}

// ================================================================= SETUP ==
void setup() {
  Serial.begin(115200);

  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(WET_TRIG_PIN, OUTPUT); pinMode(WET_ECHO_PIN, INPUT);
  pinMode(DRY_TRIG_PIN, OUTPUT); pinMode(DRY_ECHO_PIN, INPUT);
  pinMode(ITEM_TRIG_PIN, OUTPUT); pinMode(ITEM_ECHO_PIN, INPUT);
  pinMode(MOISTURE_PWR, OUTPUT); digitalWrite(MOISTURE_PWR, LOW);
  pinMode(METAL_PIN, INPUT);                     // external 10k pull-up to 3V3
  pinMode(BEAM_PIN, INPUT_PULLUP);
  if (USE_METAL) attachInterrupt(digitalPinToInterrupt(BEAM_PIN), beamIsr, CHANGE);
  analogSetPinAttenuation(MOISTURE_PIN, ADC_11db);

  Wire.begin();
  lcd.init(); lcd.backlight();
  lcdShow("Smart Eco", "Station booting");

  // Park every servo once, one at a time, then switch them off
  servoStart(flap, SERVO_PIN, SERVO_CENTER); delay(500); servoStop(flap, SERVO_PIN);
  parkCompactors();

  SPI.begin();
  rfid.PCD_Init();

  lcdShow("Keep flap empty", "Calibrating...");
  delay(1000);
  bool flapOk = calibrateFlap();
  moistureDry = readMoisture();
  Serial.printf("[Flap] empty=%.1f cm  moisture dry=%d\n", flapEmptyCm, moistureDry);
  if (!flapOk) {
    lcdShow("Item sensor?", "Retrying...");
    Serial.println("[Flap] ultrasonic #3 gave no reading - will keep retrying every 5 s");
    beep(3, 300);
    delay(2000);
  }

  lcdShow("Connecting WiFi", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  WiFi.setTxPower(WIFI_POWER_11dBm);   // smaller current spikes on USB power
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(500);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("WiFi OK: " + WiFi.localIP().toString());
    configTime(19800, 0, "pool.ntp.org");            // IST (UTC+5:30)
    MDNS.begin("ecostation");                        // needed to find "ecocam"
    lcdShow("WiFi connected", WiFi.localIP().toString());
  } else {
    lcdShow("WiFi FAILED", "Offline mode");
  }
  delay(1500);

  // Camera: learn the empty flap (flap is empty right now)
  if (USE_CAMERA) {
    lcdShow("Camera...", "");
    bool camOk = camLearnEmpty();
    Serial.println(camOk ? "[Cam] OK, empty flap learned" : "[Cam] not answering - ultrasonic only for now");
    lcdShow(camOk ? "Camera OK" : "Camera offline", camOk ? camAddr : "Eyes only");
    delay(1500);
  }

  // Boot check: prove the database link works before users arrive
  updateBinLevels();
  String ok = "";
  if (WiFi.status() == WL_CONNECTED) {
    uploadBinLevels();
    ok = firebase("GET", "bins/" + String(STATION_ID) + "/zone");
  }
  Serial.println(ok.length() ? "[Firebase] link OK" : "[Firebase] link FAILED - check URL / rules / FIREBASE_AUTH");
  lcdShow(ok.length() ? "Firebase OK" : "Firebase FAILED", ok.length() ? STATION_ID : "Check rules/auth");
  if (!ok.length()) beep(3, 300);
  delay(1500);
  lastBinUpload = millis();
  lcdIdle();
}

// ================================================================== LOOP ==
void loop() {
  if (WiFi.status() != WL_CONNECTED && millis() - lastWifiRetry > WIFI_RETRY_EVERY) {
    WiFi.reconnect();
    lastWifiRetry = millis();
  }

  // "Eyes" missed the boot calibration? Keep trying until it works.
  static unsigned long lastCalTry = 0;
  if (flapEmptyCm < 3 && millis() - lastCalTry > 5000) {
    lastCalTry = millis();
    float cm = readDistanceCm(ITEM_TRIG_PIN, ITEM_ECHO_PIN, 0);
    if (cm >= 3) {
      flapEmptyCm = cm;
      Serial.printf("[Flap] calibrated late: empty=%.1f cm\n", flapEmptyCm);
      lcdIdle();
    }
  }

  // Fill levels (LCD + website + LEDs), then compactors - only when idle
  if (millis() - lastBinUpload > BIN_UPLOAD_EVERY) {
    updateBinLevels();
    uploadBinLevels();
    lastBinUpload = millis();
    lcdIdle();
    runCompactors();
  }

  // Camera: keep its "empty flap" picture fresh as the room light changes
  static unsigned long lastCamRefresh = 0;
  if (USE_CAMERA && millis() - lastCamRefresh > CAM_REFRESH_EVERY) {
    lastCamRefresh = millis();
    if (!ultrasonicSeesItem() && camSeesItem() == 0) camLearnEmpty();
  }

  if (MOISTURE_DEBUG && millis() - lastMoisturePrint > 2000) {
    Serial.printf("[Moisture] now=%d dry-flap=%d (WET below %d)  flap=%.1f cm  metal=%d beam=%d\n",
                  readMoisture(), moistureDry, moistureDry - MOISTURE_DROP, flapDistanceCm(),
                  USE_METAL ? (digitalRead(METAL_PIN) == METAL_LEVEL) : -1,
                  USE_METAL ? digitalRead(BEAM_PIN) : -1);
    lastMoisturePrint = millis();
  }

  // ---- 1. Wait for a card
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  String uid = readUid();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  Serial.println("[RFID] " + uid);

  lcdShow("Card detected", "Checking...");
  String name = getUserName(uid);

  if (name == "" && !firebaseOk) {
    lcdShow("No connection", "Try again");
    Serial.println("[Firebase] lookup failed - check WiFi / rules");
    beep(2, 300);
    delay(2500);
    lcdIdle();
    return;
  }
  if (name == "") {
    lcdShow("Not registered", lcdUid(uid));
    Serial.println("[RFID] Not registered: " + uid + "  -> register it on the Authority Portal");
    beep(3, 150);
    pushLog("scan", "Unknown card " + uid + " denied at " + STATION_ID);
    delay(4000);
    lcdIdle();
    return;
  }

  lcdShow("Hi " + name, "Put waste in");
  beep(1);
  pushLog("scan", name + " (" + uid + ") scanned at " + STATION_ID);
  delay(1200);

  // ---- 2. Session: up to MAX_ITEMS items, one at a time
  int items = 0, wetN = 0, dryN = 0, metalN = 0, points = 0;
  while (items < MAX_ITEMS) {
    if (!waitForItem(items == 0 ? DEPOSIT_TIME : NEXT_ITEM_TIME, items + 1)) break;

    // Groq AI first: counts and sorts everything on the flap at once
    AiResult ai;
    if (USE_CAMERA && USE_GROQ) lcdShow("Asking AI...", "please wait");
    if (USE_CAMERA && aiCount(ai) && ai.n > 0) {
      if (!aiBatch(ai, MAX_ITEMS - items, items, points, wetN, dryN, metalN)) break;
      continue;
    }

    // No AI answer: one item at a time with the sensors
    String type = classifySingle();
    if (type == "NONE") break;

    if (type == "METAL") {
      if (metalToTray()) {
        metalN++; items++; points += POINTS_PER_METAL;
        lcdShow("Metal OK!", "+" + String(POINTS_PER_METAL) + " pts");
        beep(2);
      } else {
        lcdShow("No metal drop", "No points");
        beep(2, 200);
      }
      delay(1500);
      continue;
    }

    bool wet = (type == "WET");
    updateBinLevels();
    if ((wet ? wetLevel : dryLevel) >= 100) {
      lcdShow(wet ? "WET bin FULL" : "DRY bin FULL", "Item not sorted");
      beep(3, 200);
      pushLog("alert", String(STATION_ID) + " - " + type + " bin full, item rejected");
      delay(3000);
      break;
    }

    lcdShow("Detected: " + type, wet ? "-> Wet bin" : "-> Dry bin");
    tipFlap(wet);
    checkFlapEmpty(wet);
    items++; points += POINTS_PER_ITEM;
    if (wet) wetN++; else dryN++;
    lcdShow("+" + String(POINTS_PER_ITEM) + " pts  (" + String(items) + "/" + String(MAX_ITEMS) + ")",
            "Session: " + String(points));
    beep(1);
    delay(1200);
  }

  // ---- 3. Save points ONCE for the whole session
  if (points == 0) {
    lcdShow("No waste seen", "No points given");
    beep(2, 200);
    pushLog("scan", name + " (" + uid + ") - no item detected, no points");
  } else {
    long total = addPoints(uid, points);
    String what = String(wetN) + " wet, " + String(dryN) + " dry, " + String(metalN) + " metal";
    if (total >= 0) {
      lcdShow("+" + String(points) + " points!", "Total: " + String(total));
      pushLog("reward", name + " earned +" + String(points) + " pts (" + what + ")");
    } else {
      lcdShow("Sorted " + String(items) + " items", "Points sync fail");
      pushLog("alert", String(STATION_ID) + " - points NOT saved for " + name + " (+" + String(points) + ")");
    }
    beep(2);
  }

  // ---- 4. Report new fill levels immediately
  updateBinLevels();
  uploadBinLevels();
  lastBinUpload = millis();
  delay(2500);
  lcdIdle();
}
