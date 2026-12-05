// Stateful line-by-line parser for ED4scan (v0.5.5 & v0.5.5-dtc) serial output.

window.ED4Parser = (() => {
  function createEmptyState() {
    return {
      firmwareVersion: null,
      busConnected: false,
      waitingForBus: false,
      currentPrompt: null,
      lastUpdated: null,
      section: null,
      header: {
        odoKm: null,
        ambientTempC: null,
      },
      ev: {
        socBms: null,
        socDash: null,
        energyKwh: null,
        rangeKm: null,
        eco: false,
        realSocMin: null,
        realSocMean: null,
        realSocMax: null,
        hvVolts: null,
        hvAmps: null,
        hvPowerKw: null,
        lvVolts: null,
        lvDcdcAmps: null,
        lvDcdcWatts: null,
        lvDcdcLoadPct: null,
        keyState: null,
        evMode: null,
        powerMaxKw: null,
        powerGenKw: null,
        powerChargeKw: null,
      },
      bms: {
        sohPct: null,
        sohFlag: null,
        prodDate: null,
        coolingType: null,
        heaterType: null,
        ecuRev: null,
        cvMeanMv: null,
        cvDeltaMv: null,
        cvMinMv: null,
        cvMinLimMv: null,
        cvMaxMv: null,
        cvMaxLimMv: null,
        riInMohm: null,
        riOutMohm: null,
        balancingHex: null,
        balancingXor: null,
        hvContactor: null,
        cyclesLeft: null,
        cyclesMax: null,
        dcIsolationKohm: null,
        dcFaultBits: null,
        tempMeanC: null,
        tempMinC: null,
        tempMaxC: null,
        moduleTemps: { 1: [], 2: [], 3: [] },
        capMeasuredAh: null,
        capSohAh: null,
        capCombinedQuality: null,
        capMeasQuality: null,
        lastMeasDays: null,
        capLimitAh: null,
        capEstimateAh: null,
        capUsableMaxAh: null,
        cells: [], // [{ idx: 1..96, mv: 3982, capAs10: 17340 }]
        cellStats: {
          cvMean: null,
          cvDelta: null,
          cvStdev: null,
          cvMin: null,
          cvMinCell: null,
          cvMax: null,
          cvMaxCell: null,
          capMeanAs10: null,
          capMeanAh: null,
          capMinAs10: null,
          capMinAh: null,
          capMinCell: null,
          capMaxAs10: null,
          capMaxAh: null,
          capMaxCell: null,
        },
      },
      obc: {
        evseAmps: null,
        pilotState: null,
        cableCodeOhm: null,
        chargerMaxAmps: null,
        chargerState: null,
        acL1Volts: null,
        acL1Amps: null,
        acFreqHz: null,
        acRail1Kw: null,
        acRail2Kw: null,
        acMaxKw: null,
        ac3PhaseVolts: null,
        ac3PhaseAmps: null,
        ac3PhaseKw: null,
        dcHvVolts: null,
        dcHvAmps: null,
        dcLvVolts: null,
        tempInC: null,
        tempInternalC: null,
        tempOutC: null,
        tempCoolantC: null,
        tempHotspotC: null,
        sysTempPct: null,
      },
      tcu: {
        dateTimeUtc: null,
        rssiDbm: null,
        rssiPct: null,
        state: null,
        netType: null,
        network: null,
        smsCount: null,
      },
      config: {
        obcInstalled: null,
        cvOutput: null,
        ecuList: null,
        capMode: null,
        logIntervalSec: null,
        logActive: null,
        ecuRevisions: {},
      },
      dtcs: {
        lastScan: null,
        ecus: {}, // keyed by "79B/7BB" -> { rq, resp, name, status: 'OK'|'FAULTS'|'NO_RESP'|'NRC'|'RAW', nrc, raw, codes: [...] }
      },
    };
  }

  function num(v) {
    if (v == null || v === '-') return null;
    const n = parseFloat(v);
    return Number.isNaN(n) ? null : n;
  }

  function parseLine(state, rawLine) {
    const line = rawLine.replace(/\r/g, '').trim();
    if (!line) return false;

    let changed = false;
    let m;

    // Firmware banner
    if ((m = line.match(/^---\s*v([^\s-]+(?:-[^\s-]+)*)\s*---$/))) {
      state.firmwareVersion = m[1];
      changed = true;
    }

    // Bus status
    if (line.includes('Waiting for CAN-Bus')) {
      state.waitingForBus = true;
      state.busConnected = false;
      changed = true;
    }
    if (line.includes('CONNECTED')) {
      state.waitingForBus = false;
      state.busConnected = true;
      changed = true;
    }

    // Prompts
    if ((m = line.match(/(CMD|BMS|OBC|TCU)\s*>>/))) {
      state.currentPrompt = m[1];
      state.busConnected = true;
      state.waitingForBus = false;
      changed = true;
    }

    // Section headers: ---->>BMS Status<<----
    if ((m = line.match(/>>([^<]+)<</))) {
      state.section = m[1].trim();
      if (state.section === 'DTC Scan') {
        state.dtcs.lastScan = new Date().toISOString();
      }
      changed = true;
    }

    // ODO & Ambient Temp
    if ((m = line.match(/^ODO\s*:\s*(\d+)\s*km,\s*Amb\.T:\s*([-\d.]+)\s*degC/i))) {
      state.header.odoKm = parseInt(m[1], 10);
      state.header.ambientTempC = num(m[2]);
      changed = true;
    }

    // SOC / Energy / Range
    if ((m = line.match(/^SOC\s*:\s*([-\d.]+),\s*([-\d.]+)\s*%\s*=\s*([-\d.]+)\s*kWh\s*=\s*([-\d]+|-)\s*km(\s+ECO)?/i))) {
      state.ev.socBms = num(m[1]);
      state.ev.socDash = num(m[2]);
      state.ev.energyKwh = num(m[3]);
      state.ev.rangeKm = m[4] === '-' ? null : parseInt(m[4], 10);
      state.ev.eco = Boolean(m[5]);
      changed = true;
    }

    // Real SOC
    if ((m = line.match(/^rSOC\s*:\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\s*%/i))) {
      state.ev.realSocMin = num(m[1]);
      state.ev.realSocMean = num(m[2]);
      state.ev.realSocMax = num(m[3]);
      changed = true;
    }

    // HV voltage / current / power
    if ((m = line.match(/^HV\s*:\s*([-\d.]+)\s*V,\s*([-\d.]+)\s*A,\s*([-\d.]+)\s*kW/i))) {
      state.ev.hvVolts = num(m[1]);
      state.ev.hvAmps = num(m[2]);
      state.ev.hvPowerKw = num(m[3]);
      changed = true;
    }

    // LV 12V & DC/DC
    if ((m = line.match(/^LV\s*:\s*([-\d.]+)\s*V,\s*([-\d.]+)\s*A,\s*([-\d.]+)\s*W,\s*([-\d.]+)\s*%/i))) {
      state.ev.lvVolts = num(m[1]);
      state.ev.lvDcdcAmps = num(m[2]);
      state.ev.lvDcdcWatts = num(m[3]);
      state.ev.lvDcdcLoadPct = num(m[4]);
      changed = true;
    }

    // EV state & power limits
    if ((m = line.match(/^EV\s*:\s*(ON|OFF),\s*([^,]+),\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\s*kW/i))) {
      state.ev.keyState = m[1].toUpperCase();
      state.ev.evMode = m[2].trim();
      state.ev.powerMaxKw = num(m[3]);
      state.ev.powerGenKw = num(m[4]);
      state.ev.powerChargeKw = num(m[5]);
      changed = true;
    }

    // SOH (both full BMS format and `bms soh` format)
    if ((m = line.match(/^SOH\s*:\s*([-\d.]+)\s*%,\s*(.+)$/i))) {
      state.bms.sohPct = num(m[1]);
      const rest = m[2].trim();
      const ahMatch = rest.match(/^([-\d.]+)\s*Ah$/i);
      if (ahMatch) {
        state.bms.capUsableMaxAh = num(ahMatch[1]);
      } else {
        state.bms.sohFlag = rest;
      }
      changed = true;
    }

    // Battery production date
    if ((m = line.match(/^Y\/M\/D:\s*(\d+)\/(\d+)\/(\d+)/i))) {
      state.bms.prodDate = `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
      changed = true;
    }

    // Cooling / Heater type
    if ((m = line.match(/^BCS\s*:\s*([^,]+),\s*BHS:\s*(.+)$/i))) {
      state.bms.coolingType = m[1].trim();
      state.bms.heaterType = m[2].trim();
      changed = true;
    }

    // ECU Revision line
    if ((m = line.match(/^HW:\s*(.+)$/))) {
      if (state.section === 'BMS Status') {
        state.bms.ecuRev = line;
      } else if (state._lastEcuTag) {
        state.config.ecuRevisions[state._lastEcuTag] = line;
      }
      changed = true;
    }
    if ((m = line.match(/^\*(BMS|OBC-CTRL|OBC|TCU|DASH|EVC)$/))) {
      state._lastEcuTag = m[1];
    }

    // Cell voltage summary (both BMS Status and Cell Statistics)
    if ((m = line.match(/^CV mean\s*:\s*([-\d.]+)\s*mV,\s*dV\s*=\s*([-\d.]+)\s*mV(?:,\s*s\s*=\s*([-\d.]+)\s*mV)?/i))) {
      if (m[3] != null) {
        state.bms.cellStats.cvMean = num(m[1]);
        state.bms.cellStats.cvDelta = num(m[2]);
        state.bms.cellStats.cvStdev = num(m[3]);
      } else {
        state.bms.cvMeanMv = num(m[1]);
        state.bms.cvDeltaMv = num(m[2]);
      }
      changed = true;
    }
    if ((m = line.match(/^CV min\s*:\s*([-\d.]+)\s*mV,\s*LIM:\s*([-\d.]+)\s*mV/i))) {
      state.bms.cvMinMv = num(m[1]);
      state.bms.cvMinLimMv = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^CV max\s*:\s*([-\d.]+)\s*mV,\s*LIM:\s*([-\d.]+)\s*mV/i))) {
      state.bms.cvMaxMv = num(m[1]);
      state.bms.cvMaxLimMv = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^CV min\s*:\s*([-\d.]+)\s*mV,\s*#\s*(\d+)/i))) {
      state.bms.cellStats.cvMin = num(m[1]);
      state.bms.cellStats.cvMinCell = parseInt(m[2], 10);
      changed = true;
    }
    if ((m = line.match(/^CV max\s*:\s*([-\d.]+)\s*mV,\s*#\s*(\d+)/i))) {
      state.bms.cellStats.cvMax = num(m[1]);
      state.bms.cellStats.cvMaxCell = parseInt(m[2], 10);
      changed = true;
    }

    // Internal resistance & balancing
    if ((m = line.match(/^Ri in,out:\s*([-\d.]+),\s*([-\d.]+)\s*mOhm/i))) {
      state.bms.riInMohm = num(m[1]);
      state.bms.riOutMohm = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^Balancing:\s*([0-9A-Fa-f]+),\s*XOR:\s*([0-9A-Fa-f]+)/i))) {
      state.bms.balancingHex = m[1].toUpperCase();
      state.bms.balancingXor = m[2].toUpperCase();
      changed = true;
    }

    // HV contactor & isolation
    if ((m = line.match(/^HV contr\.:\s*(ON|OFF)/i))) {
      state.bms.hvContactor = m[1].toUpperCase();
      changed = true;
    }
    if ((m = line.match(/^Cycles\s*:\s*(\d+)\s*of\s*(\d+)/i))) {
      state.bms.cyclesLeft = parseInt(m[1], 10);
      state.bms.cyclesMax = parseInt(m[2], 10);
      changed = true;
    }
    if ((m = line.match(/^DC iso\.\s*:\s*>?(\d+)\s*kOhm,\s*MF:([01]+)/i))) {
      state.bms.dcIsolationKohm = parseInt(m[1], 10);
      state.bms.dcFaultBits = m[2];
      changed = true;
    }

    // Battery Temperatures
    if ((m = line.match(/^mean:\s*([-\d.]+),\s*min\s*:\s*([-\d.]+),\s*max\s*:\s*([-\d.]+)/i))) {
      state.bms.tempMeanC = num(m[1]);
      state.bms.tempMinC = num(m[2]);
      state.bms.tempMaxC = num(m[3]);
      changed = true;
    }
    if ((m = line.match(/^M\s*([123]):\s*(.+)$/))) {
      const modIdx = parseInt(m[1], 10);
      const vals = m[2].split(',').map((s) => num(s.trim())).filter((v) => v !== null);
      if (vals.length) {
        state.bms.moduleTemps[modIdx] = vals;
        changed = true;
      }
    }

    // Battery Capacity
    if ((m = line.match(/^Measured\s*:\s*([-\d.]+),\s*([-\d.]+)\s*\(SOH\)/i))) {
      state.bms.capMeasuredAh = num(m[1]);
      state.bms.capSohAh = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^Estimate\s*:\s*([-\d.]+)\s*of\s*([-\d.]+),\s*(\d+)\s*day/i))) {
      state.bms.capCombinedQuality = num(m[1]);
      state.bms.capMeasQuality = num(m[2]);
      state.bms.lastMeasDays = parseInt(m[3], 10);
      changed = true;
    }
    if ((m = line.match(/^Capacity\s*:\s*([-\d.]+)\s*\(LIM\),\s*([-\d.]+)\s*\(EST\)/i))) {
      state.bms.capLimitAh = num(m[1]);
      state.bms.capEstimateAh = num(m[2]);
      changed = true;
    }

    // Individual 96-cell rows: `01;3982;17340`
    if ((m = line.match(/^(\d{2});(\d+);(\d+)$/))) {
      const idx = parseInt(m[1], 10);
      if (idx >= 1 && idx <= 96) {
        if (idx === 1) state.bms.cells = [];
        state.bms.cells[idx - 1] = {
          idx,
          mv: parseInt(m[2], 10),
          capAs10: parseInt(m[3], 10),
        };
        changed = true;
      }
    }

    // Cell capacity stats
    if ((m = line.match(/^CAP mean:\s*([-\d.]+)\s*As\/10,\s*([-\d.]+)\s*Ah/i))) {
      state.bms.cellStats.capMeanAs10 = num(m[1]);
      state.bms.cellStats.capMeanAh = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^CAP min\s*:\s*([-\d.]+)\s*As\/10,\s*([-\d.]+)\s*Ah,\s*#\s*(\d+)/i))) {
      state.bms.cellStats.capMinAs10 = num(m[1]);
      state.bms.cellStats.capMinAh = num(m[2]);
      state.bms.cellStats.capMinCell = parseInt(m[3], 10);
      changed = true;
    }
    if ((m = line.match(/^CAP max\s*:\s*([-\d.]+)\s*As\/10,\s*([-\d.]+)\s*Ah,\s*#\s*(\d+)/i))) {
      state.bms.cellStats.capMaxAs10 = num(m[1]);
      state.bms.cellStats.capMaxAh = num(m[2]);
      state.bms.cellStats.capMaxCell = parseInt(m[3], 10);
      changed = true;
    }

    // OBC Status
    if ((m = line.match(/^EVSE status:\s*(\d+)\s*A,\s*State:\s*(.+)$/i))) {
      state.obc.evseAmps = parseInt(m[1], 10);
      state.obc.pilotState = m[2].trim();
      changed = true;
    }
    if ((m = line.match(/^Cable code\s*:\s*(.+)$/i))) {
      const om = m[1].match(/(\d+)\s*Ohm/i);
      state.obc.cableCodeOhm = om ? parseInt(om[1], 10) : null;
      changed = true;
    }
    if ((m = line.match(/^Charger max:\s*(\d+)\s*A,\s*State:\s*(.+)$/i))) {
      state.obc.chargerMaxAmps = parseInt(m[1], 10);
      state.obc.chargerState = m[2].trim();
      changed = true;
    }
    if ((m = line.match(/^AC L1:\s*([-\d.]+)\s*V,\s*([-\d.]+)\s*A,\s*([-\d.]+)\s*Hz/i))) {
      state.obc.acL1Volts = num(m[1]);
      state.obc.acL1Amps = num(m[2]);
      state.obc.acFreqHz = num(m[3]);
      changed = true;
    }
    if ((m = line.match(/^AC R1:\s*([-\d.]+)\s*kW,\s*R2:\s*([-\d.]+)\s*kW,\s*max:\s*([-\d.]+)\s*kW/i))) {
      state.obc.acRail1Kw = num(m[1]);
      state.obc.acRail2Kw = num(m[2]);
      state.obc.acMaxKw = num(m[3]);
      changed = true;
    }
    if ((m = line.match(/^AC L1-2-3:\s*([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\s*V/i))) {
      state.obc.ac3PhaseVolts = [num(m[1]), num(m[2]), num(m[3])];
      changed = true;
    }
    if ((m = line.match(/^([-\d.]+),\s*([-\d.]+),\s*([-\d.]+)\s*A;\s*([-\d.]+)\s*kW/i))) {
      state.obc.ac3PhaseAmps = [num(m[1]), num(m[2]), num(m[3])];
      state.obc.ac3PhaseKw = num(m[4]);
      changed = true;
    }
    if ((m = line.match(/^DC HV:\s*([-\d.]+)\s*V,\s*([-\d.]+)\s*A/i))) {
      state.obc.dcHvVolts = num(m[1]);
      state.obc.dcHvAmps = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^DC LV:\s*([-\d.]+)\s*V/i))) {
      state.obc.dcLvVolts = num(m[1]);
      changed = true;
    }

    // OBC Temperatures
    if ((m = line.match(/^In\s*:\s*([-\d]+|-)$/))) { state.obc.tempInC = num(m[1]); changed = true; }
    if ((m = line.match(/^Intern\.:\s*([-\d]+|-)$/))) { state.obc.tempInternalC = num(m[1]); changed = true; }
    if ((m = line.match(/^Out\s*:\s*([-\d]+|-)$/))) { state.obc.tempOutC = num(m[1]); changed = true; }
    if ((m = line.match(/^Coolant:\s*([-\d]+|-)$/))) { state.obc.tempCoolantC = num(m[1]); changed = true; }
    if ((m = line.match(/^Hotspot:\s*([-\d]+|-)$/))) { state.obc.tempHotspotC = num(m[1]); changed = true; }
    if ((m = line.match(/^System\s*:\s*(\d+)\s*%$/))) { state.obc.sysTempPct = parseInt(m[1], 10); changed = true; }

    // TCU Status
    if ((m = line.match(/^Date\/Time\s*:\s*(.+)$/i))) { state.tcu.dateTimeUtc = m[1].trim(); changed = true; }
    if ((m = line.match(/^RSSI\s*:\s*([-\d.]+)\s*dBm,\s*([-\d.]+)%$/i))) {
      state.tcu.rssiDbm = num(m[1]);
      state.tcu.rssiPct = num(m[2]);
      changed = true;
    }
    if ((m = line.match(/^State\s*:\s*(.+)$/))) { state.tcu.state = m[1].trim(); changed = true; }
    if ((m = line.match(/^NetType\s*:\s*(.+)$/i))) { state.tcu.netType = m[1].trim(); changed = true; }
    if ((m = line.match(/^Network\s*:\s*(.+)$/i))) { state.tcu.network = m[1].trim(); changed = true; }
    if ((m = line.match(/^SMS count\s*:\s*(\d+)/i))) { state.tcu.smsCount = parseInt(m[1], 10); changed = true; }

    // Config (`info`)
    if ((m = line.match(/^OBC\s*:\s*(.+)$/))) { state.config.obcInstalled = m[1].trim(); changed = true; }
    if ((m = line.match(/^CV outp\.:\s*(ON|OFF)/i))) { state.config.cvOutput = m[1].toUpperCase(); changed = true; }
    if ((m = line.match(/^ECU_list:\s*(ON|OFF)/i))) { state.config.ecuList = m[1].toUpperCase(); changed = true; }
    if ((m = line.match(/^CAP_mode:\s*(.+)$/i))) { state.config.capMode = m[1].trim(); changed = true; }
    if ((m = line.match(/^Log dt\/s:\s*(\d+),\s*(ON|OFF)/i))) {
      state.config.logIntervalSec = parseInt(m[1], 10);
      state.config.logActive = m[2].toUpperCase() === 'ON';
      changed = true;
    }

    // DTC lines: `79B/7BB: NONE` or `7E4/7EC: P0A80-1C[2F] U0100-87[28]` or `792/793: NO RESP` or `743/763: NRC 11`
    if ((m = line.match(/^([0-9A-Fa-f]{3})\/([0-9A-Fa-f]{3}):\s*(.+)$/))) {
      const rq = m[1].toUpperCase();
      const resp = m[2].toUpperCase();
      const pair = `${rq}/${resp}`;
      const body = m[3].trim();
      const ecuMeta = window.SMART_DTC_DB.ECU_BY_PAIR[pair] || { key: pair, name: `ECU ${pair}`, rq, resp };
      const entry = {
        rq,
        resp,
        key: ecuMeta.key,
        name: ecuMeta.name,
        status: 'OK',
        nrc: null,
        raw: body,
        codes: [],
        scannedAt: new Date().toISOString(),
      };

      if (/^NONE$/i.test(body) || /^CLEARED$/i.test(body)) {
        entry.status = 'OK';
      } else if (/^NO RESP$/i.test(body)) {
        entry.status = 'NO_RESP';
      } else if ((m = body.match(/^NRC\s+([0-9A-Fa-f]{2})$/i))) {
        entry.status = 'NRC';
        entry.nrc = m[1].toUpperCase();
      } else {
        const dtcRegex = /([PCBU][0-3][0-9A-Fa-f]{3})(?:-([0-9A-Fa-f]{2}))?\[([0-9A-Fa-f]{2})\]/g;
        let dm;
        while ((dm = dtcRegex.exec(body)) !== null) {
          const code = dm[1].toUpperCase();
          const ftb = dm[2] ? dm[2].toUpperCase() : null;
          const st = dm[3].toUpperCase();
          const desc = window.SMART_DTC_DB.describeDTC(code, ftb);
          const statusInfo = window.SMART_DTC_DB.decodeStatusByte(st);
          entry.codes.push({
            code,
            ftb,
            fullCode: ftb ? `${code}-${ftb}` : code,
            statusByte: st,
            statusInfo,
            title: desc.title,
            ftbDesc: desc.ftbDesc,
          });
        }
        entry.status = entry.codes.length > 0 ? 'FAULTS' : 'RAW';
      }

      state.dtcs.ecus[pair] = entry;
      state.dtcs.lastScan = entry.scannedAt;
      changed = true;
    }

    if (changed) {
      state.lastUpdated = new Date().toISOString();
    }
    return changed;
  }

  function parseBlock(state, text) {
    let any = false;
    for (const line of text.split(/\r?\n/)) {
      if (parseLine(state, line)) any = true;
    }
    return any;
  }

  return { createEmptyState, parseLine, parseBlock };
})();
