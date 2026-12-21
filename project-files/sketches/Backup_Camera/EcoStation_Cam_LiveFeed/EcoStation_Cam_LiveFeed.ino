/*
 * ============================================================================
 *  SMART ECO STATION  -  ESP32-CAM LIVE FEED TEST (AI-Thinker board)
 * ============================================================================
 *  Only job: show the camera's live video in a web browser.
 *  No Firebase, no Groq, no Edge Impulse. No extra libraries needed.
 *  Works with the GC2145 camera (ribbon "RHYX M21-45") and the OV2640.
 *  Needs ESP32 board package 3.x (Tools > Board > Boards Manager > esp32).
 *
 *  1. Put your Wi-Fi name and password in the two lines below.
 *  2. Board: "AI Thinker ESP32-CAM". Upload.
 *  3. Serial Monitor at 115200 baud, press RST on the board.
 *  4. It prints:  OPEN THIS IN YOUR BROWSER:  http://192.168.x.x
 *     Open that address on a laptop/phone on the SAME Wi-Fi.
 * ============================================================================
 */

#include "esp_camera.h"
#include "esp_http_server.h"
#include "img_converters.h"
#include <WiFi.h>

const char* WIFI_SSID     = "YOUR_WIFI_NAME";       // <-- change
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";   // <-- change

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

httpd_handle_t pageServer   = NULL;   // port 80: the web page
httpd_handle_t streamServer = NULL;   // port 81: the video

// ---------------- Web page (port 80)
static const char PAGE[] =
  "<!doctype html><html><head><meta name=viewport content='width=device-width'>"
  "<title>Eco Station Camera</title></head>"
  "<body style='margin:0;background:#111;color:#eee;font-family:sans-serif;text-align:center'>"
  "<h3>Eco Station - Live Camera</h3>"
  "<img id=v style='width:100%;max-width:640px'>"
  "<script>document.getElementById('v').src='http://'+location.hostname+':81/stream';</script>"
  "</body></html>";

static esp_err_t pageHandler(httpd_req_t* req) {
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_send(req, PAGE, HTTPD_RESP_USE_STRLEN);
}

// ---------------- Video stream (port 81), MJPEG
#define BOUNDARY "frame"
static const char* STREAM_TYPE = "multipart/x-mixed-replace;boundary=" BOUNDARY;
static const char* STREAM_SEP  = "\r\n--" BOUNDARY "\r\n";
static const char* STREAM_HEAD = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

static esp_err_t streamHandler(httpd_req_t* req) {
  char head[64];
  esp_err_t res = httpd_resp_set_type(req, STREAM_TYPE);
  if (res != ESP_OK) return res;
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  Serial.println("Browser connected, streaming...");

  while (true) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) { Serial.println("FAIL: no frame from camera"); res = ESP_FAIL; break; }

    // GC2145 gives raw pixels, not JPEG: convert each frame to JPEG here
    uint8_t* jpg = fb->buf;
    size_t jpgLen = fb->len;
    bool converted = false;
    if (fb->format != PIXFORMAT_JPEG) {
      converted = frame2jpg(fb, 80, &jpg, &jpgLen);
      if (!converted) { esp_camera_fb_return(fb); Serial.println("FAIL: JPEG convert"); res = ESP_FAIL; break; }
    }

    size_t hlen = snprintf(head, sizeof(head), STREAM_HEAD, jpgLen);
    res = httpd_resp_send_chunk(req, STREAM_SEP, strlen(STREAM_SEP));
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, head, hlen);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char*)jpg, jpgLen);
    if (converted) free(jpg);
    esp_camera_fb_return(fb);
    if (res != ESP_OK) break;   // browser closed the page
  }
  Serial.println("Browser disconnected.");
  return res;
}

void startServers() {
  httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();

  cfg.server_port = 80;
  httpd_uri_t pageUri = { "/", HTTP_GET, pageHandler, NULL };
  if (httpd_start(&pageServer, &cfg) == ESP_OK) httpd_register_uri_handler(pageServer, &pageUri);

  cfg.server_port = 81;
  cfg.ctrl_port += 1;          // second server needs its own control port
  httpd_uri_t streamUri = { "/stream", HTTP_GET, streamHandler, NULL };
  if (httpd_start(&streamServer, &cfg) == ESP_OK) httpd_register_uri_handler(streamServer, &streamUri);
}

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
  c.xclk_freq_hz = 10000000;   // 10 MHz: 20 MHz gave error 0x106 on this board
  c.pixel_format = PIXFORMAT_RGB565;   // GC2145 has no JPEG mode; RGB565 works on every sensor
  c.frame_size = FRAMESIZE_QVGA;       // 320x240 (keeps the video smooth)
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
    if (err == 0x106) Serial.println("  0x106 = a chip answered but it is not a known camera. Run EcoStation_Cam_ID.");
    return false;
  }
  sensor_t* s = esp_camera_sensor_get();
  Serial.printf("  Sensor ID: 0x%x (%s)\n", s->id.PID,
                s->id.PID == 0x2145 ? "GC2145" : s->id.PID == 0x26 ? "OV2640" : "other");
  return true;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, LOW);
  Serial.println("\n===== ESP32-CAM LIVE FEED TEST =====");

  Serial.println("[1] Starting camera...");
  if (!initCamera()) {
    Serial.println("  FAIL: camera did not start. Reseat the camera ribbon (black clip");
    Serial.println("        open, ribbon in fully, clip closed), then press RST.");
    while (true) delay(1000);
  }
  Serial.println("  Camera OK");

  Serial.printf("[2] Connecting to Wi-Fi \"%s\"", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                // smoother video
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED) {
    delay(500); Serial.print(".");
    if (millis() - t0 > 20000) {
      Serial.println("\n  FAIL: no Wi-Fi after 20 s. Check name/password (2.4 GHz only), then press RST.");
      while (true) delay(1000);
    }
  }
  Serial.println("\n  Wi-Fi OK");

  startServers();
  Serial.println("\n[3] READY");
  Serial.print("  OPEN THIS IN YOUR BROWSER:  http://");
  Serial.println(WiFi.localIP());
  Serial.print("  (video only:  http://");
  Serial.print(WiFi.localIP());
  Serial.println(":81/stream )");
}

void loop() {
  delay(10000);
  Serial.print("Still running. Address: http://");
  Serial.println(WiFi.localIP());
}
