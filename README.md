# TriVision Object Detector

A full-stack Node.js and browser-accelerated multi-model object detection web application integrating three custom-trained **YOLO11n** ONNX models (**Daisy**, **Pebble Stone**, and **Shell**) with **ONNX Runtime Web** and **Supabase PostgreSQL**.

* **Live Deployment:** https://vercel.app
* **GitHub Repository:** https://github.com

---

## Integrated Detection Models

| Model | ONNX Artifact | Class ID & Label | Input Resolution | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **M1 — Daisy Detector** | `public/models/daisy.onnx` | `0: daisy` | `320 × 320` RGB | Detects and counts daisy flowers in botanical and garden imagery. |
| **M2 — Pebble Stone Detector** | `public/models/pebble-stone.onnx` | `0: Stone` | `320 × 320` RGB | Identifies and counts individual pebble stones on surface photos. |
| **M3 — Shell Detector** | `public/models/shell.onnx` | `0: shell` | `320 × 320` RGB | Detects and counts seashells in multi-specimen marine sorting photos. |

---

## Project Structure

```text
site/
├── api/                  # Node.js serverless API endpoints (Vercel & local)
│   ├── _supabase.js      # Supabase client initialization
│   ├── auth.js           # User registration, login & JWT verification
│   ├── feedback.js       # Incorrect detection feedback persistence
│   ├── history.js        # Detection run logging & retrieval
│   ├── models.js         # Serves model metadata from models.json
│   └── users.js          # Admin-only user listing, role updates & deletion
├── public/               # Static frontend assets & browser inference runtime
│   ├── models/           # Exported static YOLO11n ONNX model files (.onnx)
│   ├── vendor/           # ONNX Runtime Web WASM binaries & JS bundle
│   ├── app.js            # Frontend UI controller, webcam loop & API client
│   ├── detector.js       # ONNX Runtime Web preprocessing, inference & NMS
│   ├── index.html        # Responsive multi-tab single-page interface
│   └── style.css         # Responsive desktop & mobile stylesheet
├── .env.example          # Environment variable template (no real secrets)
├── .gitignore            # Excludes .env, node_modules/, and .vercel/
├── local.cjs             # Local Node.js HTTP server for development
├── models.json           # Model registry mapping IDs, files, sizes & labels
├── package.json          # Node.js dependencies and npm start script
└── vercel.json           # Vercel routing and static output configuration
```

---

## Prerequisites

* **Node.js:** v20.x or v24.x (with `npm`)
* **Database:** A [Supabase](https://supabase.com) project with `public.users`, `public.detection_logs`, and `public.feedback` tables configured.

---

## Local Setup & Execution Instructions

### 1. Clone the Repository
```bash
git clone https://github.com
cd trivision-object-detector
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
1. Copy `.env.example` to a new file named `.env` in the project root:
   ```bash
   copy .env.example .env
   ```
2. Open `.env` and fill in your Supabase credentials and JWT secret (do **not** append `/rest/v1/` to `SUPABASE_URL`):
   ```env
   SUPABASE_URL=https://supabase.co
   SUPABASE_SERVICE_KEY=your-supabase-service-role-key
   JWT_SECRET=your-random-jwt-secret
   ```

### 4. Start the Local Server
```bash
npm start
```
Open your browser and navigate to **`http://localhost:3000`**. Press `Ctrl + C` in the terminal to stop the server.

---

## Deployment on Vercel

1. Push the `site` folder contents to GitHub (ensuring `.env` and `node_modules/` are excluded via `.gitignore`).
2. Import the repository into [Vercel](https://vercel.com) with **Framework Preset** set to `Other` and **Root Directory** set to `./`.
3. Add `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and `JWT_SECRET` under **Project Settings → Environment Variables**.
4. Click **Deploy** and verify the live public URL and `/api/models` endpoint.
