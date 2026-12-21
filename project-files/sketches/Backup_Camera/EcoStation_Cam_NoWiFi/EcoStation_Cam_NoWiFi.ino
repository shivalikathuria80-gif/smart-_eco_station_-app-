/*
 *  SMART ECO STATION - ESP32-CAM CAMERA TEST (NO WI-FI)
 *  Only checks that the camera works. Results go to the Serial Monitor.
 *  Board: "AI Thinker ESP32-CAM"  |  ESP32 board package 3.x
 *  Serial Monitor: 115200 baud, then press RST on the board.
 *  Works with GC2145 (ribbon "RHYX M21-45") and OV2640.
 */

#include "esp_camera.h"

// AI-Thinker pin map (do not change)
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

void fail(const char* why) {
  Serial.println();
  Serial.print("RESULT: FAIL - ");
  Serial.println(why);
  while (true) delay(1000);
}

void setup() {
  Serial.begin(115200);
  delay(500);
  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, LOW);
  Serial.println("\n===== ESP32-CAM TEST (no Wi-Fi) =====");

  if (!psramFound()) fail("no PSRAM. Pick board 'AI Thinker ESP32-CAM' and upload again.");
  Serial.println("PSRAM ........ OK");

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
  c.pixel_format = PIXFORMAT_RGB565;   // GC2145 has no JPEG; RGB565 works on both
  c.frame_size = FRAMESIZE_QVGA;       // 320 x 240
  c.fb_count = 1;
  c.fb_location = CAMERA_FB_IN_PSRAM;
  c.grab_mode = CAMERA_GRAB_LATEST;

  esp_err_t err = esp_camera_init(&c);
  if (err != ESP_OK) {
    Serial.printf("Camera start .. error 0x%x\n", err);
    if (err == 0x105 || err == 0x106)
      fail("camera not answering. Open the black clip, push the ribbon in fully, close the clip, press RST.");
    fail("camera did not start. Reseat the ribbon and press RST.");
  }
  Serial.println("Camera start .. OK");

  sensor_t* s = esp_camera_sensor_get();
  uint16_t pid = s->id.PID;
  Serial.printf("Sensor ID ..... 0x%x (%s)\n", pid,
                pid == 0x2145 ? "GC2145" : pid == 0x26 ? "OV2640" : "other");

  // Throw away the first frames while the sensor settles
  for (int i = 0; i < 3; i++) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (fb) esp_camera_fb_return(fb);
  }

  int good = 0;
  for (int i = 1; i <= 5; i++) {
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) { Serial.printf("Frame %d ....... FAIL (no frame)\n", i); continue; }

    // Average brightness 0-255 (RGB565, high byte first)
    uint32_t sum = 0, n = 0;
    for (size_t p = 0; p + 1 < fb->len; p += 2 * 16) {   // every 16th pixel
      uint16_t px = (fb->buf[p] << 8) | fb->buf[p + 1];
      uint8_t r = (px >> 11) << 3, g = ((px >> 5) & 0x3F) << 2, b = (px & 0x1F) << 3;
      sum += (r * 3 + g * 6 + b) / 10;
      n++;
    }
    uint32_t bright = n ? sum / n : 0;
    Serial.printf("Frame %d ....... %ux%u, %u bytes, format %s, brightness %u\n",
                  i, fb->width, fb->height, fb->len,
                  fb->format == PIXFORMAT_RGB565 ? "RGB565" : "other", bright);
    if (fb->len > 0) good++;
    esp_camera_fb_return(fb);
    delay(200);
  }

  if (good < 5) fail("camera started but frames are missing. Reseat the ribbon and press RST.");

  Serial.println();
  Serial.println("RESULT: PASS - camera works.");
  Serial.println("(Cover the lens and press RST: brightness should drop near 0.)");

  digitalWrite(FLASH_LED_PIN, HIGH);   // one flash = pass
  delay(200);
  digitalWrite(FLASH_LED_PIN, LOW);
}

void loop() {
  delay(1000);
}
