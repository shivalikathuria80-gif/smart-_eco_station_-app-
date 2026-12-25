/*
 * ============================================================================
 *  SMART ECO STATION  -  CAMERA (AI-Thinker ESP32-CAM, GC2145 sensor)
 * ============================================================================
 *  Two jobs:
 *    1. LIVE MONITORING: streams the flap on the local Wi-Fi, so a laptop or
 *       phone can show it to the judges.     http://<cam-address>
 *    2. SEES WASTE ON THE FLAP: it remembers a picture of the EMPTY flap and
 *       compares every new picture with it. Anything that changes enough of
 *       the picture counts as an item. This mainly catches DRY waste that the
 *       "eyes" ultrasonic misses (flat paper, wrappers, tissue). The main
 *       ESP32 still uses the moisture sensor to decide WET or DRY.
 *
 *  The main ESP32 talks to this board over Wi-Fi (no extra wires):
 *    http://<cam>/scan    -> "ITEM=1,CHANGE=37"   (1 = something on the flap)
 *    http://<cam>/empty   -> "OK"   learn the empty flap again (flap must be empty)
 *    http://<cam>/snap    -> one JPEG photo
 *    http://<cam>:81/stream -> live video (the page at http://<cam> shows it)
 *
 *  The main ESP32 finds this board by its name "ecocam" (mDNS), so you don't
 *  need to copy its IP address. If that ever fails, copy the IP that Serial
 *  Monitor prints into CAM_IP in EcoStation_Main.
 *
 *  KEEP THE FLAP EMPTY WHEN THIS BOARD STARTS: it learns the empty flap at boot.
 *
 *  Board: "AI Thinker ESP32-CAM", esp32 board package 3.x. No extra libraries.
 *  Power: 5 V from the 5 V 5 A adapter (5V + GND pins), GND shared with the ESP32.
 *  Camera clock is 10 MHz (20 MHz gave error 0x106 on this GC2145 board).
 * ============================================================================
 */

#include "esp_camera.h"
#include "esp_http_server.h"
#include "img_converters.h"
#include <WiFi.h>
#include <ESPmDNS.h>

// ---------------------------------------------------------------- SETTINGS --
const char* WIFI_SSID     = "YOUR_WIFI_NAME";       // same Wi-Fi as the main ESP32
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* CAM_NAME      = "ecocam";               // main ESP32 looks for "ecocam"

// Item detection. The picture is split into a 32 x 24 grid of small squares.
// A square "changed" if its brightness differs from the empty flap by more
// than CELL_THRESHOLD. An item is there if at least MIN_CHANGED squares changed.
//  - Empty flap says ITEM=1?   raise MIN_CHANGED (try 15) or CELL_THRESHOLD (try 30)
//  - Small items are missed?   lower MIN_CHANGED (try 5)
const int CELL_THRESHOLD = 22;     // 0..255 brightness steps
const int MIN_CHANGED    = 8;      // squares out of 768

// Only look at this part of the grid (to ignore the bin walls at the edges).
// Whole picture = 0, 31, 0, 23.
const int ROI_X0 = 2, ROI_X1 = 29;
const int ROI_Y0 = 2, ROI_Y1 = 21;

// The on-board white flash LED (GPIO 4) is very bright and gets hot.
// Leave false unless the station is too dark for the camera.
const bool FLASH_FOR_SCAN = false;

// ---------------- AI-Thinker pin map (do not change)
#define PWDN_GPIO_NUM   32
#define RESET_GPIO_NUM  -1
#define XCLK_GPIO_NUM    0
#define SIOD_GPIO_NUM   26
#define SIOC_GPIO_NUM   27
#define Y9_GPIO_NUM     35
#define Y8_GPIO_NUM     34
#define Y7_GPIO_NUM     39
#define Y6_GPIO_NUM     36
#define Y5_GPIO_NUM     21
#define Y4_GPIO_NUM     19
#define Y3_GPIO_NUM     18
#define Y2_GPIO_NUM      5
#define VSYNC_GPIO_NUM  25
#define HREF_GPIO_NUM   23
#define PCLK_GPIO_NUM   22
#define FLASH_LED_PIN    4

// ------------------------------------------------------------------ STATE --
#define GRID_W 32
#define GRID_H 24
uint8_t emptyGrid[GRID_W * GRID_H];     // brightness of the empty flap
bool    haveEmpty = false;
int     lastChange = 0;
int     lastItem = 0;
SemaphoreHandle_t camLock;              // one picture at a time for scan/snap

httpd_handle_t pageServer   = NULL;     // port 80: page, /scan, /empty, /snap
httpd_handle_t streamServer = NULL;     // port 81: live video

// ========================================================== CAMERA SETUP ==
bool initCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0;  c.ledc_timer = LEDC_TIMER_0;
  c.pin_d0 = Y2_GPIO_NUM; c.pin_d1 = Y3_GPIO_NUM; c.pin_d2 = Y4_GPIO_NUM;
  c.pin_d3 = Y5_GPIO_NUM; c.pin_d4 = Y6_GPIO_NUM; c.pin_d5 = Y7_GPIO_NUM;
  c.pin_d6 = Y8_GPIO_NUM; c.pin_d7 = Y9_GPIO_NUM;
  c.pin_xclk = XCLK_GPIO_NUM; c.pin_pclk = PCLK_GPIO_NUM;
  c.pin_vsync = VSYNC_GPIO_NUM; c.pin_href = HREF_GPIO_NUM;
  c.pin_sccb_sda = SIOD_GPIO_NUM; c.pin_sccb_scl = SIOC_GPIO_NUM;
  c.pin_pwdn = PWDN_GPIO_NUM; c.pin_reset = RESET_GPIO_NUM;
  c.xclk_freq_hz = 10000000;            // 10 MHz, NOT 20 MHz (0x106 error)
  c.pixel_format = PIXFORMAT_RGB565;    // GC2145 has no JPEG mode
  c.frame_size = FRAMESIZE_QVGA;        // 320 x 240
  c.jpeg_quality = 12;
  c.fb_count = 2;
  c.fb_location = CAMERA_FB_IN_PSRAM;
  c.grab_mode = CAMERA_GRAB_LATEST;

  if (!psramFound()) {
    Serial.println("  FAIL: no PSRAM. Board must be 'AI Thinker ESP32-CAM'.");
    return false;
  }
  esp_err_t err = esp_camera_init(&c);
  if (err != ESP_OK) {
    Serial.printf("  Camera error code: 0x%x\n", err);
    return false;
  }
  sensor_t* s = esp_camera_sensor_get();
  Serial.printf("  Sensor ID: 0x%x (%s)\n", s->id.PID,
                s->id.PID == 0x2145 ? "GC2145" : s->id.PID == 0x26 ? "OV2640" : "other");
  return true;
}

// ======================================================= ITEM DETECTION ==
// RGB565 frame -> 32 x 24 grid of average brightness (0..255)
void frameToGrid(camera_fb_t* fb, uint8_t* grid) {
  const int cw = fb->width / GRID_W, ch = fb->height / GRID_H;
  for (int gy = 0; gy < GRID_H; gy++) {
    for (int gx = 0; gx < GRID_W; gx++) {
      uint32_t sum = 0, n = 0;
      for (int y = gy * ch; y < (gy + 1) * ch; y += 2) {
        for (int x = gx * cw; x < (gx + 1) * cw; x += 2) {
          const uint8_t* p = fb->buf + 2 * (y * fb->width + x);
          uint16_t v = (p[0] << 8) | p[1];           // RGB565, high byte first
          uint8_t r = (v >> 11) << 3, g = ((v >> 5) & 0x3F) << 2, b = (v & 0x1F) << 3;
          sum += (r * 77 + g * 150 + b * 29) >> 8;    // brightness
          n++;
        }
      }
      grid[gy * GRID_W + gx] = n ? sum / n : 0;
    }
  }
}

// Takes a fresh picture and turns it into a grid. false = camera failed.
bool grabGrid(uint8_t* grid) {
  camera_fb_t* fb = esp_camera_fb_get();        // drop one old frame...
  if (fb) esp_camera_fb_return(fb);
  fb = esp_camera_fb_get();                     // ...use a fresh one
  if (!fb) return false;
  if (fb->format != PIXFORMAT_RGB565) { esp_camera_fb_return(fb); return false; }
  frameToGrid(fb, grid);
  esp_camera_fb_return(fb);
  return true;
}

void flash(bool on) {
  if (FLASH_FOR_SCAN) { digitalWrite(FLASH_LED_PIN, on ? HIGH : LOW); if (on) delay(150); }
}

// Learns the empty flap: average of 3 pictures
uint8_t  workGrid[GRID_W * GRID_H];             // kept global: web tasks have small stacks
uint16_t accGrid[GRID_W * GRID_H];

bool learnEmpty() {
  uint8_t* g = workGrid;
  uint16_t* acc = accGrid;
  memset(acc, 0, sizeof(accGrid));
  flash(true);
  for (int k = 0; k < 3; k++) {
    if (!grabGrid(g)) { flash(false); return false; }
    for (int i = 0; i < GRID_W * GRID_H; i++) acc[i] += g[i];
    delay(100);
  }
  flash(false);
  for (int i = 0; i < GRID_W * GRID_H; i++) emptyGrid[i] = acc[i] / 3;
  haveEmpty = true;
  Serial.println("[Cam] empty flap learned");
  return true;
}

// Compares a new picture with the empty flap. Returns changed squares, -1 on error.
// The average difference is taken off first, so the room getting a bit
// brighter or darker everywhere doesn't count as an item.
int scanChanged() {
  if (!haveEmpty) return -1;
  uint8_t* g = workGrid;
  flash(true);
  bool ok = grabGrid(g);
  flash(false);
  if (!ok) return -1;

  long sum = 0; int n = 0;
  for (int y = ROI_Y0; y <= ROI_Y1; y++)
    for (int x = ROI_X0; x <= ROI_X1; x++) { sum += g[y * GRID_W + x] - emptyGrid[y * GRID_W + x]; n++; }
  int shift = n ? sum / n : 0;

  int changed = 0;
  for (int y = ROI_Y0; y <= ROI_Y1; y++)
    for (int x = ROI_X0; x <= ROI_X1; x++) {
      int d = g[y * GRID_W + x] - emptyGrid[y * GRID_W + x] - shift;
      if (abs(d) > CELL_THRESHOLD) changed++;
    }
  return changed;
}

// ============================================================ WEB SERVER ==
static const char PAGE[] =
  "<!doctype html><html><head><meta name=viewport content='width=device-width'>"
  "<title>Eco Station Camera</title></head>"
  "<body style='margin:0;background:#0f1a14;color:#e8f5e9;font-family:sans-serif;text-align:center'>"
  "<h3>Smart Eco Station - Live Flap Camera</h3>"
  "<img id=v style='width:100%;max-width:640px;border-radius:8px'>"
  "<p id=s style='font-size:20px'>...</p>"
  "<button onclick=\"fetch('/empty').then(()=>t())\">Flap is empty: learn it</button>"
  "<script>"
  "document.getElementById('v').src='http://'+location.hostname+':81/stream';"
  "function t(){fetch('/scan').then(r=>r.text()).then(x=>{"
  "document.getElementById('s').textContent=x.indexOf('ITEM=1')>=0?'Item on the flap ('+x+')':'Flap empty ('+x+')'})}"
  "setInterval(t,2000);t();"
  "</script></body></html>";

static esp_err_t sendText(httpd_req_t* req, const char* txt) {
  httpd_resp_set_type(req, "text/plain");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  return httpd_resp_send(req, txt, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t pageHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_send(req, PAGE, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t scanHandler(httpd_req_t* req) {
  xSemaphoreTake(camLock, portMAX_DELAY);
  int changed = scanChanged();
  xSemaphoreGive(camLock);
  char out[40];
  if (changed < 0) {
    snprintf(out, sizeof(out), "ERROR");
  } else {
    lastChange = changed;
    lastItem = (changed >= MIN_CHANGED) ? 1 : 0;
    snprintf(out, sizeof(out), "ITEM=%d,CHANGE=%d", lastItem, changed);
  }
  Serial.printf("[Cam] /scan -> %s\n", out);
  return sendText(req, out);
}

static esp_err_t emptyHandler(httpd_req_t* req) {
  xSemaphoreTake(camLock, portMAX_DELAY);
  bool ok = learnEmpty();
  xSemaphoreGive(camLock);
  return sendText(req, ok ? "OK" : "ERROR");
}

static esp_err_t snapHandler(httpd_req_t* req) {
  xSemaphoreTake(camLock, portMAX_DELAY);
  camera_fb_t* fb = esp_camera_fb_get();
  if (!fb) { xSemaphoreGive(camLock); httpd_resp_send_500(req); return ESP_FAIL; }
  uint8_t* jpg = NULL; size_t len = 0;
  bool ok = frame2jpg(fb, 85, &jpg, &len);
  esp_camera_fb_return(fb);
  xSemaphoreGive(camLock);
  if (!ok) { httpd_resp_send_500(req); return ESP_FAIL; }
  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  esp_err_t res = httpd_resp_send(req, (const char*)jpg, len);
  free(jpg);
  return res;
}

// Live video (MJPEG). GC2145 gives raw pixels, so each frame becomes a JPEG here.
#define BOUNDARY "frame"
static const char* STREAM_TYPE = "multipart/x-mixed-replace;boundary=" BOUNDARY;
static const char* STREAM_SEP  = "\r\n--" BOUNDARY "\r\n";
static const char* STREAM_HEAD = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

static esp_err_t streamHandler(httpd_req_t* req) {
  char head[64];
  esp_err_t res = httpd_resp_set_type(req, STREAM_TYPE);
  if (res != ESP_OK) return res;
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  Serial.println("[Cam] viewer connected");
  while (true) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) { res = ESP_FAIL; break; }
    uint8_t* jpg = fb->buf; size_t len = fb->len; bool conv = false;
    if (fb->format != PIXFORMAT_JPEG) {
      conv = frame2jpg(fb, 70, &jpg, &len);
      if (!conv) { esp_camera_fb_return(fb); res = ESP_FAIL; break; }
    }
    size_t hlen = snprintf(head, sizeof(head), STREAM_HEAD, len);
    res = httpd_resp_send_chunk(req, STREAM_SEP, strlen(STREAM_SEP));
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, head, hlen);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char*)jpg, len);
    if (conv) free(jpg);
    esp_camera_fb_return(fb);
    if (res != ESP_OK) break;                    // viewer closed the page
    delay(30);                                   // leave time for /scan requests
  }
  Serial.println("[Cam] viewer left");
  return res;
}

void startServers() {
  httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
  cfg.stack_size = 8192;
  cfg.server_port = 80;
  httpd_uri_t u1 = { "/",      HTTP_GET, pageHandler,  NULL };
  httpd_uri_t u2 = { "/scan",  HTTP_GET, scanHandler,  NULL };
  httpd_uri_t u3 = { "/empty", HTTP_GET, emptyHandler, NULL };
  httpd_uri_t u4 = { "/snap",  HTTP_GET, snapHandler,  NULL };
  if (httpd_start(&pageServer, &cfg) == ESP_OK) {
    httpd_register_uri_handler(pageServer, &u1);
    httpd_register_uri_handler(pageServer, &u2);
    httpd_register_uri_handler(pageServer, &u3);
    httpd_register_uri_handler(pageServer, &u4);
  }
  cfg.server_port = 81;
  cfg.ctrl_port += 1;                            // second server needs its own control port
  httpd_uri_t us = { "/stream", HTTP_GET, streamHandler, NULL };
  if (httpd_start(&streamServer, &cfg) == ESP_OK) httpd_register_uri_handler(streamServer, &us);
}

// ================================================================= SETUP ==
void connectWifi() {
  Serial.printf("[Cam] Wi-Fi \"%s\"", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.setHostname(CAM_NAME);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) { delay(500); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " OK" : " FAILED (will keep retrying)");
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, LOW);
  camLock = xSemaphoreCreateMutex();
  Serial.println("\n===== SMART ECO STATION - CAMERA =====");

  if (!initCamera()) {
    Serial.println("  Camera did not start. Reseat the ribbon (clip open, ribbon in fully,");
    Serial.println("  clip closed), check XCLK is 10 MHz, then press RST.");
    while (true) delay(1000);
  }

  delay(1500);                                   // auto-exposure settles
  for (int i = 0; i < 5; i++) { camera_fb_t* fb = esp_camera_fb_get(); if (fb) esp_camera_fb_return(fb); }
  learnEmpty();

  connectWifi();
  if (MDNS.begin(CAM_NAME)) MDNS.addService("http", "tcp", 80);
  startServers();

  Serial.println("[Cam] READY");
  Serial.print("  Live view:  http://"); Serial.println(WiFi.localIP());
  Serial.printf("  or          http://%s.local  (laptops/phones that support it)\n", CAM_NAME);
}

void loop() {
  static unsigned long lastPrint = 0, lastRetry = 0;
  if (WiFi.status() != WL_CONNECTED && millis() - lastRetry > 10000) {
    WiFi.reconnect();
    lastRetry = millis();
  }
  if (millis() - lastPrint > 15000) {
    Serial.printf("[Cam] running  http://%s  last scan: ITEM=%d CHANGE=%d\n",
                  WiFi.localIP().toString().c_str(), lastItem, lastChange);
    lastPrint = millis();
  }
  delay(100);
}
