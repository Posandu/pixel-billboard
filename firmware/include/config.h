#pragma once

// Arc mainnet deployment (contract/script/Deploy.s.sol, BASE_BID=100000 STEP=50000).
#define RPC_URL "https://rpc.mainnet.arc.io"
#define CONTRACT "0x7AE2ae7A24E1B52A0289773E3cE45d1da36fDB4c"
#define AGGREGATOR "https://aggregator.mainnet.walrus.mirai.cloud"

#define POLL_MS 5000
#define OLED_ADDRESS 0x3C  // JMD0.96 (SSD1315, SSD1306-compatible); some boards use 0x3D
#define OLED_SDA 4         // D2
#define OLED_SCL 5         // D1
#define OLED_COLS 79       // working columns: this panel is dead from 79 on; 128 for a good screen
