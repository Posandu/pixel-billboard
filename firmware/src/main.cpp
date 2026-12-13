// Shows whatever the PixelBillboard contract says is on screen, but only after checking the Walrus blob
// hashes to the sha256 the bidder paid for.
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Arduino.h>
#include <ESP8266HTTPClient.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
#include <Wire.h>
#include <bearssl/bearssl_hash.h>

#include "config.h"
#include "secrets.h"

constexpr int W = 128, H = 64, FRAME_BYTES = W * H / 8;

Adafruit_SSD1306 oled(W, H, &Wire, -1);
BearSSL::WiFiClientSecure tls;
uint8_t frame[FRAME_BYTES];

struct Screen {
  uint32_t bidId = UINT32_MAX;  // nothing drawn yet (0 means the contract has no bids)
  uint8_t sha[32] = {};
  String blobId;
};
Screen shown;  // what's on the display now

// Only columns 0..OLED_COLS-1 of the panel light up. The screen shows just the latest drawing, or a symbol for
// the states before it; the details go to the serial log.
constexpr int CX = OLED_COLS / 2, CY = H / 2;
enum class Icon { Wifi, WifiFailed, Connected, Empty, Storing, Tampered };

void drawCross(int x, int y, int r) {
  for (int t = -1; t <= 1; t++) {
    oled.drawLine(x - r + t, y - r, x + r + t, y + r, SSD1306_WHITE);
    oled.drawLine(x - r + t, y + r, x + r + t, y - r, SSD1306_WHITE);
  }
}

void show(Icon icon, const String& log) {
  oled.clearDisplay();
  constexpr uint16_t C = SSD1306_WHITE;
  switch (icon) {
    case Icon::Wifi:
    case Icon::WifiFailed:
      for (int r = 8; r <= 24; r += 8) {
        oled.drawCircleHelper(CX, CY + 12, r, 1 | 2, C);  // upper-left and upper-right quarter arcs
        oled.drawCircleHelper(CX, CY + 12, r - 1, 1 | 2, C);
      }
      oled.fillCircle(CX, CY + 12, 2, C);
      if (icon == Icon::WifiFailed) drawCross(CX + 20, CY + 12, 6);
      break;
    case Icon::Connected:
      for (int t = 0; t < 3; t++) {
        oled.drawLine(CX - 14, CY + t, CX - 4, CY + 10 + t, C);
        oled.drawLine(CX - 4, CY + 10 + t, CX + 16, CY - 12 + t, C);
      }
      break;
    case Icon::Empty:  // a blank canvas waiting for a bid
      oled.drawRect(CX - 26, CY - 14, 52, 28, C);
      oled.fillRect(CX - 1, CY - 7, 3, 15, C);
      oled.fillRect(CX - 7, CY - 1, 15, 3, C);
      break;
    case Icon::Storing:  // hourglass
      oled.drawFastHLine(CX - 11, CY - 16, 23, C);
      oled.drawFastHLine(CX - 11, CY + 16, 23, C);
      oled.drawTriangle(CX - 9, CY - 14, CX + 9, CY - 14, CX, CY, C);
      oled.fillTriangle(CX - 9, CY + 14, CX + 9, CY + 14, CX, CY, C);
      break;
    case Icon::Tampered:  // warning triangle with "!"
      oled.drawTriangle(CX, CY - 20, CX - 22, CY + 18, CX + 22, CY + 18, C);
      oled.drawTriangle(CX, CY - 18, CX - 20, CY + 17, CX + 20, CY + 17, C);
      oled.fillRect(CX - 1, CY - 8, 3, 14, C);
      oled.fillRect(CX - 1, CY + 10, 3, 3, C);
      break;
  }
  oled.display();
  Serial.println(log);
}

// Draws the verified 128x64 frame shrunk to the working columns, keeping its shape and centred. A shrunk pixel
// is lit if any pixel it covers is lit, so 1-pixel lines survive.
void drawFrame() {
  oled.clearDisplay();
  constexpr int SW = OLED_COLS, SH = OLED_COLS == W ? H : (H * OLED_COLS + W - 1) / W, TOP = (H - SH) / 2;
  auto lit = [](int x, int y) { return frame[(y * W + x) >> 3] & (0x80 >> ((y * W + x) & 7)); };
  for (int ty = 0; ty < SH; ty++)
    for (int tx = 0; tx < SW; tx++) {
      bool on = false;
      for (int y = ty * H / SH; !on && y < (ty + 1) * H / SH; y++)
        for (int x = tx * W / SW; !on && x < (tx + 1) * W / SW; x++) on = lit(x, y);
      if (on) oled.drawPixel(tx, TOP + ty, SSD1306_WHITE);
    }
  oled.display();
}

int nibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

// Reads `len` bytes of hex at `hex` into `out`; false on a bad digit.
bool unhex(const char* hex, uint8_t* out, size_t len) {
  for (size_t i = 0; i < len; i++) {
    int hi = nibble(hex[2 * i]), lo = nibble(hex[2 * i + 1]);
    if (hi < 0 || lo < 0) return false;
    out[i] = hi << 4 | lo;
  }
  return true;
}

// The last 4 bytes of a 32-byte ABI word, as a number.
uint32_t wordU32(const char* word) {
  uint8_t b[4];
  if (!unhex(word + 56, b, 4)) return 0;
  return uint32_t(b[0]) << 24 | b[1] << 16 | b[2] << 8 | b[3];
}

// eth_call screen() -> (uint256 bidId, bytes32 sha256Hash, string blobId)
bool readScreen(Screen& s) {
  HTTPClient http;
  if (!http.begin(tls, RPC_URL)) return false;
  http.addHeader("content-type", "application/json");
  int code = http.POST(F("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"eth_call\",\"params\":[{\"to\":\"" CONTRACT
                         "\",\"data\":\"0x7c86123a\"},\"latest\"]}"));
  String res = code == HTTP_CODE_OK ? http.getString() : "";
  http.end();

  int at = res.indexOf("\"result\":\"0x");
  if (at < 0) {
    Serial.printf("rpc: HTTP %d %s\n", code, res.c_str());
    return false;
  }
  const char* hex = res.c_str() + at + 12;
  size_t hexLen = strcspn(hex, "\"");
  if (hexLen < 64 * 4) return false;

  s.bidId = wordU32(hex);
  if (!unhex(hex + 64, s.sha, 32)) return false;
  size_t offset = wordU32(hex + 128) * 2;
  if (offset + 64 > hexLen) return false;
  size_t len = wordU32(hex + offset);
  if (len > 128 || offset + 64 + len * 2 > hexLen) return false;
  char id[129];
  if (!unhex(hex + offset + 64, (uint8_t*)id, len)) return false;
  id[len] = 0;
  s.blobId = id;
  return true;
}

// Collects the blob's bytes into `frame`, counting everything so an oversized blob is caught.
struct FrameWriter : Stream {
  size_t n = 0;
  size_t write(uint8_t b) override {
    if (n < FRAME_BYTES) frame[n] = b;
    n++;
    return 1;
  }
  size_t write(const uint8_t* buf, size_t len) override {
    for (size_t i = 0; i < len; i++) write(buf[i]);
    return len;
  }
  // HTTPClient only copies into a stream that reports room; keep accepting so oversized blobs get counted.
  int availableForWrite() override { return 256; }
  int available() override { return 0; }
  int read() override { return -1; }
  int peek() override { return -1; }
};

enum class Fetch { Ok, Tampered, Failed };

Fetch fetchVerified(const Screen& s) {
  HTTPClient http;
  if (!http.begin(tls, String(AGGREGATOR "/v1/blobs/") + s.blobId)) return Fetch::Failed;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  int code = http.GET();
  FrameWriter out;
  if (code == HTTP_CODE_OK) http.writeToStream(&out);
  http.end();
  if (code != HTTP_CODE_OK) {
    Serial.printf("aggregator: HTTP %d\n", code);
    return Fetch::Failed;
  }
  if (out.n != FRAME_BYTES) {
    Serial.printf("blob is %u bytes, expected %d\n", out.n, FRAME_BYTES);
    return out.n == 0 ? Fetch::Failed : Fetch::Tampered;  // 0 bytes is a network problem, not a fake picture
  }

  uint8_t hash[32];
  br_sha256_context ctx;
  br_sha256_init(&ctx);
  br_sha256_update(&ctx, frame, FRAME_BYTES);
  br_sha256_out(&ctx, hash);
  return memcmp(hash, s.sha, 32) == 0 ? Fetch::Ok : Fetch::Tampered;
}

void update() {
  Screen now;
  if (!readScreen(now)) return;  // keep showing what we have; try again next poll
  if (now.bidId == shown.bidId && now.blobId == shown.blobId) return;

  if (now.bidId == 0) {
    show(Icon::Empty, "no bids yet");
  } else if (now.blobId.isEmpty()) {
    show(Icon::Storing, "bid #" + String(now.bidId) + ": paid, storing on Walrus");
  } else {
    switch (fetchVerified(now)) {
      case Fetch::Ok:
        drawFrame();
        Serial.printf("bid #%u: drawn (%s)\n", now.bidId, now.blobId.c_str());
        break;
      case Fetch::Tampered:
        show(Icon::Tampered, "bid #" + String(now.bidId) + ": TAMPERED, hash mismatch");
        break;
      case Fetch::Failed:
        return;  // retry next poll
    }
  }
  shown = now;
}

// Tries until connected, showing why it failed. The ESP8266 only sees 2.4 GHz networks.
void connectWifi() {
  for (;;) {
    show(Icon::Wifi, "WiFi: connecting to " WIFI_SSID);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    uint32_t start = millis();
    wl_status_t st = WiFi.status();
    while (st != WL_CONNECTED && st != WL_WRONG_PASSWORD && millis() - start < 20000) {
      delay(250);
      st = WiFi.status();
    }
    if (st == WL_CONNECTED) return;

    if (st == WL_WRONG_PASSWORD) show(Icon::WifiFailed, "WiFi: wrong password, check secrets.h");
    else if (st == WL_NO_SSID_AVAIL) show(Icon::WifiFailed, "WiFi: network not found (2.4 GHz only)");
    else show(Icon::WifiFailed, "WiFi: no connection, status " + String(st));
    Serial.println("Networks this board can see:");
    for (int i = 0, n = WiFi.scanNetworks(); i < n; i++)
      Serial.printf("  %-32s ch %2d  %d dBm\n", WiFi.SSID(i).c_str(), WiFi.channel(i), WiFi.RSSI(i));
    WiFi.disconnect();
    delay(5000);
  }
}

void setup() {
  Serial.begin(115200);
  Wire.begin(OLED_SDA, OLED_SCL);
  // The display library doesn't notice a missing screen, so list what actually answers on the I2C pins.
  int found = 0;
  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    if (Wire.endTransmission() == 0) Serial.printf("\nI2C device at 0x%02X", addr), found++;
  }
  Serial.printf("\nI2C scan: %d device(s) on SDA=GPIO%d SCL=GPIO%d\n", found, OLED_SDA, OLED_SCL);
  if (!oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) Serial.println("OLED not found; check wiring and address");

  // Certificates aren't checked (no CA store on the chip). Pictures are still safe: each one must hash to
  // what was paid on chain. A spoofed RPC could only pick which paid picture shows.
  tls.setInsecure();
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  connectWifi();

  show(Icon::Connected, "connected: " + WiFi.localIP().toString());
  delay(1500);
}

void loop() {
  static uint32_t last = 0;
  if (last && millis() - last < POLL_MS) return;
  last = millis();
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
    shown = Screen();  // the WiFi messages replaced the picture, so redraw it
  }
  update();
}
