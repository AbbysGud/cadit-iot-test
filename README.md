# IoT Application Engineer Technical Test – Ariq Bagus Sugiharto

## 📘 Overview
This project implements two major analytics modules for a smart-manufacturing IoT system:

1. **Question 1 – Downtime Aggregation**  
   Combines automatic and manual machine-status logs to compute total downtime and number of occurrences per equipment, day, and reason.

2. **Question 3 – OEE Calculation**  
   Calculates the **Overall Equipment Effectiveness (OEE)** per equipment/day using the standard formula:  
   \[
   OEE = A \times P \times Q
   \]
   where:  
   - **A (Availability)** is derived from merged status logs  
   - **P (Performance)** and **Q (Quality)** are derived from production data  

Both modules include full CLI and REST API support with consistent results across both modes.

---

## 🚀 Features
- ✅ Merge automatic + manual machine logs (manual override priority)  
- ✅ Split intervals crossing midnight for daily accuracy  
- ✅ Downtime aggregation by **day**, **reason**, or **day-reason**  
- ✅ Full **OEE (A, P, Q)** calculation per equipment/day  
- ✅ CLI and REST API access with identical results  
- ✅ Flexible filters: `equipments`, `dateRange`, `groupBy`, `avgDays`  
- ✅ Plant-level and overall OEE averaging  

---

## 🗂 Project Structure
```
src/
│
├─ api/
│  ├─ controllers/
│  │   ├─ downtime.controller.js
│  │   └─ oee.controller.js
│  ├─ routes.js
│  └─ server.js
│
├─ utils/
│  ├─ mergeUtils.js
│  └─ timeUtils.js
│
├─ downtimeAggregation.js
├─ availabilityFromStatus.js
├─ prepareProductionWindows.js
├─ dailyMetrics.js
└─ oeeCalculation.js
```

---

## ⚙️ Installation & Setup
```bash
# 1. Install dependencies
npm install

# 2. Run REST API server (default PORT: 3000)
npm run start
# or development mode with live reload
npm run dev

# 3. Run CLI programs
npm run cli:down    # Downtime Aggregation
npm run cli:oee     # OEE Calculation
```

---

## 🧭 Question 1 – Downtime Aggregation

### 🔍 Functionality
- Loads **status.json** (automatic) and **manual_status.json** (manual)  
- Normalizes and merges logs (manual overrides automatic)  
- Splits intervals crossing midnight  
- Aggregates total downtime minutes and occurrences per equipment/day/reason  
- Supports query filters:
  - `equipments`
  - `dateRange`
  - `groupBy` (`day`, `reason`, `day-reason`)

---

### 🖥 CLI Usage
```bash
npm run cli:down
```

**Example Output**
```
=== DAILY DOWNTIME SUMMARY ===
Equipment  Date        Reason                        Total(min)  Occurrences
---------------------------------------------------------------------------
1          2024-12-01  Status Down                      259.3     2
1          2024-12-01  Machine Calibration Drift          29.0     1
1          2024-12-01  Material Quality Discrepancy      119.3     1
...
```

---

### 🌐 REST API
```
GET /api/v1/downtime/aggregate
```

**Example Request**
```
GET /api/v1/downtime/aggregate?equipments=1,3&dateRange=2024-12-01:2024-12-07&groupBy=day-reason
```

**Example Response**
```json
{
  "meta": {
    "filters": {
      "equipments": [1, 3],
      "dateRange": {"from": "2024-12-01", "to": "2024-12-07"},
      "groupBy": "day-reason"
    },
    "totalMergedIntervals": 2477,
    "totalRows": 40
  },
  "data": [
    {
      "equipment_id": 1,
      "date": "2024-12-01",
      "reason": "Status Down",
      "total_minutes": 259.3,
      "occurrences": 2
    },
    {
      "equipment_id": 1,
      "date": "2024-12-01",
      "reason": "Machine Calibration Drift",
      "total_minutes": 29,
      "occurrences": 1
    }
  ]
}
```

---

## ⚙️ Question 3 – OEE Calculation

### 🔍 Functionality
- Computes **Availability (A)** from automatic status logs  
- Derives **Performance (P)** and **Quality (Q)** from production windows  
- Calculates **OEE = A × P × Q**  
- Supports:
  - Per-equipment daily OEE
  - Plant-level daily averages
  - Overall multi-day/multi-equipment averages  

---

### 🖥 CLI Usage
```bash
# Daily OEE summary
node src/oeeCalculation.js

# Average across multiple days
node src/oeeCalculation.js --avg-days=2024-12-01:2024-12-07

# Selected equipment average
node src/oeeCalculation.js --avg-days=2024-12-01:2024-12-07 --equipments=1,3

# Plant-level average per day
node src/oeeCalculation.js --plant-daily --avg-days=2024-12-01:2024-12-07

# Overall average (multi-day + multi-equipment)
node src/oeeCalculation.js --overall --avg-days=2024-12-01:2024-12-07 --equipments=1,2,3,4
```

**Example Output**
```
=== DAILY OEE SUMMARY ===
Equipment  Date        A      P      Q      OEE    Category
------------------------------------------------------------
1          2024-12-01 0.86   0.91   0.98   0.77   Good
1          2024-12-02 0.83   0.88   0.97   0.71   Fair
...
```

---

### 🌐 REST API
```
GET /api/v1/oee/daily
GET /api/v1/oee/plant-daily
GET /api/v1/oee/overall
```

**Example Requests**
```bash
GET /api/v1/oee/daily?equipments=1,3&dateRange=2024-12-01:2024-12-07
GET /api/v1/oee/plant-daily?dateRange=2024-12-01:2024-12-07
GET /api/v1/oee/overall?avgDays=2024-12-01:2024-12-07&equipments=1,2,3,4
```

**Example Response**
```json
{
  "meta": {
    "filters": {
      "equipments": [1, 3],
      "dateRange": {"from": "2024-12-01", "to": "2024-12-07"}
    },
    "rowCount": 14
  },
  "rows": [
    {
      "equipment_id": 1,
      "date": "2024-12-01",
      "A": 0.86,
      "P": 0.91,
      "Q": 0.98,
      "OEE": 0.77
    }
  ]
}
```

---

## 🧮 Core Algorithms
- **Manual Override Priority** – manual logs always supersede automatic ones  
- **Midnight Split** – intervals spanning midnight are divided per calendar day  
- **Aggregation Modes** – `day`, `reason`, `day-reason`

### OEE Classification
| Category | OEE Range |
|-----------|-----------|
| 🟩 Excellent | 0.85 < OEE ≤ 1 |
| 🟨 Recommended | 0.75 < OEE ≤ 0.85 |
| 🟧 Good | 0.6 < OEE ≤ 0.75 |
| 🟥 Minimum | 0.5 < OEE ≤ 0.6 |
| ⛔ Bad | 0 ≤ OEE ≤ 0.5 |

---

## ✅ Verification
- CLI and API produce identical results  
- Manual entries correctly override automatic logs  
- Cross-midnight intervals split accurately  
- Plant-daily and overall averages computed correctly  
- Total merged intervals verified (**2477**)  

---

## 🧰 Technologies
| Layer | Technology |
|--------|-------------|
| Backend Framework | **Node.js (Express 5)** |
| CLI Interface | **Native Node.js** |
| Logging | **Morgan** |
| CORS Handling | **CORS Middleware** |
| Data Format | **JSON** |
| Package Scripts | `cli:down`, `cli:oee`, `start`, `dev` |

---

## 👨‍💻 Author
**Ariq Bagus Sugiharto**  
Department of Informatics – Institut Teknologi Nasional Bandung  
📧 ariqbaguss@gmail.com  
🎓 Final-Year Student | IoT & Machine Learning Integration Research
