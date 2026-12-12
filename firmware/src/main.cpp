#include <Arduino.h>

// Blinks the onboard LED (active low on most ESP8266 boards) and says hello over serial.
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println();
  Serial.println("Hello from ESP8266!");
}

void loop() {
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  Serial.printf("hello, uptime %lu ms\n", millis());
}
