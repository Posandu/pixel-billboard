#pragma once

// Arc testnet deployment (contract/script/Deploy.s.sol).
#define RPC_URL "https://rpc.testnet.arc.io"
#define CONTRACT "0x21A1Ea61Ec1D4cF709ef4234dD075BAb72ACd3fC"
#define AGGREGATOR "https://aggregator.mainnet.walrus.mirai.cloud"

#define POLL_MS 5000
#define OLED_ADDRESS 0x3C  // JMD0.96 (SSD1315, SSD1306-compatible); some boards use 0x3D
#define OLED_SDA 4         // D2
#define OLED_SCL 5         // D1
#define OLED_COLS 79       // working columns: this panel is dead from 79 on; 128 for a good screen
