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

void message(const String& top, const String& bottom = "") {
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 20);
  oled.println(top);
  oled.setCursor(0, 40);
  oled.println(bottom);
  oled.display();
  Serial.println(top + " " + bottom);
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
  if (out.n != FRAME_BYTES) return Fetch::Tampered;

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
    message(SITE_TEXT);
  } else if (now.blobId.isEmpty()) {
    message("Bid #" + String(now.bidId) + " paid", "Storing on Walrus...");
  } else {
    switch (fetchVerified(now)) {
      case Fetch::Ok:
        oled.clearDisplay();
        oled.drawBitmap(0, 0, frame, W, H, SSD1306_WHITE);
        oled.display();
        Serial.printf("bid #%u: drawn (%s)\n", now.bidId, now.blobId.c_str());
        break;
      case Fetch::Tampered:
        message("TAMPERED", "Bid #" + String(now.bidId) + " hash mismatch");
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
    message("WiFi: " WIFI_SSID, "Connecting...");
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    uint32_t start = millis();
    wl_status_t st = WiFi.status();
    while (st != WL_CONNECTED && st != WL_WRONG_PASSWORD && millis() - start < 20000) {
      delay(250);
      st = WiFi.status();
    }
    if (st == WL_CONNECTED) return;

    if (st == WL_WRONG_PASSWORD) message("WiFi: wrong password", "check secrets.h");
    else if (st == WL_NO_SSID_AVAIL) message("WiFi: network not", "found (2.4 GHz only)");
    else message("WiFi: no connection", "status " + String(st) + ", retrying");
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
  if (!oled.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS)) Serial.println("OLED not found; check wiring and address");
  message("Pixel Billboard", "Connecting to WiFi...");

  // Certificates aren't checked (no CA store on the chip). Pictures are still safe: each one must hash to
  // what was paid on chain. A spoofed RPC could only pick which paid picture shows.
  tls.setInsecure();
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  connectWifi();
  message("Pixel Billboard", WiFi.localIP().toString());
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
