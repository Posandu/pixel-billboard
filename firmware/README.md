# firmware

ESP8266 (NodeMCU) + JMD0.96 128×64 OLED (SSD1315, driven as an SSD1306 over I2C).

Every 5 s it calls `screen()` on the contract. When the bid changes, it downloads the blob from the Walrus
aggregator, checks its sha256 against the one paid on chain, and only then draws it. Otherwise it shows
"TAMPERED". While a bid waits for Walrus it shows "Bid #N paid / Storing on Walrus...".

## Wiring

| OLED | NodeMCU |
| --- | --- |
| VCC | 3V3 |
| GND | GND |
| SCL | D1 (GPIO5) |
| SDA | D2 (GPIO4) |

If the screen stays dark, try `OLED_ADDRESS 0x3D` in `include/config.h`.

## Flash

```sh
cp include/secrets.example.h include/secrets.h   # WiFi name and password (2.4 GHz only)
pio run -t upload && pio device monitor
```

The contract address is in `include/config.h`. Change it if you redeploy.

HTTPS certificates aren't checked, because the chip has no CA store. Pictures are still safe, since each one
must match the hash paid on chain. A spoofed RPC could only choose which paid picture shows.
