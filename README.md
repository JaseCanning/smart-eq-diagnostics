# Smart EQ / ED4 Battery & Fault Diagnostics (`ED4scan` v0.5.5-dtc + Web Dashboard)

Local firmware, required Arduino libraries, DTC fault-code scanner, and a browser-based Web Serial dashboard for reading everything from a 2017+ smart electric drive / EQ (ED4 / 453).

## What's in This Folder

- [`ED4scan/`](ED4scan/) — `ED4scan` v0.5.5-dtc Arduino sketch (all original features + read-only UDS/KWP `dtc` fault-code scanner; fits Arduino Uno at 32,112 / 32,256 bytes Flash)
- [`libraries/`](libraries/) — All 4 required Arduino libraries (`AvgNew`, `CmdArduino`, `MCP_CAN_lib_15`, `Timeout`)
- [`web-app/`](web-app/) — Browser-based diagnostic dashboard (Web Serial API at 115200 baud, 96-cell interactive chart, 3-module thermal heatmap, OBC/TCU panels, and decoded Fault Code scanner)
- [`start-dashboard.bat`](start-dashboard.bat) — One-click launcher that starts the local dashboard at `http://localhost:3453` and opens your browser

## Hardware & Firmware Details

- **Board:** Arduino Uno (CH340 USB-to-Serial — `USB-SERIAL CH340`, detected on `COM9`)
- **Shield / Cable:** CAN-Bus shield + OBD2 16-pin to DB9 cable
- **Installed Firmware:** `ED4scan` v0.5.5 (`ED4 Smart CAN -- EV Diagnostics`)
- **22 kW Charger Setting:** `FASTCHG` is currently `false` in [`ED4scan/_OBL_dfs.h`](ED4scan/_OBL_dfs.h) (set to `true` if your smart has the 22 kW fast charger and you re-upload)

## Quick Start: Reading Data from the Car

1. Plug the Arduino into your PC via USB.
2. Open **Arduino IDE**.
3. Select the board and port from the top toolbar dropdown:
   - **Board:** `Arduino Uno`
   - **Port:** `COM9` *(or whichever `USB-SERIAL CH340` COM port Windows assigns)*
   - *(If `COM9` or boards don't appear, close all Arduino IDE windows and reopen it with the device plugged in.)*
4. Open **Serial Monitor** (**Tools → Serial Monitor** or `Ctrl+Shift+M`) and set:
   - **Line ending:** `New Line`
   - **Baud rate:** `115200 baud`
5. Plug the OBD2 cable into the car's OBD2 port (driver's side footwell, beneath the steering wheel).
   - If the output stays on `Connect to OBD port - Waiting for CAN-Bus` printing dots (`...`), press any button on the car key to wake the CAN bus.
6. Type a command in the Serial Monitor message box and press **Enter**.

> **Note:** Do **not** click the Upload arrow (`→`) while a blank sketch is open, or it will overwrite `ED4scan` on the Arduino.

## Using the Web Dashboard UI

1. Close the Arduino IDE Serial Monitor (only one app can hold `COM9` at a time).
2. Double-click [`start-dashboard.bat`](start-dashboard.bat) (or run `node web-app/server.js --open`).
3. In **Google Chrome** or **Microsoft Edge**, open `http://localhost:3453`.
4. Click **Connect USB (115200)** and select **`USB-SERIAL CH340 (COM9)`**.
   - You can also click **Demo Data** or **Paste Log** to explore the dashboard offline.

## Common Serial Monitor Commands

| Command | Description |
| :--- | :--- |
| `all` | Print full diagnostic summary (capacity/SoH, 96 cell voltages, temps, OBC, TCU) |
| `dtc` | Scan all 6 core EV ECUs (BMS, EVC, OBC, OBC-CTRL, DASH, TCU) for fault codes (read-only) |
| `dtc <rq> <resp>` | Scan any custom ECU by hex CAN IDs, e.g. `dtc 740 760` (ABS/ESP) or `dtc 744 764` (HVAC) |
| `#` | Quick EV status splash screen |
| `?` | Show help / available commands |
| `v` | Cell voltages (inside `bms` submenu) |
| `t` | Battery temperatures (inside `bms` submenu) |
| `bms` | Enter BMS submenu (`bms all`, `bms soh`, `bms t`, `bms v`) |
| `tcu` | Enter TCU submenu |
| `obc` | Enter onboard charger submenu |
| `info` | Show tool / system info |
| `log` | Toggle logging |
| `..` | Return to main menu |

## Restoring or Re-uploading the Code

If you ever need to set this up again on another PC or re-flash the Arduino:

1. Copy [`ED4scan/`](ED4scan/) into `Documents\Arduino\ED4scan`.
2. Copy the folders inside [`libraries/`](libraries/) into `Documents\Arduino\libraries\`.
3. In Arduino IDE, make sure **Arduino AVR Boards** is installed (Boards Manager), open **File → Sketchbook → ED4scan**, select **Arduino Uno** and your CH340 COM port, and click **Upload**.

## Reference Links

- [smart EMOTION Wiki — Read the remaining capacity of your smart electric drive yourself](https://www.smart-emotion.de/wiki/entry/67-read-the-remaining-capacity-of-your-smart-electric-drive-yourself/#module12)
- [MyLab-odyssey / ED4scan (GitHub)](https://github.com/MyLab-odyssey/ED4scan)
