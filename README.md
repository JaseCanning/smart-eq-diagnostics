# Smart EQ / ED4 (453) Battery & Fault Diagnostics (`ED4scan` v0.5.5-dtc2 + Web Dashboard)

An adapted version of MyLab-odyssey's `ED4scan` Arduino firmware plus a local browser-based **Web Serial Dashboard** for 2017+ smart electric drive / EQ (453) vehicles.

## Features

- **Full Battery & Vehicle Telemetry (`ED4scan`):** State of Health (SOH %), measured & estimated capacity (Ah), all **96 individual cell voltages & capacities**, 27-sensor battery module thermal heatmap, HV contactor cycles remaining, DC isolation resistance, 12V/DC-DC readings, On-Board Charger (OBC), and TCU status.
- **ECU Fault Code (DTC) Scanner:** Read-only UDS (`0x19`, mask `0xAF`) + KWP2000 (`0x18`) scanner across up to **12 Smart 453 ECUs** (BMS, EVC, OBC, OBC-CTRL, Instrument Cluster, TCU, ABS/ESP, EPS, HVAC, BCM/UCH, Radar, Airbag) with decoded SAE J2012 / Renault-Smart descriptions, Failure Type Bytes (FTB), and Active / Confirmed / Pending / MIL status badges.
- **Safety-Gated DTC Clearing:** Standard UDS `0x14` clear command (`clr`) with confirmation prompt and automatic post-clear re-scan.
- **Browser Dashboard (`web-app/`):** Connects directly over USB via Chrome/Edge **Web Serial API** (`115200` baud) — no cloud service or paid scanner required. Includes **Full Capture & Save** (saves `.json` + `.txt` reports into local `reports/`, which is git-ignored), **Paste Log** import, and **Demo Data**.

## What's in This Repository

- [`ED4scan/`](ED4scan/) — `ED4scan` v0.5.5-dtc2 Arduino Uno sketch (fits ATmega328P at 32,204 / 32,256 bytes Flash)
- [`libraries/`](libraries/) — All 4 required Arduino libraries (`AvgNew`, `CmdArduino`, `MCP_CAN_lib_15`, `Timeout`)
- [`web-app/`](web-app/) — Local Web Serial diagnostic dashboard (`server.js`, `index.html`, `app.js`, `parser.js`, `dtc-db.js`, `styles.css`)
- [`start-dashboard.bat`](start-dashboard.bat) — One-click Windows launcher (`http://localhost:3453`)
- [`backups/`](backups/) — Untouched original `ED4scan` v0.5.5 source backup

## Required Hardware & Software

- **Hardware:** Standard smart EMOTION DIY tool — Arduino Uno + MCP2515 CAN-Bus shield (16 MHz) + OBD2 16-pin to DB9 cable ([hardware guide](https://www.smart-emotion.de/wiki/entry/67-read-the-remaining-capacity-of-your-smart-electric-drive-yourself/#module12))
- **Software:** [Arduino IDE](https://www.arduino.cc/en/software), [Node.js](https://nodejs.org/), and **Google Chrome** or **Microsoft Edge** (for Web Serial API)

## Setup & Flashing the Arduino Uno

1. Download or clone this repository.
2. Copy the 4 folders inside [`libraries/`](libraries/) into your Arduino libraries directory (e.g. `Documents\Arduino\libraries\`).
3. Open [`ED4scan/ED4scan.ino`](ED4scan/ED4scan.ino) in Arduino IDE.
4. **Check your charger type in [`ED4scan/_OBL_dfs.h`](ED4scan/_OBL_dfs.h):**
   - `boolean const FASTCHG = true;` — for the **22 kW** Chamäleon fast charger *(current default)*
   - `boolean const FASTCHG = false;` — for the standard **4.6 / 7.2 kW** charger
5. Select **Board → Arduino Uno** and your USB COM port, then click **Upload**.
6. Close the Arduino IDE Serial Monitor (only one application can hold the COM port at a time).

## Using the Web Dashboard

1. On Windows, double-click [`start-dashboard.bat`](start-dashboard.bat) — or on any OS run:
   ```bash
   node web-app/server.js --open
   ```
2. Open `http://localhost:3453` in **Chrome** or **Microsoft Edge**.
3. Plug the Arduino into your laptop via USB and the OBD2 cable into the car's OBD2 port (driver's side footwell, beneath the steering wheel).
4. Click **Connect USB (115200)** and pick your Arduino's COM port.
   - If the status shows **Waiting for CAN-Bus**, press a button on your smart key fob or switch ignition ON to wake the CAN bus.
5. Click **Full Capture & Save** to read BMS / 96 cells / thermals / OBC / TCU, ECU hardware/software versions, and scan all 12 ECUs for fault codes — the complete report is saved automatically into `reports/`.
   - You can also click **Demo Data** or **Paste Log** to explore the dashboard offline.

## Clearing Fault Codes (Safety Notes)

- Only clear fault codes with the **charging cable unplugged**, car **parked**, and **ignition ON** (never while charging or driving).
- Always run **Full Capture & Save** first so you keep a record of pre-clear fault codes.
- Clearing DTCs via UDS `0x14` is standard read/reset diagnostic behavior and **cannot bypass genuine hardware faults** — if a real hardware issue is still present, the ECU will re-detect and log it again.
- Remember to unplug the OBD2 adapter when finished so it does not keep ECUs awake or drain the 12V battery.

## Serial Console Commands (`115200` baud, CR line ending)

| Command | Description |
| :--- | :--- |
| `all` | Print full diagnostic summary (BMS, 96 cells, temps, OBC, TCU) |
| `dtc` | Scan all 6 core EV ECUs (BMS, EVC, OBC, OBC-CTRL, DASH, TCU) for active/confirmed/stored faults |
| `dtc <rq> <resp>` | Scan any custom ECU by 3-digit hex CAN IDs (e.g. `dtc 740 760` for ABS/ESP, `dtc 744 764` for HVAC) |
| `clr all -yes` | Clear DTCs on all 6 core EV ECUs via UDS `0x14` |
| `clr <rq> <resp> -yes` | Clear DTCs on a specific ECU via UDS `0x14` |
| `#` | Quick EV status splash screen |
| `bms all` / `obc all` / `tcu all` | Read a single subsystem |
| `info` | Show tool config & ECU revisions (enable with `set ecu_list on`) |
| `log on [sec]` / `log off` | Periodic CSV telemetry logging |
| `..` | Return to main menu |

## Credits & Disclaimer

- Original `ED4scan` firmware by **[MyLab-odyssey](https://github.com/MyLab-odyssey/ED4scan)** (MIT License).
- DIY hardware & documentation by **[smart EMOTION](https://www.smart-emotion.de/wiki/entry/67-read-the-remaining-capacity-of-your-smart-electric-drive-yourself/)**.
- **Disclaimer:** Provided as-is for educational and personal diagnostic use. Use at your own risk.
