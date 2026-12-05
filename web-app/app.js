(() => {
  const state = window.ED4Parser.createEmptyState();
  let port = null;
  let reader = null;
  let writer = null;
  let readableStreamClosed = null;
  let writableStreamClosed = null;
  let keepReading = false;
  let lineBuffer = '';
  let rawLogText = '';
  let cellChartMode = 'voltage'; // 'voltage' | 'capacity'
  let promptResolvers = [];

  const $ = (id) => document.getElementById(id);

  // --- Tabs ---
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Check Web Serial API support
  if (!('serial' in navigator)) {
    $('serialUnsupported').classList.remove('hidden');
    $('btnConnect').disabled = true;
  }

  // --- Console helpers ---
  function appendConsole(text) {
    rawLogText += text;
    if (rawLogText.length > 200000) rawLogText = rawLogText.slice(-150000);
    const box = $('consoleOutput');
    box.textContent += text;
    if (box.textContent.length > 200000) box.textContent = box.textContent.slice(-150000);
    box.scrollTop = box.scrollHeight;
  }

  function processIncomingChunk(chunk) {
    appendConsole(chunk);
    lineBuffer += chunk;
    const lines = lineBuffer.split('\n');
    lineBuffer = lines.pop(); // keep partial trailing line (e.g. "CMD >>")

    let changed = false;
    for (const line of lines) {
      if (window.ED4Parser.parseLine(state, line)) changed = true;
    }

    // Check partial trailing line for prompt ("CMD >>", "BMS >>", etc.) or Waiting dots
    if (/(CMD|BMS|OBC|TCU)\s*>>\s*$/.test(lineBuffer)) {
      window.ED4Parser.parseLine(state, lineBuffer);
      changed = true;
      const resolvers = promptResolvers.splice(0);
      resolvers.forEach((fn) => fn());
    } else if (lineBuffer.includes('Waiting for CAN-Bus')) {
      window.ED4Parser.parseLine(state, lineBuffer);
      changed = true;
    }

    if (changed) render();
  }

  // --- Web Serial Connect / Disconnect ---
  async function connectSerial() {
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: 115200 });
      keepReading = true;
      updateConnectionUI(true);

      const textEncoder = new TextEncoderStream();
      writableStreamClosed = textEncoder.readable.pipeTo(port.writable);
      writer = textEncoder.writable.getWriter();

      const textDecoder = new TextDecoderStream();
      readableStreamClosed = port.readable.pipeTo(textDecoder.writable);
      reader = textDecoder.readable.getReader();

      appendConsole('\n[UI] Connected to serial port at 115200 baud.\n');
      readLoop();
    } catch (err) {
      if (err && err.name !== 'NotFoundError') {
        appendConsole(`\n[UI Error] ${err.message}\n`);
      }
      await disconnectSerial();
    }
  }

  async function readLoop() {
    try {
      while (keepReading && reader) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) processIncomingChunk(value);
      }
    } catch (err) {
      if (keepReading) appendConsole(`\n[UI Read Error] ${err.message}\n`);
    } finally {
      if (keepReading) await disconnectSerial();
    }
  }

  async function disconnectSerial() {
    keepReading = false;
    try { if (reader) { await reader.cancel(); } } catch {}
    try { if (readableStreamClosed) { await readableStreamClosed.catch(() => {}); } } catch {}
    try { if (writer) { await writer.close(); } } catch {}
    try { if (writableStreamClosed) { await writableStreamClosed.catch(() => {}); } } catch {}
    try { if (port) await port.close(); } catch {}
    reader = null;
    writer = null;
    readableStreamClosed = null;
    writableStreamClosed = null;
    port = null;
    state.busConnected = false;
    state.waitingForBus = false;
    updateConnectionUI(false);
    render();
  }

  // CmdArduino executes commands on '\r' (CR)
  async function sendCommand(cmd, waitForPromptMs = 0) {
    if (!writer) return;
    let promptPromise = null;
    if (waitForPromptMs > 0) {
      promptPromise = new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        promptResolvers.push(done);
        setTimeout(done, waitForPromptMs);
      });
    }
    await writer.write(`${cmd}\r`);
    if (promptPromise) await promptPromise;
  }

  async function ensureMainMenu() {
    if (state.currentPrompt && state.currentPrompt !== 'CMD') {
      await sendCommand('..', 1500);
    }
  }

  function updateConnectionUI(isConnected) {
    $('btnConnect').classList.toggle('hidden', isConnected);
    $('btnDisconnect').classList.toggle('hidden', !isConnected);
    const controls = [
      'btnFullCapture', 'btnReadAll', 'btnScanDTC', 'btnBmsOnly', 'btnQuickStatus',
      'btnDtcCore', 'btnDtcExtended', 'btnDtcClearAll', 'btnDtcCustom', 'btnObcOnly',
      'btnTcuOnly', 'btnInfoCmd', 'consoleInput', 'btnSendCmd',
    ];
    controls.forEach((id) => { $(id).disabled = !isConnected; });
    document.querySelectorAll('.quick-cmd').forEach((b) => { b.disabled = !isConnected; });

    const pill = $('connPill');
    pill.classList.remove('connected', 'waiting');
    if (!isConnected) {
      $('connText').textContent = 'Disconnected';
      $('waitingBusBar').classList.add('hidden');
    } else if (state.waitingForBus && !state.busConnected) {
      pill.classList.add('waiting');
      $('connText').textContent = 'USB Connected (Waiting for CAN-Bus)';
      $('waitingBusBar').classList.remove('hidden');
    } else {
      pill.classList.add('connected');
      $('connText').textContent = state.busConnected ? 'Connected to Car CAN-Bus' : 'USB Connected (115200)';
      $('waitingBusBar').classList.add('hidden');
    }
  }

  // --- Formatting helpers ---
  const fmt = (v, unit = '', digits = null) => {
    if (v === null || v === undefined || Number.isNaN(v)) return '—';
    const s = digits !== null ? Number(v).toFixed(digits) : String(v);
    return unit ? `${s} ${unit}` : s;
  };

  function kvHtml(items) {
    return items.map(([k, v, cls = '']) => `
      <div class="kv-item">
        <div class="k">${k}</div>
        <div class="v ${cls}">${v}</div>
      </div>
    `).join('');
  }

  function tempColor(c) {
    if (c == null) return { bg: '#1e293b', fg: '#94a3b8' };
    if (c < 5)  return { bg: 'rgba(56, 189, 248, 0.25)', fg: '#7dd3fc' };
    if (c < 15) return { bg: 'rgba(6, 182, 212, 0.22)', fg: '#67e8f9' };
    if (c < 28) return { bg: 'rgba(16, 185, 129, 0.22)', fg: '#6ee7b7' };
    if (c < 38) return { bg: 'rgba(245, 158, 11, 0.26)', fg: '#fcd34d' };
    return { bg: 'rgba(244, 63, 94, 0.30)', fg: '#fda4af' };
  }

  // --- Main Render ---
  function render() {
    updateConnectionUI(Boolean(port));

    if (state.firmwareVersion) {
      const fb = $('fwBadge');
      fb.classList.remove('hidden');
      fb.textContent = `FW v${state.firmwareVersion}`;
    }
    if (state.lastUpdated) {
      $('lastUpdateText').textContent = `Updated ${new Date(state.lastUpdated).toLocaleTimeString()}`;
    }

    renderOverview();
    renderCells();
    renderThermals();
    renderDTCs();
    renderObcAndTcu();
  }

  function renderOverview() {
    const { header, ev, bms } = state;

    // SOH KPI
    $('kpiSoh').textContent = fmt(bms.sohPct, '%', 1);
    $('barSoh').style.width = bms.sohPct != null ? `${Math.min(100, Math.max(0, bms.sohPct))}%` : '0%';
    $('kpiSohSub').textContent = `Measured: ${fmt(bms.capMeasuredAh, 'Ah', 2)} | Est: ${fmt(bms.capEstimateAh, 'Ah', 2)}`;
    const sohPill = $('sohFlagPill');
    sohPill.textContent = bms.sohFlag || '—';
    sohPill.className = `pill ${bms.sohFlag === 'OK' ? 'ok' : bms.sohFlag ? 'active' : 'muted'}`;

    // SOC KPI
    const dispSoc = ev.socDash ?? ev.socBms;
    $('kpiSoc').textContent = fmt(dispSoc, '%', 1);
    $('barSoc').style.width = dispSoc != null ? `${Math.min(100, Math.max(0, dispSoc))}%` : '0%';
    $('kpiSocSub').textContent = `Real: ${fmt(ev.realSocMean, '%', 1)} | Energy: ${fmt(ev.energyKwh, 'kWh', 2)}`;
    $('ecoPill').classList.toggle('hidden', !ev.eco);
    if (ev.eco) { $('ecoPill').className = 'pill ok'; }

    // Range KPI
    $('kpiRange').textContent = fmt(ev.rangeKm, 'km');
    $('kpiRangeSub').textContent = `ODO: ${header.odoKm != null ? header.odoKm.toLocaleString() + ' km' : '—'} | Amb: ${fmt(header.ambientTempC, '°C', 1)}`;
    $('evModePill').textContent = ev.evMode || '—';
    $('evModePill').className = `pill ${ev.evMode === 'HV ON' || ev.evMode === 'CHG' ? 'ok' : 'muted'}`;

    // HV KPI
    $('kpiHv').textContent = fmt(ev.hvVolts, 'V', 1);
    $('kpiHvSub').textContent = `${fmt(ev.hvAmps, 'A', 2)} | ${fmt(ev.hvPowerKw, 'kW', 2)}`;
    $('contactorPill').textContent = bms.hvContactor ? `HV ${bms.hvContactor}` : '—';
    $('contactorPill').className = `pill ${bms.hvContactor === 'ON' ? 'ok' : 'muted'}`;

    // Cell Spread KPI
    const dv = bms.cellStats.cvDelta ?? bms.cvDeltaMv;
    const cvMean = bms.cellStats.cvMean ?? bms.cvMeanMv;
    const cvMin = bms.cellStats.cvMin ?? bms.cvMinMv;
    const cvMax = bms.cellStats.cvMax ?? bms.cvMaxMv;
    const dvEl = $('kpiDv');
    dvEl.textContent = fmt(dv, 'mV');
    dvEl.className = `kpi-value ${dv == null ? '' : dv <= 25 ? 'text-emerald' : dv <= 50 ? 'text-amber' : 'text-rose'}`;
    $('cvMeanBadge').textContent = cvMean != null ? `${cvMean} mV avg` : '—';
    $('kpiDvSub').textContent = `Min: ${fmt(cvMin, 'mV')} | Max: ${fmt(cvMax, 'mV')}`;

    // 12V LV KPI
    const lvEl = $('kpiLv');
    lvEl.textContent = fmt(ev.lvVolts, 'V', 1);
    lvEl.className = `kpi-value ${ev.lvVolts == null ? '' : ev.lvVolts >= 12.2 ? 'text-emerald' : ev.lvVolts >= 11.8 ? 'text-amber' : 'text-rose'}`;
    $('kpiLvSub').textContent = `DC/DC: ${fmt(ev.lvDcdcAmps, 'A', 1)} | ${fmt(ev.lvDcdcWatts, 'W', 0)} | Load ${fmt(ev.lvDcdcLoadPct, '%', 0)}`;
    $('keyPill').textContent = ev.keyState ? `Key ${ev.keyState}` : '—';
    $('keyPill').className = `pill ${ev.keyState === 'ON' ? 'ok' : 'muted'}`;

    // BMS Detail Grid
    const cycStr = bms.cyclesLeft != null && bms.cyclesMax != null
      ? `${bms.cyclesLeft.toLocaleString()} / ${bms.cyclesMax.toLocaleString()} (${((bms.cyclesLeft / bms.cyclesMax) * 100).toFixed(1)}%)`
      : '—';
    $('bmsKvGrid').innerHTML = kvHtml([
      ['Measured Cap (Imped.)', fmt(bms.capMeasuredAh, 'Ah', 3)],
      ['Measured Cap (SOH)', fmt(bms.capSohAh, 'Ah', 3)],
      ['Estimated Capacity', fmt(bms.capEstimateAh, 'Ah', 3)],
      ['Initial / Limit Cap', fmt(bms.capLimitAh, 'Ah', 3)],
      ['Meas. Quality / Age', bms.capCombinedQuality != null ? `${bms.capCombinedQuality} / ${bms.capMeasQuality} (${bms.lastMeasDays ?? '—'}d)` : '—'],
      ['Real SOC (min/avg/max)', ev.realSocMean != null ? `${ev.realSocMin} / ${ev.realSocMean} / ${ev.realSocMax} %` : '—'],
      ['HV Contactor Cycles Left', cycStr],
      ['Cell Internal Res. (In/Out)', bms.riInMohm != null ? `${bms.riInMohm} / ${bms.riOutMohm} mΩ` : '—'],
      ['Balancing State / XOR', bms.balancingHex != null ? `0x${bms.balancingHex} / XOR 0x${bms.balancingXor}` : '—'],
      ['Cell Voltage Limits', bms.cvMinLimMv != null ? `${bms.cvMinLimMv} – ${bms.cvMaxLimMv} mV` : '—'],
    ]);

    // Limits & Isolation Grid
    const isoOk = bms.dcIsolationKohm == null ? '' : bms.dcIsolationKohm >= 500 ? 'text-emerald' : 'text-rose';
    $('limitsKvGrid').innerHTML = kvHtml([
      ['DC Isolation Resistance', bms.dcIsolationKohm != null ? `> ${bms.dcIsolationKohm} kΩ` : '—', isoOk],
      ['Isolation Fault Bits (MF)', bms.dcFaultBits ?? '—', bms.dcFaultBits && /1/.test(bms.dcFaultBits) ? 'text-rose' : ''],
      ['Max Drive Power', fmt(ev.powerMaxKw, 'kW', 1)],
      ['Max Regen Power', fmt(ev.powerGenKw, 'kW', 1)],
      ['Max Charge Power', fmt(ev.powerChargeKw, 'kW', 1)],
      ['Battery Production Date', bms.prodDate || '—'],
      ['Cooling / Heater System', bms.coolingType ? `${bms.coolingType} / ${bms.heaterType || '—'}` : '—'],
      ['BMS Hardware / SW', bms.ecuRev || '—'],
      ['BMS vs Dash SOC', ev.socBms != null ? `${ev.socBms}% BMS / ${ev.socDash}% Dash` : '—'],
      ['Usable Max Cap (`bms soh`)', fmt(bms.capUsableMaxAh, 'Ah', 3)],
    ]);
  }

  function renderCells() {
    const cells = state.bms.cells.filter(Boolean);
    const badge = $('badgeCells');
    badge.textContent = cells.length;
    badge.className = `tab-badge ${cells.length === 96 ? 'ok' : ''}`;

    const container = $('cellChartContainer');
    if (cells.length === 0) {
      container.innerHTML = '<div class="empty-state">No 96-cell dataset loaded yet. Connect to the car and click <strong>Read All</strong>, or click <strong>Demo Data</strong> to preview.</div>';
      return;
    }

    const isVolt = cellChartMode === 'voltage';
    const values = cells.map((c) => (isVolt ? c.mv : c.capAs10 / 360.0));
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const meanVal = values.reduce((a, b) => a + b, 0) / values.length;
    const minIdx = values.indexOf(minVal);
    const maxIdx = values.indexOf(maxVal);

    if (isVolt) {
      const stdev = state.bms.cellStats.cvStdev;
      $('cellStatsLine').textContent =
        `Mean: ${meanVal.toFixed(1)} mV | Min: ${minVal} mV (Cell #${cells[minIdx].idx}) | Max: ${maxVal} mV (Cell #${cells[maxIdx].idx}) | Spread ΔV: ${(maxVal - minVal)} mV` +
        (stdev != null ? ` | σ: ${stdev} mV` : '');
    } else {
      $('cellStatsLine').textContent =
        `Mean: ${meanVal.toFixed(2)} Ah | Min: ${minVal.toFixed(2)} Ah (Cell #${cells[minIdx].idx}) | Max: ${maxVal.toFixed(2)} Ah (Cell #${cells[maxIdx].idx}) | Spread: ${(maxVal - minVal).toFixed(2)} Ah`;
    }

    const W = 960;
    const H = 280;
    const padL = 54, padR = 14, padT = 18, padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const span = Math.max(maxVal - minVal, isVolt ? 10 : 0.5);
    const yMin = minVal - span * 0.25;
    const yMax = maxVal + span * 0.15;
    const yScale = (v) => padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

    const barStep = plotW / cells.length;
    const barW = Math.max(2, barStep - 2);
    const meanY = yScale(meanVal);

    const gridLines = [yMin, (yMin + yMax) / 2, yMax].map((gv) => {
      const y = yScale(gv);
      const lbl = isVolt ? `${Math.round(gv)} mV` : `${gv.toFixed(1)} Ah`;
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#223047" stroke-dasharray="3,4" />
        <text x="${padL - 6}" y="${y + 4}" text-anchor="end" fill="#647591" font-size="10" font-family="monospace">${lbl}</text>
      `;
    }).join('');

    const bars = cells.map((c, i) => {
      const v = values[i];
      const x = padL + i * barStep + 1;
      const y = yScale(v);
      const h = Math.max(2, padT + plotH - y);
      let fill = '#06b6d4';
      if (i === minIdx) fill = '#f43f5e';
      else if (i === maxIdx) fill = '#10b981';
      else if (Math.abs(v - meanVal) > (isVolt ? 15 : 0.6)) fill = '#f59e0b';
      return `<rect class="cell-bar" data-idx="${i}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${fill}" opacity="0.92" />`;
    }).join('');

    const xTicks = [1, 16, 32, 48, 64, 80, 96].map((n) => {
      const x = padL + (n - 0.5) * barStep;
      return `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#647591" font-size="10" font-family="monospace">#${n}</text>`;
    }).join('');

    container.innerHTML = `
      <svg class="cell-chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        ${gridLines}
        ${bars}
        <line x1="${padL}" y1="${meanY.toFixed(1)}" x2="${W - padR}" y2="${meanY.toFixed(1)}" stroke="#e2e8f0" stroke-width="1.2" stroke-dasharray="5,4" />
        ${xTicks}
      </svg>
    `;

    const tip = $('cellTooltip');
    container.querySelectorAll('.cell-bar').forEach((rect) => {
      rect.addEventListener('mouseenter', (ev) => {
        const i = parseInt(rect.dataset.idx, 10);
        const c = cells[i];
        const ah = (c.capAs10 / 360.0).toFixed(2);
        const deltaMv = (c.mv - (isVolt ? meanVal : cells.reduce((a, b) => a + b.mv, 0) / cells.length)).toFixed(1);
        tip.innerHTML = `
          <div><strong>Cell #${String(c.idx).padStart(2, '0')}</strong> (Module ${Math.ceil(c.idx / 32)})</div>
          <div>Voltage: ${c.mv} mV (${deltaMv >= 0 ? '+' : ''}${deltaMv} mV)</div>
          <div>Capacity: ${ah} Ah (${c.capAs10} As/10)</div>
        `;
        tip.classList.remove('hidden');
        rect.setAttribute('opacity', '1');
      });
      rect.addEventListener('mousemove', (ev) => {
        tip.style.left = `${Math.min(window.innerWidth - 220, ev.clientX + 14)}px`;
        tip.style.top = `${Math.max(10, ev.clientY - 64)}px`;
      });
      rect.addEventListener('mouseleave', () => {
        tip.classList.add('hidden');
        rect.setAttribute('opacity', '0.92');
      });
    });
  }

  function renderThermals() {
    const { tempMeanC, tempMinC, tempMaxC, moduleTemps } = state.bms;
    $('tempSummary').textContent = `Mean: ${fmt(tempMeanC, '°C')} | Min: ${fmt(tempMinC, '°C')} | Max: ${fmt(tempMaxC, '°C')}`;
    const hasMods = [1, 2, 3].some((m) => moduleTemps[m] && moduleTemps[m].length > 0);
    const el = $('thermalContainer');
    if (!hasMods) {
      el.innerHTML = '<div class="empty-state">No temperature sensor data yet.</div>';
      return;
    }
    el.innerHTML = [1, 2, 3].map((m) => {
      const vals = moduleTemps[m] || [];
      const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '—';
      const cellsHtml = vals.map((t, idx) => {
        const col = tempColor(t);
        return `<div class="thermal-cell" style="background:${col.bg}; color:${col.fg};" title="Module ${m}, Sensor ${idx + 1}: ${t} °C">${t}°</div>`;
      }).join('');
      return `
        <div class="thermal-module">
          <h4><span>Module ${m}</span><span>Avg ${avg} °C</span></h4>
          <div class="thermal-cells">${cellsHtml}</div>
        </div>
      `;
    }).join('');
  }

  function renderDTCs() {
    const scanned = state.dtcs.ecus;
    const allFaults = [];
    const ecuCards = [];

    // Show all known ECUs + any custom scanned ones
    const seenPairs = new Set();
    const listToRender = [...window.SMART_DTC_DB.ECUS];
    for (const pair of Object.keys(scanned)) {
      if (!window.SMART_DTC_DB.ECU_BY_PAIR[pair]) {
        listToRender.push({ key: pair, name: scanned[pair].name, rq: scanned[pair].rq, resp: scanned[pair].resp, core: false });
      }
    }

    for (const ecu of listToRender) {
      const pair = `${ecu.rq}/${ecu.resp}`;
      if (seenPairs.has(pair)) continue;
      seenPairs.add(pair);
      const res = scanned[pair];
      let cardCls = 'ecu-card';
      let pillHtml = '<span class="pill muted">Not scanned</span>';

      if (res) {
        const realCodes = (res.codes || []).filter((c) => c.statusInfo.severity !== 'untested');
        if (res.status === 'OK' || (res.status === 'FAULTS' && realCodes.length === 0)) {
          cardCls += ' ok';
          pillHtml = '<span class="pill ok">No Faults</span>';
        } else if (res.status === 'FAULTS') {
          cardCls += ' faults';
          pillHtml = `<span class="pill active">${realCodes.length} Fault${realCodes.length > 1 ? 's' : ''}</span>`;
          for (const c of realCodes) {
            allFaults.push({ ecu, pair, ...c });
          }
        } else if (res.status === 'NO_RESP') {
          cardCls += ' no-resp';
          pillHtml = '<span class="pill muted">No Resp</span>';
        } else if (res.status === 'NRC') {
          pillHtml = `<span class="pill pending" title="${window.SMART_DTC_DB.NRC[res.nrc] || ''}">NRC ${res.nrc}</span>`;
        } else {
          pillHtml = `<span class="pill muted">RAW</span>`;
        }
      }

      ecuCards.push(`
        <div class="${cardCls}">
          <div class="ecu-card-top">
            <span class="ecu-name">${ecu.name}</span>
            ${pillHtml}
          </div>
          <div class="ecu-ids">CAN ${ecu.rq} → ${ecu.resp}${ecu.core ? ' · Core' : ' · Extended'}</div>
        </div>
      `);
    }

    $('ecuGrid').innerHTML = ecuCards.join('');

    const badge = $('badgeDTC');
    const scannedCount = Object.keys(scanned).length;
    if (scannedCount === 0) {
      badge.textContent = '—';
      badge.className = 'tab-badge';
    } else if (allFaults.length > 0) {
      badge.textContent = allFaults.length;
      badge.className = 'tab-badge has-faults';
    } else {
      badge.textContent = '0 OK';
      badge.className = 'tab-badge ok';
    }

    $('dtcCountLabel').textContent = `${allFaults.length} fault code${allFaults.length === 1 ? '' : 's'} across ${scannedCount} scanned ECU${scannedCount === 1 ? '' : 's'}`;
    if (state.dtcs.lastScan) {
      $('dtcScanMeta').textContent = `Last DTC scan: ${new Date(state.dtcs.lastScan).toLocaleTimeString()}`;
    }

    const listEl = $('dtcList');
    if (scannedCount === 0) {
      listEl.innerHTML = '<div class="empty-state">Run a DTC scan to inspect fault codes across your smart\'s ECUs.</div>';
      return;
    }
    if (allFaults.length === 0) {
      listEl.innerHTML = '<div class="empty-state" style="color:#6ee7b7;">All scanned responding ECUs reported <strong>0 fault codes</strong>.</div>';
      return;
    }

    listEl.innerHTML = allFaults.map((f) => {
      const flagsHtml = f.statusInfo.flags.map((fl) => `<span class="pill ${fl.cls}">${fl.label}</span>`).join('');
      return `
        <div class="dtc-item sev-${f.statusInfo.severity}">
          <div>
            <div class="dtc-code">${f.fullCode} <span style="font-size:12px; color:var(--text-dim); font-weight:500;">(${f.ecu.name} · ${f.pair})</span></div>
            <div class="dtc-title">${f.title}</div>
            <div class="dtc-sub">${f.ftbDesc ? `Sub-type (${f.ftb}): ${f.ftbDesc} · ` : ''}Status byte: 0x${f.statusByte}</div>
          </div>
          <div class="dtc-flags">${flagsHtml}</div>
        </div>
      `;
    }).join('');
  }

  function renderObcAndTcu() {
    const { obc, tcu, config } = state;

    const acItems = obc.ac3PhaseVolts ? [
      ['AC L1-L2-L3 Voltage', `${obc.ac3PhaseVolts.join(' / ')} V`],
      ['AC L1-L2-L3 Current', obc.ac3PhaseAmps ? `${obc.ac3PhaseAmps.join(' / ')} A` : '—'],
      ['AC Input Power (22 kW)', fmt(obc.ac3PhaseKw, 'kW', 3)],
    ] : [
      ['AC L1 Input', obc.acL1Volts != null ? `${obc.acL1Volts} V · ${obc.acL1Amps} A · ${obc.acFreqHz} Hz` : '—'],
      ['AC Rail 1 / Rail 2', obc.acRail1Kw != null ? `${obc.acRail1Kw} / ${obc.acRail2Kw} kW` : '—'],
      ['AC Max Available', fmt(obc.acMaxKw, 'kW', 2)],
    ];

    $('obcKvGrid').innerHTML = kvHtml([
      ['Charger State', obc.chargerState || '—'],
      ['Charger Max Setpoint', fmt(obc.chargerMaxAmps, 'A')],
      ['EVSE Max / Pilot State', obc.evseAmps != null ? `${obc.evseAmps} A (Pilot ${obc.pilotState || '—'})` : '—'],
      ['Cable Resistor Code', obc.cableCodeOhm != null ? `${obc.cableCodeOhm} Ω` : '—'],
      ...acItems,
      ['DC HV Output', obc.dcHvVolts != null ? `${obc.dcHvVolts} V · ${obc.dcHvAmps} A` : '—'],
      ['DC LV (12V)', fmt(obc.dcLvVolts, 'V', 1)],
      ['OBC Inlet / Outlet Temp', obc.tempInC != null || obc.tempOutC != null ? `${fmt(obc.tempInC, '°C')} / ${fmt(obc.tempOutC, '°C')}` : '—'],
      ['OBC Internal / Hotspot', obc.tempHotspotC != null ? `${obc.tempHotspotC} °C (Hotspot)` : fmt(obc.tempInternalC, '°C')],
      ['OBC Coolant Temp', fmt(obc.tempCoolantC, '°C')],
      ['Installed OBC Variant', config.obcInstalled || '—'],
    ]);

    $('tcuKvGrid').innerHTML = kvHtml([
      ['TCU Date/Time (UTC)', tcu.dateTimeUtc || '—'],
      ['Signal Strength (RSSI)', tcu.rssiDbm != null ? `${tcu.rssiDbm} dBm (${tcu.rssiPct}%)` : '—'],
      ['TCU State', tcu.state || '—'],
      ['Cellular Network', tcu.netType ? `${tcu.netType}${tcu.network ? ' · ' + tcu.network : ''}` : '—'],
      ['SMS Counter', fmt(tcu.smsCount)],
      ['ED4scan CAP / CV Mode', config.capMode ? `${config.capMode} · CV ${config.cvOutput || '—'}` : '—'],
    ]);

    const revEntries = Object.entries(config.ecuRevisions);
    $('ecuRevGrid').innerHTML = revEntries.length
      ? kvHtml(revEntries.map(([k, v]) => [k, v]))
      : '<div style="font-size:12px; color:var(--text-muted);">Click <strong>Device Info</strong> (with <code>ecu_list</code> enabled) to read hardware &amp; software revisions from all 6 ECUs.</div>';
  }

  // --- Button Handlers ---
  $('btnConnect').addEventListener('click', connectSerial);
  $('btnDisconnect').addEventListener('click', disconnectSerial);

  $('btnReadAll').addEventListener('click', async () => {
    await ensureMainMenu();
    await sendCommand('all', 20000);
  });

  $('btnScanDTC').addEventListener('click', async () => {
    document.querySelector('[data-tab="dtcs"]').click();
    await ensureMainMenu();
    await sendCommand('dtc', 10000);
  });

  $('btnDtcCore').addEventListener('click', async () => {
    await ensureMainMenu();
    await sendCommand('dtc', 10000);
  });

  $('btnDtcExtended').addEventListener('click', async () => {
    await ensureMainMenu();
    await sendCommand('dtc', 10000);
    const extended = window.SMART_DTC_DB.ECUS.filter((e) => !e.core);
    for (const ecu of extended) {
      await sendCommand(`dtc ${ecu.rq} ${ecu.resp}`, 2500);
    }
  });

  $('btnDtcClearAll').addEventListener('click', async () => {
    const ok = confirm(
      'Clear fault codes (DTCs) across Smart EQ ECUs?\n\n' +
      'Make sure:\n' +
      '• Charging cable is UNPLUGGED\n' +
      '• Car is PARKED with Ignition ON (not driving)\n' +
      '• You have already clicked "Save Report" if you want a record of current codes\n\n' +
      'Any genuine active faults will automatically return on re-check. Proceed?'
    );
    if (!ok) return;
    const btn = $('btnDtcClearAll');
    btn.disabled = true;
    const orig = btn.textContent;
    try {
      btn.textContent = 'Clearing ECUs...';
      await ensureMainMenu();
      await sendCommand('clr all -yes', 10000);
      const extended = window.SMART_DTC_DB.ECUS.filter((e) => !e.core);
      for (const ecu of extended) {
        await sendCommand(`clr ${ecu.rq} ${ecu.resp} -yes`, 2500);
      }
      btn.textContent = 'Re-scanning DTCs...';
      await sendCommand('dtc', 10000);
      for (const ecu of extended) {
        await sendCommand(`dtc ${ecu.rq} ${ecu.resp}`, 2500);
      }
      showToast('DTCs cleared & re-scanned! Click "Save Report" to capture the post-clear state.');
    } finally {
      btn.textContent = orig;
      btn.disabled = !port;
    }
  });

  $('btnDtcCustom').addEventListener('click', async () => {
    const rq = $('customRq').value.trim().toUpperCase();
    const resp = $('customResp').value.trim().toUpperCase();
    if (!/^[0-9A-F]{3}$/.test(rq) || !/^[0-9A-F]{3}$/.test(resp)) {
      alert('Enter valid 3-digit hex CAN IDs, e.g. 740 and 760.');
      return;
    }
    await ensureMainMenu();
    await sendCommand(`dtc ${rq} ${resp}`, 2500);
  });

  $('btnBmsOnly').addEventListener('click', async () => { await ensureMainMenu(); await sendCommand('bms all', 15000); });
  $('btnQuickStatus').addEventListener('click', async () => { await ensureMainMenu(); await sendCommand('#', 6000); });
  $('btnObcOnly').addEventListener('click', async () => { await ensureMainMenu(); await sendCommand('obc all', 8000); });
  $('btnTcuOnly').addEventListener('click', async () => { await ensureMainMenu(); await sendCommand('tcu all', 6000); });
  $('btnInfoCmd').addEventListener('click', async () => {
    await ensureMainMenu();
    await sendCommand('set ecu_list on', 1500);
    await sendCommand('info', 8000);
  });

  // Cell chart mode toggle
  $('modeVoltage').addEventListener('click', () => {
    cellChartMode = 'voltage';
    $('modeVoltage').classList.add('active');
    $('modeCapacity').classList.remove('active');
    renderCells();
  });
  $('modeCapacity').addEventListener('click', () => {
    cellChartMode = 'capacity';
    $('modeCapacity').classList.add('active');
    $('modeVoltage').classList.remove('active');
    renderCells();
  });

  // Console input & quick cmds
  async function sendManualInput() {
    const inp = $('consoleInput');
    const cmd = inp.value.trim();
    if (!cmd) return;
    inp.value = '';
    await sendCommand(cmd);
  }
  $('btnSendCmd').addEventListener('click', sendManualInput);
  $('consoleInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendManualInput(); });
  document.querySelectorAll('.quick-cmd').forEach((btn) => {
    btn.addEventListener('click', () => sendCommand(btn.dataset.cmd));
  });
  $('btnClearConsole').addEventListener('click', () => {
    $('consoleOutput').textContent = '';
    rawLogText = '';
  });
  $('btnCopyRaw').addEventListener('click', () => {
    navigator.clipboard?.writeText(rawLogText || $('consoleOutput').textContent);
  });

  // Paste Log Modal
  $('btnPasteLog').addEventListener('click', () => {
    $('pasteModal').classList.remove('hidden');
    $('pasteTextarea').focus();
  });
  $('btnPasteCancel').addEventListener('click', () => $('pasteModal').classList.add('hidden'));
  $('btnPasteParse').addEventListener('click', () => {
    const txt = $('pasteTextarea').value;
    if (txt.trim()) {
      appendConsole('\n--- [Imported Serial Log] ---\n' + txt + '\n');
      window.ED4Parser.parseBlock(state, txt);
      render();
    }
    $('pasteModal').classList.add('hidden');
  });

  // Export JSON snapshot (browser download)
  function buildSummaryText() {
    const { header, ev, bms, obc, tcu, config, dtcs } = state;
    const lines = [
      '=========================================================',
      'SMART EQ / ED4 DIAGNOSTIC REPORT',
      `Captured: ${new Date().toISOString()}`,
      `Firmware: ${state.firmwareVersion || 'unknown'}`,
      '=========================================================',
      '',
      '[VEHICLE & EV STATUS]',
      `Odometer      : ${fmt(header.odoKm, 'km')}`,
      `Ambient Temp  : ${fmt(header.ambientTempC, 'C', 1)}`,
      `SOC (BMS/Dash): ${fmt(ev.socBms, '%', 1)} / ${fmt(ev.socDash, '%', 1)}`,
      `Real SOC      : min ${fmt(ev.realSocMin, '%', 1)} / mean ${fmt(ev.realSocMean, '%', 1)} / max ${fmt(ev.realSocMax, '%', 1)}`,
      `Energy / Range: ${fmt(ev.energyKwh, 'kWh', 2)} / ${fmt(ev.rangeKm, 'km')}${ev.eco ? ' (ECO)' : ''}`,
      `HV Bus        : ${fmt(ev.hvVolts, 'V', 1)}, ${fmt(ev.hvAmps, 'A', 2)}, ${fmt(ev.hvPowerKw, 'kW', 2)}`,
      `12V LV / DCDC : ${fmt(ev.lvVolts, 'V', 1)}, ${fmt(ev.lvDcdcAmps, 'A', 1)}, ${fmt(ev.lvDcdcWatts, 'W', 0)}, Load ${fmt(ev.lvDcdcLoadPct, '%', 0)}`,
      `Key / EV Mode : ${ev.keyState || '-'} / ${ev.evMode || '-'}`,
      `Power Limits  : Max ${fmt(ev.powerMaxKw, 'kW', 1)}, Regen ${fmt(ev.powerGenKw, 'kW', 1)}, Charge ${fmt(ev.powerChargeKw, 'kW', 1)}`,
      '',
      '[BMS & BATTERY HEALTH]',
      `SOH           : ${fmt(bms.sohPct, '%', 1)} (${bms.sohFlag || '-'})`,
      `Prod Date     : ${bms.prodDate || '-'} | Cooling: ${bms.coolingType || '-'} | Heater: ${bms.heaterType || '-'}`,
      `Capacity (Ah) : Measured ${fmt(bms.capMeasuredAh, 'Ah', 3)}, SOH ${fmt(bms.capSohAh, 'Ah', 3)}, Est ${fmt(bms.capEstimateAh, 'Ah', 3)}, Lim ${fmt(bms.capLimitAh, 'Ah', 3)}`,
      `Meas Quality  : ${bms.capCombinedQuality ?? '-'} of ${bms.capMeasQuality ?? '-'} (${bms.lastMeasDays ?? '-'} days ago)`,
      `Cell Voltages : mean ${fmt(bms.cellStats.cvMean ?? bms.cvMeanMv, 'mV')}, min ${fmt(bms.cellStats.cvMin ?? bms.cvMinMv, 'mV')} (#${bms.cellStats.cvMinCell ?? '-'}), max ${fmt(bms.cellStats.cvMax ?? bms.cvMaxMv, 'mV')} (#${bms.cellStats.cvMaxCell ?? '-'}), dV ${fmt(bms.cellStats.cvDelta ?? bms.cvDeltaMv, 'mV')}`,
      `Internal Res. : In ${fmt(bms.riInMohm, 'mOhm')} / Out ${fmt(bms.riOutMohm, 'mOhm')}`,
      `Balancing     : 0x${bms.balancingHex || '-'} (XOR 0x${bms.balancingXor || '-'})`,
      `HV Contactor  : ${bms.hvContactor || '-'} | Cycles Left: ${bms.cyclesLeft ?? '-'} / ${bms.cyclesMax ?? '-'}`,
      `DC Isolation  : >${fmt(bms.dcIsolationKohm, 'kOhm')} | MF: ${bms.dcFaultBits ?? '-'}`,
      `Pack Temps    : mean ${fmt(bms.tempMeanC, 'C')}, min ${fmt(bms.tempMinC, 'C')}, max ${fmt(bms.tempMaxC, 'C')}`,
      `Cells Logged  : ${bms.cells.filter(Boolean).length} / 96`,
      '',
      '[FAULT CODES (DTCs)]',
    ];

    const ecuEntries = Object.entries(dtcs.ecus);
    if (ecuEntries.length === 0) {
      lines.push('No DTC scan performed yet.');
    } else {
      for (const [pair, entry] of ecuEntries) {
        if (entry.status === 'FAULTS') {
          lines.push(`${entry.name} (${pair}): ${entry.codes.length} FAULT(S)`);
          for (const c of entry.codes) {
            const flags = c.statusInfo.flags.map((f) => f.label).join(', ');
            lines.push(`  - ${c.fullCode} [0x${c.statusByte}: ${flags}] ${c.title}${c.ftbDesc ? ' — ' + c.ftbDesc : ''}`);
          }
        } else {
          lines.push(`${entry.name} (${pair}): ${entry.status}${entry.nrc ? ' 0x' + entry.nrc : ''}`);
        }
      }
    }

    lines.push(
      '',
      '[OBC & TCU]',
      `OBC State     : ${obc.chargerState || '-'} | Max ${fmt(obc.chargerMaxAmps, 'A')} | EVSE ${fmt(obc.evseAmps, 'A')} (Pilot ${obc.pilotState || '-'})`,
      `OBC AC / DC   : L1 ${fmt(obc.acL1Volts, 'V', 1)} ${fmt(obc.acL1Amps, 'A', 1)} | DC HV ${fmt(obc.dcHvVolts, 'V', 1)} ${fmt(obc.dcHvAmps, 'A', 2)} | LV ${fmt(obc.dcLvVolts, 'V', 1)}`,
      `TCU           : ${tcu.state || '-'} | ${tcu.netType || '-'} (${tcu.network || '-'}) | RSSI ${fmt(tcu.rssiDbm, 'dBm')} | UTC ${tcu.dateTimeUtc || '-'}`,
      `ECU Revisions : ${JSON.stringify(config.ecuRevisions)}`,
      '',
      '=========================================================',
      'RAW SERIAL LOG',
      '=========================================================',
      rawLogText || '(empty)'
    );
    return lines.join('\n');
  }

  let toastTimer = null;
  function showToast(msg, isError = false) {
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast${isError ? ' error' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 6000);
  }

  function downloadJsonSnapshot() {
    const payload = { exportedAt: new Date().toISOString(), state, rawLog: rawLogText };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `smart-eq-report-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function saveReportToProject() {
    const jsonData = { exportedAt: new Date().toISOString(), state, rawLog: rawLogText };
    const summaryText = buildSummaryText();
    try {
      const res = await fetch('/api/save-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonData, summaryText }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || 'Save failed');
      showToast(`Saved to reports/${data.jsonFile} & ${data.txtFile}`);
      return data;
    } catch (err) {
      showToast(`Local server save unavailable (${err.message}) — downloading JSON instead.`, true);
      downloadJsonSnapshot();
      return null;
    }
  }

  $('btnSaveReport').addEventListener('click', saveReportToProject);
  $('btnExport').addEventListener('click', downloadJsonSnapshot);

  $('btnFullCapture').addEventListener('click', async () => {
    const btn = $('btnFullCapture');
    btn.disabled = true;
    const origLabel = btn.textContent;
    try {
      btn.textContent = '1/3 Reading BMS/OBC/TCU...';
      await ensureMainMenu();
      await sendCommand('all', 25000);

      btn.textContent = '2/3 Reading ECU Info...';
      await sendCommand('set ecu_list on', 1500);
      await sendCommand('info', 8000);

      btn.textContent = '3/3 Scanning 12 ECUs for DTCs...';
      document.querySelector('[data-tab="dtcs"]').click();
      await sendCommand('dtc', 10000);
      const extended = window.SMART_DTC_DB.ECUS.filter((e) => !e.core);
      for (const ecu of extended) {
        await sendCommand(`dtc ${ecu.rq} ${ecu.resp}`, 2500);
      }

      btn.textContent = 'Saving Report...';
      await saveReportToProject();
    } finally {
      btn.textContent = origLabel;
      btn.disabled = !port;
    }
  });

  // Demo Data button (realistic Smart EQ 453 full readout + DTCs)
  $('btnDemo').addEventListener('click', () => {
    const cellLines = [];
    for (let i = 1; i <= 96; i++) {
      const mv = 3982 + Math.round(Math.sin(i * 0.45) * 5 + (i === 42 ? -11 : i === 17 ? 9 : 0));
      const cap = 17350 + Math.round(Math.cos(i * 0.3) * 140 + (i === 42 ? -210 : 0));
      cellLines.push(`${String(i).padStart(2, '0')};${mv};${cap}`);
    }
    const demoText = `
-----------------------------------------
--- ED4 Smart CAN  --  EV Diagnostics ---
--- v0.5.5-dtc                        ---
-----------------------------------------
Connect to OBD port - Waiting for CAN-Bus
.CONNECTED
---->>BMS Status<<-----------------------
ODO  : 38420 km, Amb.T: 14.5 degC
-----------------------------------------
SOC  : 78.5, 80.0 % = 13.45 kWh = 108 km ECO
rSOC : 76.1, 76.8, 77.4 %
HV   : 382.3 V, -1.25 A, -0.48 kW
LV   : 14.2 V, 18.5 A, 262.0 W, 14 %
EV   : ON, HV ON, 60.0, 35.0, 28.5 kW
-----------------------------------------
SOH  : 94.5%, OK
Y/M/D: 2020/6/14
BCS  : W, BHS: W+PTC
HW: 7891002345 SW: 7892004512
-----------------------------------------
CV mean  : 3982 mV, dV = 22 mV
CV min   : 3969 mV, LIM: 3100 mV
CV max   : 3991 mV, LIM: 4200 mV
Ri in,out: 108, 114 mOhm
Balancing: 0, XOR: 0
-----------------------------------------
HV contr.: ON
Cycles   : 268450 of 300000
DC iso.  : >5000 kOhm, MF:0
---->>Battery T/degC<<-------------------
mean: 18, min : 16, max : 20
M 1:  16, 17, 17, 18, 18, 18, 17, 17, 16
M 2:  18, 19, 19, 20, 20, 19, 19, 18, 18
M 3:  17, 18, 18, 19, 19, 18, 18, 17, 17
---->>Battery C/Ah<<---------------------
Measured : 48.240, 47.920 (SOH),
Estimate : 0.992 of 1.000, 9 day(s)
Capacity : 52.000 (LIM), 48.180 (EST)
-----------------------------------------
# ;mV  ;As/10
${cellLines.join('\n')}
---->>Cell Statistics<<------------------
CV mean : 3982 mV, dV= 22 mV, s= 3.45 mV
CV min  : 3969 mV, # 42
CV max  : 3991 mV, # 17
-----------------------------------------
CAP mean: 17350 As/10, 48.2 Ah
CAP min : 17020 As/10, 47.3 Ah, # 42
CAP max : 17490 As/10, 48.6 Ah, # 1
---->>OBC Status<<-----------------------
EVSE status: 16 A, State: C
Cable code : 680 Ohm
Charger max: 20 A, State: STBY
AC L1: 232.4 V, 0.0 A, 50.0 Hz
AC R1: 0.00 kW, R2: 0.00 kW, max: 4.60 kW
DC HV: 382.1 V, 0.00 A
DC LV: 14.2 V
---->>OBC T/degC<<-----------------------
In     : 19
Intern.: 24
Out    : 21
Coolant: 20
---->>TCU Status<<-----------------------
Date/Time : 2026/12/5 14:05:12 UTC
RSSI      : -73 dBm, 76%
State     : ON
NetType   : 3G
Network   : Vodafone
SMS count : 12
---->>DTC Scan<<-------------------------
79B/7BB: NONE
7E4/7EC: U0155-87[28]
792/793: NONE
719/739: NONE
743/763: P0562-16[29]
7CA/7DA: NONE
740/760: NONE
744/764: NONE
-----------------------------------------
CMD >>`;
    appendConsole(demoText + '\n');
    window.ED4Parser.parseBlock(state, demoText);
    render();
  });

  // Initial empty render
  render();
})();
