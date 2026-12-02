# 🌱 IoT Smart Farm & Virtual ESP32 (RPG Pixel Edition)

A retro RPG-themed web application that simulates an **ESP32 IoT Smart Farm** connected directly to a **Supabase (PostgreSQL)** backend via REST API. Designed for database design and IoT telemetry testing without requiring physical hardware.

🔗 **Live Demo:** `https://<your-username>.github.io/<your-repo-name>/`

---

## ✨ Key Features

- **RPG HUD & 9-Slice Pixel UI:** Styled with a pixel-art farm theme using `Press Start 2P` (for English/numbers) and `Chakra Petch` (for Thai text), featuring a pixel farmer avatar and HP/MP/EXP-style status bars for connection status, greenhouse count, and device count.
- **Master Data Management (`greenhouses` & `devices`):**
  - Create and manage greenhouses (`greenhouse_name`, `crop_type`, `area_sqm`, `status`).
  - Register sensors and actuators linked to specific greenhouses via Foreign Key (`greenhouse_id`).
- **Virtual ESP32 Sensor Telemetry (`sensor_logs`):**
  - Automatically filters available sensors based on the selected greenhouse.
  - Interactive sliders to simulate **Temperature (°C)**, **Humidity (%)**, **LDR Light (0–4095)**, and **VR Potentiometer (0–4095)**.
  - Includes a **Randomize** button and an **Auto-Send (5s)** toggle for continuous `INSERT` testing.
- **Actuator Control Panel (`actuator_logs`):**
  - Toggle actuator state (`0 = OFF`, `1 = ON`), adjust **PWM brightness (0–255)** with a live LED preview, and switch between `MANUAL` and `AUTO` control modes.
- **Live Database Monitoring (`SELECT`):**
  - Displays the latest 10 records from both `sensor_logs` and `actuator_logs` in real time.
- **Quest Log / Network Traffic Inspector:**
  - Built-in terminal logging HTTP `POST` / `GET` requests, status codes, and JSON payloads between the frontend and Supabase.
- **8-Bit Retro Sound Effects (Web Audio API):**
  - Synthesized 8-bit click, success, and error sounds with a mute/unmute toggle in the top HUD.

---

## 🗄️ Database Schema (4 Relational Tables)

This project uses 4 relational tables in **Supabase (PostgreSQL)**:

1. **`greenhouses`** (`greenhouse_id` PK) — Stores greenhouse details, crop type, area, and status.
2. **`devices`** (`device_id` PK, `greenhouse_id` FK) — Registers `sensor` and `actuator` devices per greenhouse (`1:N`).
3. **`sensor_logs`** (`log_id` PK, `device_id` FK) — Records telemetry readings (`temperature`, `humidity`, `ldr_value`, `vr_value`, `recorded_at`).
4. **`actuator_logs`** (`actuator_log_id` PK, `device_id` FK) — Records control commands (`status`, `pwm_level`, `control_mode`, `changed_at`).

---

## 🛠️ Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript
- **Fonts:** Google Fonts (`Press Start 2P`, `Chakra Petch`)
- **Backend / BaaS:** Supabase (`@supabase/supabase-js@2`)
- **Audio:** Web Audio API (8-bit synthesized SFX)
- **Hosting:** GitHub Pages

---

## 🚀 Setup & Deployment

### 1. Configure Supabase Credentials
Open `app.js` and replace the placeholder values with your Supabase **Project URL** and **Anon (Public) Key**:

```javascript
const SUPABASE_URL = "https://YOUR_PROJECT_ID.supabase.co";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";
