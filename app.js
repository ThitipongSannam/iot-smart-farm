// =========================================================
// IoT Smart Farm & Virtual ESP32 (Direct Supabase + 8-Bit SFX)
// =========================================================

// 1. ใส่ Project URL และ Anon Key ของคุณที่นี่เพื่อเชื่อมต่อโดยตรง
const SUPABASE_URL = "https://ufvnpuuhjzhnrzcxpert.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_j1uEAc7_dFWATuDqveAj2w_iHQTcVfG";

let supabaseClient = null;
let selectedActuatorStatus = 0; // 0 = OFF, 1 = ON
let autoSendTimer = null;
let cachedDevices = []; // เก็บรายการอุปกรณ์ทั้งหมดไว้ใช้กรองตามโรงเรือน

// =========================================================
// 8-Bit Retro Sound Effects (Web Audio API)
// =========================================================
let audioCtx = null;
let isSoundEnabled = true;

function getAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function playTone(freq, duration, type = "square", startOffset = 0, volume = 0.08) {
  if (!isSoundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const now = ctx.currentTime + startOffset;

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration);
}

function playClickSound() {
  playTone(720, 0.055, "square", 0, 0.06);
}

function playSuccessSound() {
  playTone(987.77, 0.08, "square", 0, 0.08);
  playTone(1318.51, 0.18, "square", 0.08, 0.08);
}

function playErrorSound() {
  playTone(180, 0.12, "sawtooth", 0, 0.09);
  playTone(135, 0.18, "sawtooth", 0.14, 0.09);
}

// =========================================================
// Utility: Quest Log / System Terminal
// =========================================================
function addNetworkLog(method, endpoint, statusCode, payloadObj) {
  const box = document.getElementById("networkLogBox");
  const entry = document.createElement("div");
  const isOk = statusCode >= 200 && statusCode < 300;
  entry.className = isOk ? "log-entry" : "log-entry log-err";

  const timeStr = new Date().toLocaleTimeString("th-TH", { hour12: false });

  const line1 = document.createElement("div");
  const spanTime = document.createElement("span");
  spanTime.className = "log-time";
  spanTime.textContent = `[${timeStr}] `;

  const spanMethod = document.createElement("span");
  spanMethod.className = "log-method";
  spanMethod.textContent = `${method} ${endpoint} `;

  const spanStatus = document.createElement("span");
  spanStatus.className = isOk ? "log-status-ok" : "log-status-err";
  spanStatus.textContent = `→ ${statusCode}`;

  line1.append(spanTime, spanMethod, spanStatus);

  const line2 = document.createElement("div");
  line2.textContent = `Payload / Response: ${JSON.stringify(payloadObj)}`;

  entry.append(line1, line2);
  box.prepend(entry);
}

function updateHudStatus(state, labelText) {
  const textEl = document.getElementById("connStatusText");
  const fillEl = document.getElementById("connBarFill");
  textEl.textContent = labelText;

  if (state === "live") {
    fillEl.className = "stat-fill fill-live";
    fillEl.style.width = "100%";
  } else if (state === "err") {
    fillEl.className = "stat-fill fill-err";
    fillEl.style.width = "25%";
  } else {
    fillEl.className = "stat-fill fill-wait";
    fillEl.style.width = "50%";
  }
}

// =========================================================
// Direct Connection to Supabase
// =========================================================
async function initSupabaseDirect() {
  if (!SUPABASE_URL || SUPABASE_URL.includes("YOUR_PROJECT_ID") || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")) {
    updateHudStatus("err", "NO API KEY");
    addNetworkLog("INIT", "/rest/v1/greenhouses", 401, {
      error: "กรุณาใส่ SUPABASE_URL และ SUPABASE_ANON_KEY ของคุณในไฟล์ app.js"
    });
    return;
  }

  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data, error } = await supabaseClient.from("greenhouses").select("*").limit(1);
    if (error) throw error;

    updateHudStatus("live", "ONLINE");
    addNetworkLog("GET", "/rest/v1/greenhouses?select=*&limit=1", 200, { connected: true, sampleCount: data.length });
    await refreshAllData();
  } catch (err) {
    supabaseClient = null;
    updateHudStatus("err", "OFFLINE");
    addNetworkLog("GET", "/rest/v1/greenhouses", 400, { error: err.message });
  }
}

// =========================================================
// Fetch & Render Master Data + Logs
// =========================================================
async function refreshAllData() {
  if (!supabaseClient) return;

  const [ghRes, devRes, senRes, actRes] = await Promise.all([
    supabaseClient.from("greenhouses").select("*").order("greenhouse_id", { ascending: true }),
    supabaseClient.from("devices").select("*").order("device_id", { ascending: true }),
    supabaseClient.from("sensor_logs").select("*").order("recorded_at", { ascending: false }).limit(10),
    supabaseClient.from("actuator_logs").select("*").order("changed_at", { ascending: false }).limit(10)
  ]);

  if (ghRes.error || devRes.error || senRes.error || actRes.error) {
    const errMsg = (ghRes.error || devRes.error || senRes.error || actRes.error).message;
    playErrorSound();
    addNetworkLog("GET", "/rest/v1/*", 400, { error: errMsg });
    return;
  }

  const greenhouses = ghRes.data;
  const devices = devRes.data;
  const sensorLogs = senRes.data;
  const actuatorLogs = actRes.data;

  cachedDevices = devices;

  document.getElementById("ghCountText").textContent = `${greenhouses.length} แห่ง`;
  document.getElementById("ghBarFill").style.width = `${Math.min(100, Math.max(15, greenhouses.length * 25))}%`;
  document.getElementById("devCountText").textContent = `${devices.length} ตัว`;
  document.getElementById("devBarFill").style.width = `${Math.min(100, Math.max(15, devices.length * 15))}%`;

  addNetworkLog("GET", "/rest/v1/sensor_logs?select=*&limit=10", 200, {
    greenhouses: greenhouses.length,
    devices: devices.length,
    sensorRows: sensorLogs.length,
    actuatorRows: actuatorLogs.length
  });

  populateDropdowns(greenhouses, devices);
  renderDeviceChips(devices);
  renderSensorLogsTable(sensorLogs, devices);
  renderActuatorLogsTable(actuatorLogs, devices);
}

function filterTelemetrySensors() {
  const teleGhSelect = document.getElementById("telemetryGhSelect");
  const teleDevSelect = document.getElementById("telemetryDeviceSelect");
  const selectedGhId = parseInt(teleGhSelect.value, 10);

  const filteredSensors = cachedDevices.filter(
    (d) => d.device_type === "sensor" && d.greenhouse_id === selectedGhId
  );

  teleDevSelect.innerHTML = "";

  if (filteredSensors.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "-- ยังไม่มีเซนเซอร์ในโรงเรือนนี้ --";
    teleDevSelect.appendChild(opt);
    return;
  }

  filteredSensors.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d.device_id;
    opt.textContent = `#${d.device_id} ${d.device_name} (${d.gpio_pin})`;
    teleDevSelect.appendChild(opt);
  });
}

function populateDropdowns(greenhouses, devices) {
  const devGhSelect = document.getElementById("devGreenhouseSelect");
  const teleGhSelect = document.getElementById("telemetryGhSelect");
  const actDevSelect = document.getElementById("actuatorDeviceSelect");

  const prevDevGh = devGhSelect.value;
  const prevTeleGh = teleGhSelect.value;

  devGhSelect.innerHTML = "";
  teleGhSelect.innerHTML = "";

  greenhouses.forEach((gh) => {
    const opt1 = document.createElement("option");
    opt1.value = gh.greenhouse_id;
    opt1.textContent = `#${gh.greenhouse_id} ${gh.greenhouse_name} (${gh.crop_type})`;
    devGhSelect.appendChild(opt1);

    const opt2 = opt1.cloneNode(true);
    teleGhSelect.appendChild(opt2);
  });

  if (prevDevGh) devGhSelect.value = prevDevGh;
  if (prevTeleGh) teleGhSelect.value = prevTeleGh;

  filterTelemetrySensors();

  const actuators = devices.filter((d) => d.device_type === "actuator");
  actDevSelect.innerHTML = "";
  actuators.forEach((d) => {
    const opt = document.createElement("option");
    opt.value = d.device_id;
    opt.textContent = `#${d.device_id} ${d.device_name} (${d.gpio_pin}) • GH#${d.greenhouse_id}`;
    actDevSelect.appendChild(opt);
  });
}

function renderDeviceChips(devices) {
  const container = document.getElementById("deviceChipsContainer");
  container.innerHTML = "";
  devices.forEach((d) => {
    const chip = document.createElement("span");
    chip.className = "device-chip";
    chip.textContent = `#${d.device_id} ${d.device_name} (${d.gpio_pin}) • GH#${d.greenhouse_id}`;
    container.appendChild(chip);
  });
}

function renderSensorLogsTable(logs, devices) {
  const tbody = document.getElementById("sensorLogsBody");
  tbody.innerHTML = "";
  document.getElementById("sensorRowCount").textContent = `${logs.length} rows`;

  const devMap = new Map(devices.map((d) => [d.device_id, d.device_name]));

  logs.forEach((row) => {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = `#${row.log_id}`;

    const tdDev = document.createElement("td");
    tdDev.textContent = `${devMap.get(row.device_id) || "Device"} (#${row.device_id})`;

    const tdTemp = document.createElement("td");
    tdTemp.textContent = row.temperature !== null ? `${row.temperature} °C` : "-";

    const tdHumid = document.createElement("td");
    tdHumid.textContent = row.humidity !== null ? `${row.humidity} %` : "-";

    const tdAdc = document.createElement("td");
    tdAdc.textContent = `${row.ldr_value ?? "-"} / ${row.vr_value ?? "-"}`;

    const tdTime = document.createElement("td");
    tdTime.textContent = new Date(row.recorded_at).toLocaleTimeString("th-TH", { hour12: false });

    tr.append(tdId, tdDev, tdTemp, tdHumid, tdAdc, tdTime);
    tbody.appendChild(tr);
  });
}

function renderActuatorLogsTable(logs, devices) {
  const tbody = document.getElementById("actuatorLogsBody");
  tbody.innerHTML = "";
  document.getElementById("actuatorRowCount").textContent = `${logs.length} rows`;

  const devMap = new Map(devices.map((d) => [d.device_id, d.device_name]));

  logs.forEach((row) => {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = `#${row.actuator_log_id}`;

    const tdDev = document.createElement("td");
    tdDev.textContent = `${devMap.get(row.device_id) || "Actuator"} (#${row.device_id})`;

    const tdStatus = document.createElement("td");
    const pill = document.createElement("span");
    pill.className = row.status === 1 ? "state-pill-on" : "state-pill-off";
    pill.textContent = row.status === 1 ? "1 • ON" : "0 • OFF";
    tdStatus.appendChild(pill);

    const tdPwm = document.createElement("td");
    tdPwm.textContent = row.pwm_level ?? "-";

    const tdMode = document.createElement("td");
    tdMode.textContent = row.control_mode;

    const tdTime = document.createElement("td");
    tdTime.textContent = new Date(row.changed_at).toLocaleTimeString("th-TH", { hour12: false });

    tr.append(tdId, tdDev, tdStatus, tdPwm, tdMode, tdTime);
    tbody.appendChild(tr);
  });
}

// =========================================================
// Insert Operations (POST / INSERT)
// =========================================================
async function handleAddGreenhouse(e) {
  e.preventDefault();
  if (!supabaseClient) {
    playErrorSound();
    return alert("ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณาตรวจสอบ Key ใน app.js");
  }

  const ghName = document.getElementById("ghName").value.trim();
  const ghCrop = document.getElementById("ghCrop").value.trim();
  if (!ghName || !ghCrop) {
    playErrorSound();
    return alert("กรุณากรอกชื่อโรงเรือนและชนิดพืชให้ครบถ้วน");
  }

  const payload = {
    greenhouse_name: ghName,
    crop_type: ghCrop,
    area_sqm: parseFloat(document.getElementById("ghArea").value) || null,
    status: document.getElementById("ghStatus").value
  };

  const { error } = await supabaseClient.from("greenhouses").insert([payload]);
  if (error) {
    playErrorSound();
    addNetworkLog("POST", "/rest/v1/greenhouses", 400, { error: error.message });
    return alert(`เกิดข้อผิดพลาด: ${error.message}`);
  }

  playSuccessSound();
  addNetworkLog("POST", "/rest/v1/greenhouses", 201, payload);
  document.getElementById("greenhouseForm").reset();
  document.getElementById("ghArea").value = 100;
  await refreshAllData();
}

async function handleAddDevice(e) {
  e.preventDefault();
  if (!supabaseClient) {
    playErrorSound();
    return alert("ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณาตรวจสอบ Key ใน app.js");
  }

  const greenhouseId = parseInt(document.getElementById("devGreenhouseSelect").value, 10);
  const devName = document.getElementById("devName").value.trim();
  const devGpio = document.getElementById("devGpio").value.trim();

  if (!greenhouseId || !devName || !devGpio) {
    playErrorSound();
    return alert("กรุณาเลือกโรงเรือนและกรอกข้อมูลอุปกรณ์ให้ครบถ้วน");
  }

  const payload = {
    greenhouse_id: greenhouseId,
    device_name: devName,
    device_type: document.getElementById("devType").value,
    gpio_pin: devGpio,
    installed_date: new Date().toISOString().split("T")[0]
  };

  const { error } = await supabaseClient.from("devices").insert([payload]);
  if (error) {
    playErrorSound();
    addNetworkLog("POST", "/rest/v1/devices", 400, { error: error.message });
    return alert(`เกิดข้อผิดพลาด: ${error.message}`);
  }

  playSuccessSound();
  addNetworkLog("POST", "/rest/v1/devices", 201, payload);
  document.getElementById("deviceForm").reset();
  await refreshAllData();
}

async function sendSensorData() {
  if (!supabaseClient) {
    playErrorSound();
    return alert("ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณาตรวจสอบ Key ใน app.js");
  }

  const deviceId = parseInt(document.getElementById("telemetryDeviceSelect").value, 10);
  if (!deviceId) {
    playErrorSound();
    return alert("กรุณาเพิ่มอุปกรณ์ประเภท sensor ในโรงเรือนนี้ก่อนส่งค่า");
  }

  const payload = {
    device_id: deviceId,
    temperature: parseFloat(document.getElementById("tempSlider").value),
    humidity: parseFloat(document.getElementById("humidSlider").value),
    ldr_value: parseInt(document.getElementById("ldrSlider").value, 10),
    vr_value: parseInt(document.getElementById("vrSlider").value, 10)
  };

  const { error } = await supabaseClient.from("sensor_logs").insert([payload]);
  if (error) {
    playErrorSound();
    addNetworkLog("POST", "/rest/v1/sensor_logs", 400, { error: error.message });
    return alert(`เกิดข้อผิดพลาด: ${error.message}`);
  }

  playSuccessSound();
  addNetworkLog("POST", "/rest/v1/sensor_logs", 201, payload);
  await refreshAllData();
}

async function handleSendActuator(e) {
  e.preventDefault();
  if (!supabaseClient) {
    playErrorSound();
    return alert("ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณาตรวจสอบ Key ใน app.js");
  }

  const deviceId = parseInt(document.getElementById("actuatorDeviceSelect").value, 10);
  if (!deviceId) {
    playErrorSound();
    return alert("กรุณาเพิ่มอุปกรณ์ประเภท actuator ก่อนสั่งงาน");
  }

  const modeRadio = document.querySelector('input[name="controlMode"]:checked');
  const payload = {
    device_id: deviceId,
    status: selectedActuatorStatus,
    pwm_level: parseInt(document.getElementById("pwmSlider").value, 10),
    control_mode: modeRadio ? modeRadio.value : "MANUAL"
  };

  const { error } = await supabaseClient.from("actuator_logs").insert([payload]);
  if (error) {
    playErrorSound();
    addNetworkLog("POST", "/rest/v1/actuator_logs", 400, { error: error.message });
    return alert(`เกิดข้อผิดพลาด: ${error.message}`);
  }

  playSuccessSound();
  addNetworkLog("POST", "/rest/v1/actuator_logs", 201, payload);
  await refreshAllData();
}

// =========================================================
// UI Sliders, Sound Toggle & Event Listeners
// =========================================================
function setupSlidersAndEvents() {
  const tempSlider = document.getElementById("tempSlider");
  const humidSlider = document.getElementById("humidSlider");
  const ldrSlider = document.getElementById("ldrSlider");
  const vrSlider = document.getElementById("vrSlider");
  const pwmSlider = document.getElementById("pwmSlider");

  const updateBadges = () => {
    document.getElementById("tempValBadge").textContent = `${parseFloat(tempSlider.value).toFixed(1)} °C`;
    document.getElementById("humidValBadge").textContent = `${parseFloat(humidSlider.value).toFixed(1)} %`;
    document.getElementById("ldrValBadge").textContent = ldrSlider.value;
    document.getElementById("vrValBadge").textContent = vrSlider.value;

    const pwm = parseInt(pwmSlider.value, 10);
    const pct = Math.round((pwm / 255) * 100);
    document.getElementById("pwmValBadge").textContent = `${pwm} / 255`;
    document.getElementById("ledPercentText").textContent = `ความสว่างหลอดไฟจำลอง: ${pct}%`;
    const bulb = document.getElementById("ledBulbIcon");
    bulb.style.backgroundColor = pwm > 0 ? `rgba(250, 204, 21, ${0.25 + (pwm / 255) * 0.75})` : "#475569";
  };

  [tempSlider, humidSlider, ldrSlider, vrSlider, pwmSlider].forEach((el) => {
    el.addEventListener("input", updateBadges);
    el.addEventListener("change", playClickSound);
  });
  updateBadges();

  document.getElementById("telemetryGhSelect").addEventListener("change", () => {
    playClickSound();
    filterTelemetrySensors();
  });

  const btnSound = document.getElementById("btnSoundToggle");
  btnSound.addEventListener("click", () => {
    isSoundEnabled = !isSoundEnabled;
    btnSound.textContent = isSoundEnabled ? "🔊 SFX: ON" : "🔇 SFX: OFF";
    btnSound.classList.toggle("muted", !isSoundEnabled);
    if (isSoundEnabled) playClickSound();
  });

  document.querySelectorAll(".nav-sfx, select, input[type='radio']").forEach((el) => {
    el.addEventListener("click", playClickSound);
  });

  document.getElementById("btnRandomSensor").addEventListener("click", () => {
    playClickSound();
    tempSlider.value = (20 + Math.random() * 18).toFixed(1);
    humidSlider.value = (40 + Math.random() * 45).toFixed(1);
    ldrSlider.value = Math.floor(Math.random() * 4096);
    vrSlider.value = Math.floor(Math.random() * 4096);
    updateBadges();
  });

  const btnOff = document.getElementById("btnStateOff");
  const btnOn = document.getElementById("btnStateOn");
  btnOff.addEventListener("click", () => {
    playClickSound();
    selectedActuatorStatus = 0;
    btnOff.className = "pixel-btn btn-danger active-state";
    btnOn.className = "pixel-btn btn-secondary";
  });
  btnOn.addEventListener("click", () => {
    playClickSound();
    selectedActuatorStatus = 1;
    btnOn.className = "pixel-btn btn-grass active-state";
    btnOff.className = "pixel-btn btn-secondary";
  });

  document.getElementById("autoSendCheck").addEventListener("change", (e) => {
    playClickSound();
    if (e.target.checked) {
      if (!supabaseClient) {
        e.target.checked = false;
        playErrorSound();
        return alert("ไม่สามารถเชื่อมต่อ Supabase ได้ กรุณาตรวจสอบ Key ใน app.js");
      }
      autoSendTimer = setInterval(sendSensorData, 5000);
    } else {
      clearInterval(autoSendTimer);
      autoSendTimer = null;
    }
  });

  document.getElementById("greenhouseForm").addEventListener("submit", handleAddGreenhouse);
  document.getElementById("deviceForm").addEventListener("submit", handleAddDevice);
  document.getElementById("sensorForm").addEventListener("submit", (e) => {
    e.preventDefault();
    sendSensorData();
  });
  document.getElementById("actuatorForm").addEventListener("submit", handleSendActuator);
  document.getElementById("btnRefreshLogs").addEventListener("click", () => {
    playClickSound();
    refreshAllData();
  });
  document.getElementById("btnClearTerminal").addEventListener("click", () => {
    playClickSound();
    document.getElementById("networkLogBox").innerHTML = "";
  });
}

// =========================================================
// Initialize on Page Load
// =========================================================
document.addEventListener("DOMContentLoaded", () => {
  setupSlidersAndEvents();
  initSupabaseDirect();
});