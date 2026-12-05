// Smart EQ / ED4 (453) ECU directory, ISO 14229 DTC Status & FTB decoders,
// and common Smart EQ / Renault EV / SAE J2012 fault-code descriptions.

window.SMART_DTC_DB = (() => {
  const ECUS = [
    { key: 'BMS',      name: 'BMS (HV Battery)',        rq: '79B', resp: '7BB', core: true },
    { key: 'EVC',      name: 'EVC (EV Controller)',     rq: '7E4', resp: '7EC', core: true },
    { key: 'OBC',      name: 'OBC (On-Board Charger)',  rq: '792', resp: '793', core: true },
    { key: 'OBC-CTRL', name: 'OBC Controller',          rq: '719', resp: '739', core: true },
    { key: 'DASH',     name: 'Instrument Cluster',      rq: '743', resp: '763', core: true },
    { key: 'TCU',      name: 'TCU (Telematics)',        rq: '7CA', resp: '7DA', core: true },
    // Extended Smart 453 / Renault Twingo platform ECUs (scannable via `dtc <rq> <resp>`)
    { key: 'ABS',      name: 'ABS / ESP',               rq: '740', resp: '760', core: false },
    { key: 'EPS',      name: 'Power Steering (EPS)',    rq: '742', resp: '762', core: false },
    { key: 'HVAC',     name: 'Climate / HVAC',          rq: '744', resp: '764', core: false },
    { key: 'BCM',      name: 'Body Control (UCH/BCM)',  rq: '745', resp: '765', core: false },
    { key: 'RADAR',    name: 'Front Radar / FCW',       rq: '746', resp: '766', core: false },
    { key: 'SRS',      name: 'Airbag (SRS)',            rq: '752', resp: '772', core: false },
  ];

  const ECU_BY_PAIR = {};
  for (const e of ECUS) {
    ECU_BY_PAIR[`${e.rq}/${e.resp}`] = e;
  }

  // ISO 14229 / SAE J2012-DA Failure Type Byte (FTB) descriptions
  const FTB = {
    '00': 'No sub-type information',
    '01': 'General electrical failure',
    '02': 'General signal failure',
    '04': 'System internal failure',
    '07': 'Mechanical failure',
    '08': 'Bus signal / message failure',
    '09': 'Component failure',
    '11': 'Circuit short to ground',
    '12': 'Circuit short to battery',
    '13': 'Circuit open',
    '14': 'Circuit short to ground or open',
    '15': 'Circuit short to battery or open',
    '16': 'Circuit voltage below threshold',
    '17': 'Circuit voltage above threshold',
    '18': 'Circuit current below threshold',
    '19': 'Circuit current above threshold',
    '1A': 'Circuit resistance below threshold',
    '1B': 'Circuit resistance above threshold',
    '1C': 'Circuit voltage out of range',
    '1D': 'Circuit current out of range',
    '1E': 'Circuit resistance out of range',
    '1F': 'Circuit intermittent',
    '21': 'Signal amplitude < minimum',
    '22': 'Signal amplitude > maximum',
    '23': 'Signal stuck low',
    '24': 'Signal stuck high',
    '25': 'Signal shape / waveform failure',
    '26': 'Signal rate of change below threshold',
    '27': 'Signal rate of change above threshold',
    '28': 'Signal bias level out of range',
    '29': 'Signal invalid',
    '2F': 'Signal erratic',
    '31': 'No signal',
    '36': 'Signal frequency too low',
    '37': 'Signal frequency too high',
    '38': 'Signal frequency incorrect',
    '41': 'General checksum failure',
    '42': 'General memory failure',
    '44': 'Data memory failure',
    '45': 'Program memory failure',
    '46': 'Calibration / parameter memory failure',
    '47': 'Watchdog / safety µC failure',
    '48': 'Supervision software failure',
    '49': 'Internal electronic failure',
    '4B': 'Over temperature',
    '51': 'Not programmed',
    '54': 'Missing calibration',
    '55': 'Not configured',
    '62': 'Signal compare failure',
    '63': 'Circuit / component protection time-out',
    '64': 'Signal plausibility failure',
    '67': 'Signal incorrect after event',
    '68': 'Event information',
    '71': 'Actuator stuck',
    '72': 'Actuator stuck open',
    '73': 'Actuator stuck closed',
    '77': 'Commanded position not reachable',
    '81': 'Invalid serial data received',
    '82': 'Alive / sequence counter incorrect',
    '83': 'Value of signal protection calculation incorrect',
    '84': 'Signal below allowable range',
    '85': 'Signal above allowable range',
    '86': 'Signal invalid',
    '87': 'Missing message',
    '88': 'Bus off',
    '92': 'Performance or incorrect operation',
    '93': 'No operation',
    '94': 'Unexpected operation',
    '95': 'Incorrect assembly',
    '96': 'Component internal failure',
    '97': 'Component or system operation obstructed or blocked',
    '98': 'Component or system over temperature',
  };

  // Common Smart EQ / ED4 / Renault EV & standard SAE J2012 DTC codes
  const CODES = {
    // HV Battery & BMS
    'P0A00': 'Motor Electronics Coolant Temperature Sensor Circuit',
    'P0A09': 'DC/DC Converter Status Circuit Low',
    'P0A0A': 'High Voltage System Interlock Circuit (HVIL)',
    'P0A0B': 'High Voltage System Interlock Circuit Performance',
    'P0A0D': 'High Voltage System Interlock Circuit High',
    'P0A0E': 'High Voltage System Interlock Circuit Intermittent',
    'P0A0F': 'EV Powertrain Failed to Ready',
    'P0A1F': 'Battery Energy Control Module (BMS)',
    'P0A63': 'HV Battery / Drive Motor Inverter Protection Timeout',
    'P0A7F': 'Hybrid / EV Battery Pack Deterioration',
    'P0A80': 'Replace Hybrid / EV Battery Pack',
    'P0A8D': '12V Power Supply System Voltage Low',
    'P0A8E': '12V Power Supply System Voltage High',
    'P0A94': 'DC/DC Converter Performance',
    'P0A95': 'High Voltage Fuse',
    'P0AA1': 'HV Battery Positive Contactor Circuit Stuck Closed',
    'P0AA4': 'HV Battery Negative Contactor Circuit Stuck Closed',
    'P0AA6': 'Hybrid / EV Battery Voltage System Isolation Fault',
    'P0AA7': 'HV Battery Voltage Isolation Sensor Circuit',
    'P0ABB': 'HV Battery Pack Voltage Sense Circuit',
    'P0AC0': 'HV Battery Current Sensor Circuit',
    'P0AFA': 'HV Battery System Voltage Low',
    'P0AFB': 'HV Battery System Voltage High',
    'P0B0D': 'Auxiliary Transmission / Cooling Pump',
    'P0B15': 'HV Battery Voltage Sensor Correlation / Plausibility',
    'P0B24': 'HV Battery Voltage Unstable',
    'P0B44': 'HV Battery Cell Voltage Sense Communication',
    'P0C73': 'Motor Electronics Coolant Pump Control Performance',
    'P0D58': 'Battery Charger Input Voltage Too Low / High',
    'P0D67': 'Battery Charger AC Input Current Sensor',
    'P0E2D': 'Internal BMS HV Battery Monitor Performance',
    // Smart EQ / Renault 22kW OBC & EVC mapped codes
    'P030C': 'OBC (22kW Chameleon) Internal / Charging Protection Timeout',
    'P0621': 'OBC (22kW Chameleon) Control / Pilot / Excitation Signal Low',
    'P0420': 'EVC High-Voltage / Charging System Fault (Renault/Smart)',
    'P0432': 'EVC Interlock / Charging Control Fault (Renault/Smart)',
    'P0465': 'EVC Cooling / Auxiliary Pump or Purge Fault',
    'P0641': 'EVC Sensor Reference Voltage A Circuit Low',
    'P0651': 'EVC Sensor Reference Voltage B Circuit Low',
    'B13F0': 'TCU 12V Power Supply Voltage Low',
    'B2E00': 'TCU Cellular / eCall Modem Status',
    'B2E01': 'TCU Telematics / SIM Configuration Status',
    'U3001': 'Control Module Improper Shutdown / Wakeup Fault',
    'U3003': '12V Battery Voltage Out of Range (Low / High)',
    'P1A10': 'HV Battery Management / Cell Voltage Fault',
    'P1A12': 'HV Battery Isolation / Crash Signal',
    'P1A14': 'HV Battery Contactor Pre-charge Failure',
    'P1A15': 'HV Battery Cell Balancing / Voltage Spread Fault',
    'P1AA0': 'On-Board Charger (OBC) Internal Fault',
    'P1AA1': 'On-Board Charger Mains / Ground Resistance Fault',
    'P1AA2': 'On-Board Charger Pilot / Proximity Signal Fault',
    'P1AA3': 'On-Board Charger Over-Temperature / Cooling Fault',
    'P1B00': 'HV Battery Pack / BMS Fault',
    'P1B01': 'HV Battery Cell Under-Voltage / Deep Discharge',
    'P1B02': 'HV Battery Cell Over-Voltage',
    // General Powertrain / 12V
    'P0560': 'System Voltage Malfunction (12V)',
    'P0562': 'System Voltage Low (12V Battery)',
    'P0563': 'System Voltage High (12V)',
    'P0606': 'Control Module Processor Fault',
    'P068A': 'ECM / EVC Power Relay De-Energized Too Early',
    'P0705': 'Transmission / Drive Selector Range Sensor Circuit',
    'P0850': 'Park / Neutral Switch Input Circuit',
    // Chassis (ABS / ESP / EPS)
    'C0031': 'Left Front Wheel Speed Sensor',
    'C0034': 'Right Front Wheel Speed Sensor',
    'C0037': 'Left Rear Wheel Speed Sensor',
    'C003A': 'Right Rear Wheel Speed Sensor',
    'C0040': 'Brake Pedal Switch Circuit',
    'C0051': 'Steering Wheel Position Sensor',
    'C1100': 'ABS Pump Motor / Power Supply Fault',
    'C1200': 'ABS / ESP Sensor Plausibility Fault',
    'C1600': 'Electric Power Steering (EPS) Fault',
    // Body (BCM / HVAC / SRS / Dash)
    'B0001': 'Driver Frontal Airbag Stage 1 Deployment Control',
    'B0010': 'Passenger Frontal Airbag Stage 1 Deployment Control',
    'B0050': 'Driver Seatbelt Sensor',
    'B1000': 'ECU Electronic / Configuration Fault',
    'B1200': 'Instrument Cluster / Display Control Fault',
    'B1400': 'Climate Control / HVAC Sensor or Actuator Fault',
    'B1480': 'HV PTC Cabin Heater Fault',
    'B1485': 'Electric A/C Compressor Fault',
    // Network / CAN Communication (U-codes)
    'U0001': 'High Speed CAN Communication Bus',
    'U0073': 'Control Module Communication Bus Off',
    'U0100': 'Lost Communication with EVC / Powertrain Control Module',
    'U0111': 'Lost Communication with Battery Energy Control Module (BMS)',
    'U0121': 'Lost Communication with ABS / ESP Control Module',
    'U0131': 'Lost Communication with Power Steering Control Module (EPS)',
    'U0140': 'Lost Communication with Body Control Module (BCM/UCH)',
    'U0151': 'Lost Communication with Airbag / Restraints Control Module (SRS)',
    'U0155': 'Lost Communication with Instrument Panel Cluster (DASH)',
    'U0164': 'Lost Communication with HVAC Control Module',
    'U0198': 'Lost Communication with Telematics Control Module (TCU)',
    'U0293': 'Lost Communication with Hybrid / EV Powertrain Control Module',
    'U0298': 'Lost Communication with DC/DC Converter Control Module',
    'U029A': 'Lost Communication with Hybrid Battery Pack Sensor Module',
    'U0401': 'Invalid Data Received from EVC / Powertrain Control Module',
    'U0415': 'Invalid Data Received from ABS / ESP Control Module',
    'U0422': 'Invalid Data Received from Body Control Module (BCM)',
    'U1000': 'CAN Communication Fault (Renault/Smart Platform)',
    'U1100': 'CAN Network Missing Message',
    'U1111': 'Lost Communication with BMS / HV Charger',
  };

  // UDS Negative Response Code descriptions
  const NRC = {
    '11': 'Service not supported by this ECU',
    '12': 'Sub-function not supported',
    '13': 'Incorrect message length',
    '22': 'Conditions not correct (try ignition ON)',
    '31': 'Request out of range',
    '33': 'Security access required',
    '7F': 'Service not supported in active session',
  };

  function decodeStatusByte(hex) {
    const val = parseInt(hex, 16);
    if (Number.isNaN(val)) return { raw: hex, flags: [], severity: 'stored' };
    const flags = [];
    if (val & 0x01) flags.push({ label: 'Active', cls: 'active' });
    if (val & 0x80) flags.push({ label: 'MIL / Warning', cls: 'mil' });
    if (val & 0x08) flags.push({ label: 'Confirmed', cls: 'confirmed' });
    if (val & 0x04) flags.push({ label: 'Pending', cls: 'pending' });
    if (val & 0x02) flags.push({ label: 'This Cycle', cls: 'cycle' });
    if (!(val & 0x01) && (val & 0x20)) flags.push({ label: 'Stored (Historic)', cls: 'stored' });
    if (flags.length === 0) flags.push({ label: 'Stored', cls: 'stored' });

    const severity = (val & 0x01) || (val & 0x80) ? 'active'
      : (val & 0x08) ? 'confirmed'
      : (val & 0x04) ? 'pending'
      : (val & 0x20) ? 'stored' : 'untested';
    if (severity === 'untested') {
      flags.length = 0;
      flags.push({ label: 'Untested Slot (Not a Fault)', cls: 'muted' });
    }
    return { raw: hex.toUpperCase(), val, flags, severity };
  }

  function describeDTC(code, ftb) {
    const base = code.toUpperCase();
    let title = CODES[base];
    if (!title) {
      const cat = {
        P: 'Powertrain / HV System',
        C: 'Chassis (ABS / ESP / Steering)',
        B: 'Body (Cabin / HVAC / Airbag)',
        U: 'Network / CAN Communication',
      }[base[0]] || 'Diagnostic';
      const scope = base[1] === '0' ? 'Standard' : 'Manufacturer-Specific (Smart/Renault)';
      title = `${scope} ${cat} Fault (${base})`;
    }
    const ftbDesc = ftb ? (FTB[ftb.toUpperCase()] || `Sub-type 0x${ftb.toUpperCase()}`) : null;
    return { title, ftbDesc };
  }

  return { ECUS, ECU_BY_PAIR, FTB, CODES, NRC, decodeStatusByte, describeDTC };
})();
