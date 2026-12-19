// =========================================================================
// CHUNK A: MODEL METADATA, GLOBAL STATE & API FETCH HELPERS
// =========================================================================
"use strict";

const MODEL_META = {
  "daisy": {
    classId: 0, className: "daisy", splits: "139 / 40 / 20 (199 imgs, 339 boxes)",
    precision: "0.892", recall: "0.704", f1: "0.787", map50: "0.817",
    purpose: "Detects and counts daisy flowers in garden or botanical images.",
    limitations: "Single-class flower detector; sensitive to extreme low light or heavy petal occlusion."
  },
  "pebble-stone": {
    classId: 0, className: "Stone", splits: "375 / 45 / 7 (427 imgs, 562 boxes)",
    precision: "0.975", recall: "0.893", f1: "0.932", map50: "0.984",
    purpose: "Identifies and counts individual pebble stones in surface or aggregate photos.",
    limitations: "Trained on isolated stones; overlapping gravel clusters may merge into single boxes."
  },
  "shell": {
    classId: 0, className: "shell", splits: "959 / 154 / 85 (1,198 imgs, 7,951 boxes)",
    precision: "0.902", recall: "0.861", f1: "0.881", map50: "0.943",
    purpose: "Detects and counts shells in dense multi-specimen sorting photos.",
    limitations: "High-density piles below 25% confidence may produce overlapping candidate boxes."
  }
};

let models = [], currentUser = null, authToken = localStorage.getItem("trivision_token") || "";
let isRegisterMode = false, currentMode = "single", lastDetectionRecord = null;
let lastDetections = [], cachedLogs = [], camStream = null, camLoopActive = false;

const $ = id => document.getElementById(id);

function showAlert(msg, type = "info") {
  const el = $("globalAlert");
  el.textContent = msg;
  el.className = "alert " + type;
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 5000);
}

async function apiFetch(url, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (authToken) headers["Authorization"] = "Bearer " + authToken;
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed (" + res.status + ")");
  return data;
}

// =========================================================================
// NAVIGATION & AUTHENTICATION
// =========================================================================
function switchTab(tab) {
  const protectedTabs = ["history", "analytics", "users"];
  if (protectedTabs.includes(tab) && !currentUser) {
    showAlert("Please log in to access " + tab.toUpperCase() + ".", "warning");
    $("authModal").classList.remove("hidden");
    return;
  }
  if (tab === "users" && currentUser?.role !== "admin") {
    showAlert("Access denied: Administrator role required.", "error");
    return;
  }
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.toggle("active", p.id === "tab-" + tab));
  if (tab === "history") loadHistory();
  if (tab === "analytics") loadAnalytics();
  if (tab === "users") loadUsers();
}

document.querySelectorAll(".nav-btn").forEach(btn => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));

function updateAuthUI() {
  if (currentUser) {
    $("currentUserLabel").textContent = currentUser.username + " (" + currentUser.role + ")";
    $("openAuthBtn").classList.add("hidden");
    $("logoutBtn").classList.remove("hidden");
    document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", currentUser.role !== "admin"));
  } else {
    $("currentUserLabel").textContent = "Guest (Sign in to save logs)";
    $("openAuthBtn").classList.remove("hidden");
    $("logoutBtn").classList.add("hidden");
    document.querySelectorAll(".admin-only").forEach(el => el.classList.add("hidden"));
  }
}

$("openAuthBtn").onclick = () => $("authModal").classList.remove("hidden");
$("closeAuthBtn").onclick = () => $("authModal").classList.add("hidden");
$("toggleAuthModeBtn").onclick = () => {
  isRegisterMode = !isRegisterMode;
  $("authModalTitle").textContent = isRegisterMode ? "Create Account" : "Sign In to TriVision";
  $("authSubmitBtn").textContent = isRegisterMode ? "Register" : "Login";
  $("toggleAuthModeBtn").textContent = isRegisterMode ? "Already have an account? Login" : "Need an account? Register";
  $("usernameField").classList.toggle("hidden", !isRegisterMode);
  $("roleField").classList.toggle("hidden", !isRegisterMode);
};

$("authForm").onsubmit = async e => {
  e.preventDefault();
  try {
    const payload = {
      action: isRegisterMode ? "register" : "login",
      email: $("authEmail").value,
      password: $("authPassword").value,
      username: $("authUsername").value,
      role: $("authRole").value
    };
    const data = await apiFetch("/api/auth", { method: "POST", body: JSON.stringify(payload) });
    authToken = data.token;
    currentUser = data.user;
    localStorage.setItem("trivision_token", authToken);
    $("authModal").classList.add("hidden");
    updateAuthUI();
    showAlert("Welcome, " + currentUser.username + "!");
    loadDashboardStats();
  } catch (err) {
    showAlert(err.message, "error");
  }
};

$("logoutBtn").onclick = () => {
  authToken = "";
  currentUser = null;
  localStorage.removeItem("trivision_token");
  updateAuthUI();
  switchTab("dashboard");
  showAlert("Logged out successfully.");
};

// =========================================================================
// CHUNK C: MODEL INITIALIZATION, PERFORMANCE & INFO CARDS
// =========================================================================
async function initModels() {
  if (globalThis.ort) {
  ort.env.wasm.wasmPaths = "/vendor/";
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
}
  const data = await apiFetch("/api/models");
  models = Array.isArray(data) ? data : (data.models || []);
  $("dashModelCount").textContent = models.length;
  $("modelSelect").innerHTML = models.map(m => '<option value="' + m.id + '">' + m.title + ' (' + m.labels.join(', ') + ')</option>').join('');
  $("historyModelFilter").innerHTML = '<option value="all">All Models</option>' + models.map(m => '<option value="' + m.id + '">' + m.title + '</option>').join('');
  $("dashboardModelCards").innerHTML = models.map(m => {
    const meta = MODEL_META[m.id] || {};
    return '<div class="card"><h4>' + m.title + '</h4><p class="muted">Class ID 0: <strong>' + m.labels.join(', ') + '</strong> | Input: ' + m.size + 'x' + m.size + '</p><p>' + (meta.purpose || '') + '</p><button class="btn small primary" onclick="selectModelAndDetect(\'' + m.id + '\')">Use Detector</button></div>';
  }).join('');
  $("perfTbody").innerHTML = models.map(m => {
    const meta = MODEL_META[m.id] || { classId: 0, className: m.labels[0], splits: '-', precision: '-', recall: '-', f1: '-', map50: '-' };
    return '<tr><td><strong>' + m.title + '</strong></td><td>' + meta.classId + ': ' + meta.className + '</td><td>' + meta.splits + '</td><td>' + meta.precision + '</td><td>' + meta.recall + '</td><td>' + meta.f1 + '</td><td><strong>' + meta.map50 + '</strong></td></tr>';
  }).join('');
  $("modelInfoCards").innerHTML = models.map(m => {
    const meta = MODEL_META[m.id] || {};
    return '<div class="card"><h3>' + m.title + ' (<code>' + m.file + '</code>)</h3><p><strong>Architecture:</strong> YOLO11n ONNX (' + m.size + 'x' + m.size + ' RGB)</p><p><strong>Supported Class:</strong> ID 0 - ' + m.labels.join(', ') + '</p><p><strong>Dataset Distribution:</strong> ' + (meta.splits || 'Custom YOLO dataset') + '</p><p><strong>Purpose:</strong> ' + (meta.purpose || '') + '</p><p><strong>Limitations:</strong> ' + (meta.limitations || '') + '</p></div>';
  }).join('');
}

window.selectModelAndDetect = id => {
  $("modelSelect").value = id;
  switchTab("detect");
};

// =========================================================================
// CHUNK D: INPUT MODES, BOUNDING BOX RENDERING & DATABASE SAVE
// =========================================================================
document.querySelectorAll(".mode-btn").forEach(btn => btn.addEventListener("click", () => {
  stopCamera();
  currentMode = btn.dataset.mode;
  document.querySelectorAll(".mode-btn").forEach(b => b.classList.toggle("active", b === btn));
  $("singleControls").classList.toggle("hidden", currentMode !== "single");
  $("batchControls").classList.toggle("hidden", currentMode !== "batch");
  $("cameraControls").classList.toggle("hidden", currentMode !== "camera");
  $("singleStage").classList.toggle("hidden", currentMode === "batch");
  $("batchStage").classList.toggle("hidden", currentMode !== "batch");
}));

$("confSlider").oninput = () => $("confValue").textContent = $("confSlider").value + "%";

function drawBoxes(canvas, img, boxes) {
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  const scale = Math.min(1, 1280 / Math.max(rawW, rawH));

  canvas.width = Math.round(rawW * scale);
  canvas.height = Math.round(rawH * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const lw = Math.max(2, Math.round(canvas.width / 220));
  const fontSize = Math.max(14, Math.round(canvas.width / 38));
  ctx.font = "bold " + fontSize + "px sans-serif";
  boxes.forEach(b => {
    const left = b.left * scale, top = b.top * scale;
    const w = (b.right - b.left) * scale, h = (b.bottom - b.top) * scale;
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = lw;
    ctx.strokeRect(left, top, w, h);
    const text = b.label + " " + Math.round(b.score * 100) + "%";
    const tw = ctx.measureText(text).width + 10, th = fontSize + 8, ty = Math.max(0, top - th);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(left, ty, tw, th);
    ctx.fillStyle = "#000";
    ctx.fillText(text, left + 5, ty + fontSize);
  });
}


function updateMetricsUI(boxes, ms) {
  $("objCountDisplay").textContent = boxes.length;
  $("inferTimeDisplay").textContent = ms.toFixed(1) + " ms";
  const counts = {};
  boxes.forEach(b => (counts[b.label] = (counts[b.label] || 0) + 1));
  const summary = Object.entries(counts).map(([k, v]) => k + ": " + v).join(", ");
  $("classBreakdownDisplay").textContent = "Classes: " + (summary || "None");
  $("noObjectBanner").classList.toggle("hidden", boxes.length > 0);
}

async function saveDetectionToDb(model, inputType, fileName, conf, boxes, ms) {
  lastDetections = boxes;
  $("downloadImgBtn").disabled = false;
  $("downloadJsonBtn").disabled = false;
  if (!currentUser) return;
  try {
    const res = await apiFetch("/api/history", {
      method: "POST",
      body: JSON.stringify({
        model_id: model.id,
        model_title: model.title,
        input_type: inputType,
        file_name: fileName,
        confidence_threshold: conf,
        total_objects: boxes.length,
        detections: boxes.map(b => ({ label: b.label, score: Number(b.score.toFixed(3)) })),
        inference_ms: Number(ms.toFixed(1))
      })
    });
    lastDetectionRecord = res.log;
    $("openFeedbackBtn").disabled = false;
    loadDashboardStats();
  } catch (err) {
    console.warn("History save skipped:", err.message);
  }
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Invalid image."));
    img.src = src;
  });
}

async function runSingleOnImage(img, fileName) {
  const model = models.find(m => m.id === $("modelSelect").value) || models[0];
  const conf = Number($("confSlider").value) / 100;
  $("canvasPlaceholder").classList.add("hidden");
  const t0 = performance.now();
  const boxes = await Detector.run(img, model, conf);
  const ms = performance.now() - t0;
  drawBoxes($("resultCanvas"), img, boxes);
  updateMetricsUI(boxes, ms);
  await saveDetectionToDb(model, "single", fileName, conf, boxes, ms);
}

// =========================================================================
// CHUNK E: SINGLE UPLOAD, BATCH UPLOAD & LIVE CAMERA LOOP
// =========================================================================
$("runSingleBtn").onclick = async () => {
  const file = $("singleFile").files[0];
  if (!file) return showAlert("Please select an image file first.", "warning");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return showAlert("Unsupported file format. Please upload JPG, PNG, or WEBP.", "error");
  }
  try {
    const url = URL.createObjectURL(file);
    const img = await loadImageElement(url);
    await runSingleOnImage(img, file.name);
    URL.revokeObjectURL(url);
  } catch (err) {
    showAlert(err.message, "error");
  }
};

window.loadSample = async (url, modelId) => {
  if (modelId && models.some(m => m.id === modelId)) $("modelSelect").value = modelId;
  try {
    const img = await loadImageElement(url);
    await runSingleOnImage(img, url.split("/").pop());
  } catch (err) {
    showAlert("Sample image not found at " + url + ". Upload a test photo instead.", "warning");
  }
};

$("runBatchBtn").onclick = async () => {
  const files = Array.from($("batchFiles").files || []);
  if (files.length < 2) return showAlert("Please select 2 or more images for batch detection.", "warning");

  const model = models.find(m => m.id === $("modelSelect").value) || models[0];
  const conf = Number($("confSlider").value) / 100;
  const stage = $("batchStage");
  stage.innerHTML = "";

  let totalBoxes = [], totalMs = 0;

  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) continue;
    const url = URL.createObjectURL(file);
    const img = await loadImageElement(url);
    const t0 = performance.now();
    const boxes = await Detector.run(img, model, conf);
    const ms = performance.now() - t0;
    URL.revokeObjectURL(url);

    totalBoxes = totalBoxes.concat(boxes);
    totalMs += ms;

    const item = document.createElement("div");
    item.className = "batch-item";
    const c = document.createElement("canvas");
    drawBoxes(c, img, boxes);

    const counts = {};
    boxes.forEach(b => (counts[b.label] = (counts[b.label] || 0) + 1));
    const labelSummary = boxes.length === 0
      ? "0 detections"
      : Object.entries(counts).map(([k, v]) => k + ": " + v).join(", ");

    item.innerHTML = "<strong>" + file.name + "</strong><div class='muted' style='font-size:0.8rem;'>" + labelSummary + " • " + ms.toFixed(1) + " ms</div>";
    item.appendChild(c);
    stage.appendChild(item);

    await saveDetectionToDb(model, "batch", file.name, conf, boxes, ms);
  }

  updateMetricsUI(totalBoxes, totalMs);
};

async function startCamera() {
  const video = $("webcamVideo");
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = camStream;
    await video.play();
    $("canvasPlaceholder").classList.add("hidden");
    $("startCamBtn").disabled = true;
    $("stopCamBtn").disabled = false;
    $("snapCamBtn").disabled = false;
    camLoopActive = true;
    cameraLoop();
  } catch (err) {
    showAlert("Camera access denied or unavailable: " + err.message, "error");
  }
}

function stopCamera() {
  camLoopActive = false;
  if (camStream) {
    camStream.getTracks().forEach(t => t.stop());
    camStream = null;
  }
  if ($("startCamBtn")) $("startCamBtn").disabled = false;
  if ($("stopCamBtn")) $("stopCamBtn").disabled = true;
  if ($("snapCamBtn")) $("snapCamBtn").disabled = true;
}

async function cameraLoop() {
  if (!camLoopActive) return;
  const video = $("webcamVideo");
  if (video.readyState >= 2) {
    const tmp = document.createElement("canvas");
    tmp.width = video.videoWidth;
    tmp.height = video.videoHeight;
    tmp.getContext("2d").drawImage(video, 0, 0);

    const frameImg = await loadImageElement(tmp.toDataURL("image/jpeg", 0.85));
    const model = models.find(m => m.id === $("modelSelect").value) || models[0];
    const conf = Number($("confSlider").value) / 100;

    const t0 = performance.now();
    const boxes = await Detector.run(frameImg, model, conf);
    const ms = performance.now() - t0;

    drawBoxes($("resultCanvas"), frameImg, boxes);
    updateMetricsUI(boxes, ms);
  }
  if (camLoopActive) requestAnimationFrame(cameraLoop);
}

$("startCamBtn").onclick = startCamera;
$("stopCamBtn").onclick = stopCamera;
$("snapCamBtn").onclick = async () => {
  const video = $("webcamVideo");
  const tmp = document.createElement("canvas");
  tmp.width = video.videoWidth;
  tmp.height = video.videoHeight;
  tmp.getContext("2d").drawImage(video, 0, 0);
  const snapImg = await loadImageElement(tmp.toDataURL("image/png"));
  await runSingleOnImage(snapImg, "camera_snapshot_" + Date.now() + ".png");
  showAlert("Camera snapshot saved to Supabase history.");
};

// =========================================================================
// CHUNK F: DOWNLOADS, FEEDBACK, HISTORY & CSV/PDF REPORTS
// =========================================================================
$("downloadImgBtn").onclick = () => {
  const a = document.createElement("a");
  a.download = "trivision_annotated_" + Date.now() + ".png";
  a.href = $("resultCanvas").toDataURL("image/png");
  a.click();
};

$("downloadJsonBtn").onclick = () => {
  const blob = new Blob([JSON.stringify(lastDetections, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.download = "trivision_detections_" + Date.now() + ".json";
  a.href = URL.createObjectURL(blob);
  a.click();
};

$("openFeedbackBtn").onclick = () => $("feedbackModal").classList.remove("hidden");
$("closeFbBtn").onclick = () => $("feedbackModal").classList.add("hidden");

$("feedbackForm").onsubmit = async e => {
  e.preventDefault();
  if (!lastDetectionRecord) return showAlert("No saved detection record selected.", "warning");
  try {
    await apiFetch("/api/feedback", {
      method: "POST",
      body: JSON.stringify({
        detection_id: lastDetectionRecord.id,
        detectionId: lastDetectionRecord.id,
        log_id: lastDetectionRecord.id,
        issue_type: $("fbIssueType").value,
        issueType: $("fbIssueType").value,
        comments: $("fbComments").value
      })
    });
    $("feedbackModal").classList.add("hidden");
    $("fbComments").value = "";
    showAlert("Feedback submitted and linked to detection record!");
  } catch (err) {
    showAlert(err.message, "error");
  }
};

async function loadHistory() {
  try {
    const data = await apiFetch("/api/history");
    cachedLogs = data.logs || data || [];
    renderHistoryRows();
  } catch (err) {
    showAlert("Could not load history: " + err.message, "error");
  }
}

function getFilteredLogs() {
  const q = $("historySearch").value.trim().toLowerCase();
  const mod = $("historyModelFilter").value;
  const dt = $("historyDateFilter").value;

  return cachedLogs.filter(l => {
    const detStr = JSON.stringify(l.detections || []).toLowerCase();
    const matchText = !q || (l.file_name || "").toLowerCase().includes(q) || detStr.includes(q);
    const matchModel = mod === "all" || l.model_id === mod;
    const matchDate = !dt || (l.created_at || "").startsWith(dt);
    return matchText && matchModel && matchDate;
  });
}

function renderHistoryRows() {
  const rows = getFilteredLogs();
  $("historyTbody").innerHTML = rows.map(l => {
    const counts = {};
    (l.detections || []).forEach(d => (counts[d.label] = (counts[d.label] || 0) + 1));
    const clsText = Object.entries(counts).map(([k, v]) => k + " (" + v + ")").join(", ") || "None";
    return "<tr><td>" + new Date(l.created_at).toLocaleString() + "</td><td>" + (l.model_title || l.model_id) + "</td><td>" + (l.input_type || "single") + "</td><td>" + (l.file_name || "-") + "</td><td>" + Math.round((l.confidence_threshold || 0.35) * 100) + "%</td><td><strong>" + l.total_objects + "</strong></td><td>" + clsText + "</td><td>" + l.inference_ms + " ms</td><td><button class='btn tiny' onclick=\"reopenFeedback('" + l.id + "')\">Feedback</button></td></tr>";
  }).join("") || '<tr><td colspan="9" style="text-align:center;">No records match the current filter.</td></tr>';
}

window.reopenFeedback = id => {
  lastDetectionRecord = { id };
  $("feedbackModal").classList.remove("hidden");
};

$("applyFilterBtn").onclick = renderHistoryRows;

$("exportCsvBtn").onclick = () => {
  const rows = getFilteredLogs();
  let csv = "Date,Model,Mode,File,Threshold,Objects,InferenceMs\n";
  rows.forEach(l => {
    csv += '"' + l.created_at + '","' + (l.model_title || l.model_id) + '","' + l.input_type + '","' + l.file_name + '",' + l.confidence_threshold + ',' + l.total_objects + ',' + l.inference_ms + '\n';
  });
  const blob = new Blob([csv], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "trivision_report_" + Date.now() + ".csv";
  a.click();
};

$("exportPdfBtn").onclick = () => window.print();     

// =========================================================================
// CHUNK G: ANALYTICS, DASHBOARD STATS, ADMIN USERS & BOOTSTRAP
// =========================================================================

async function loadDashboardStats() {
  if (!currentUser) return;
  try {
    const data = await apiFetch("/api/history");
    cachedLogs = data.logs || data || [];
    $("dashRunCount").textContent = cachedLogs.length;
    const totalObjs = cachedLogs.reduce((s, l) => s + (l.total_objects || 0), 0);
    $("dashObjCount").textContent = totalObjs;
    const avgMs = cachedLogs.length
      ? (cachedLogs.reduce((s, l) => s + Number(l.inference_ms || 0), 0) / cachedLogs.length).toFixed(1)
      : "0";
    $("dashAvgMs").textContent = avgMs + " ms";
  } catch (err) {
    console.warn("Dashboard stats skipped:", err.message);
  }
}

async function loadAnalytics() {
  await loadHistory();
  const byModel = {}, byClass = {};
  cachedLogs.forEach(l => {
    const mName = l.model_title || l.model_id;
    byModel[mName] = (byModel[mName] || 0) + 1;
    (l.detections || []).forEach(d => (byClass[d.label] = (byClass[d.label] || 0) + 1));
  });
  renderBars("chartByModel", byModel);
  renderBars("chartByClass", byClass);
}

function renderBars(elId, map) {
  const entries = Object.entries(map);
  if (!entries.length) {
    $(elId).innerHTML = '<p class="muted">No saved records available yet.</p>';
    return;
  }
  const max = Math.max(...entries.map(([, v]) => v), 1);
  $(elId).innerHTML = entries.map(([label, val]) =>
    '<div class="bar-row"><div class="bar-label"><span>' + label + '</span><span>' + val + '</span></div><div class="bar-track"><div class="bar-fill" style="width:' + Math.round((val / max) * 100) + '%"></div></div></div>'
  ).join("");
}

async function loadUsers() {
  try {
    const data = await apiFetch("/api/users");
    const users = data.users || data || [];
    $("usersTbody").innerHTML = users.map(u => {
      const actions = u.id !== currentUser?.id
        ? '<button class="btn tiny" onclick="changeUserRole(\'' + u.id + '\', \'' + (u.role === "admin" ? "user" : "admin") + '\')">Make ' + (u.role === "admin" ? "User" : "Admin") + '</button> <button class="btn tiny danger" onclick="deleteUserAccount(\'' + u.id + '\')">Delete</button>'
        : '<span class="muted">Current Session</span>';
      return '<tr><td>' + u.username + '</td><td>' + u.email + '</td><td><strong>' + u.role + '</strong></td><td>' + new Date(u.created_at).toLocaleDateString() + '</td><td>' + actions + '</td></tr>';
    }).join("");
  } catch (err) {
    showAlert(err.message, "error");
  }
}

window.changeUserRole = async (id, role) => {
  try {
    await apiFetch("/api/users", { method: "PATCH", body: JSON.stringify({ id, role }) });
    showAlert("Role updated.");
    loadUsers();
  } catch (err) {
    showAlert(err.message, "error");
  }
};

window.deleteUserAccount = async id => {
  try {
    await apiFetch("/api/users?id=" + encodeURIComponent(id), { method: "DELETE" });
    showAlert("User deleted.");
    loadUsers();
  } catch (err) {
    showAlert(err.message, "error");
  }
};

(async function boot() {
  try {
    await initModels();
    if (authToken) {
      const me = await apiFetch("/api/auth");
      currentUser = me.user;
      updateAuthUI();
      loadDashboardStats();
    }
  } catch (err) {
    authToken = "";
    localStorage.removeItem("trivision_token");
    updateAuthUI();
  }
})();




