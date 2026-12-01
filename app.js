import { supabaseConfig, SUPABASE_ENABLED } from "./supabase-config.js";
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const $ = (id) => document.getElementById(id);

// A shared link looks like  https://your-site/index.html?exam=<exam-id>
const publicExamId = new URLSearchParams(window.location.search).get("exam");

const state = {
  user: null,
  role: "student",
  exams: [],
  submissions: [],
  activeExam: null,
  answers: {},
  warnings: 0,
  startedAt: 0,
  timer: null,
  warningOpen: false,
  submitted: false,
  localMode: !SUPABASE_ENABLED,
  publicMode: !!publicExamId,
  publicExam: null,
  publicStudent: null,
  quizFilter: "all",
};
const supabase = SUPABASE_ENABLED
  ? createClient(supabaseConfig.url, supabaseConfig.anonKey)
  : null;

const DEMO_USER = {
  id: "demo-user",
  email: "demo@example.com",
  user_metadata: { full_name: "Demo User" },
};

const sampleExams = [
  {
    id: "sample-1",
    title: "Introduction to General Science",
    instructions:
      "Choose the best answer for each question. You have 10 minutes.",
    duration: 10,
    passing: 60,
    createdBy: "demo-teacher",
    createdByName: "Formwise Demo",
    questions: [
      {
        text: "Which planet is known as the Red Planet?",
        options: ["Venus", "Mars", "Jupiter", "Mercury"],
        correct: 1,
        points: 1,
      },
      {
        text: "What is the chemical symbol for water?",
        options: ["CO₂", "O₂", "H₂O", "NaCl"],
        correct: 2,
        points: 1,
      },
      {
        text: "Which part of a plant absorbs most water?",
        options: ["Flower", "Leaf", "Stem", "Root"],
        correct: 3,
        points: 1,
      },
    ],
  },
];

/* ---------- helpers ---------- */
function toast(msg) {
  $("toast").textContent = msg;
  $("toast").classList.remove("hidden");
  setTimeout(() => $("toast").classList.add("hidden"), 2800);
}
function show(id) {
  $(id).classList.remove("hidden");
}
function hide(id) {
  $(id).classList.add("hidden");
}
function safe(s = "") {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function getLocal(key, fallback = []) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function saveLocal(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}
function statusLabel(reason) {
  return reason === "two warnings"
    ? "Auto-submitted (2 warnings)"
    : reason === "time limit"
      ? "Auto-submitted (time limit)"
      : reason === "exit"
        ? "Submitted on exit"
        : "Submitted";
}
function examLink(id) {
  const u = new URL(window.location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("exam", id);
  return u.toString();
}
async function copyLink(id) {
  const link = examLink(id);
  try {
    await navigator.clipboard.writeText(link);
    toast("Link copied. Share it with your students.");
  } catch {
    window.prompt("Copy this link:", link);
  }
}
/* ---------- question / image helpers ---------- */
const MAX_IMAGE_DIM = 1000;
const isSafeImg = (u) => /^(https:\/\/|data:image\/)/i.test(String(u || ""));
const optObj = (o) => (typeof o === "string" ? { text: o } : o || {});
const imgTag = (url, cls) =>
  isSafeImg(url)
    ? `<img class="${cls}" src="${safe(url)}" alt="" loading="lazy">`
    : "";
const normAnswer = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

async function resizeImage(file, maxDim = MAX_IMAGE_DIM) {
  if (!file.type.startsWith("image/"))
    throw new Error("Please choose an image file.");
  if (file.size > 15 * 1024 * 1024)
    throw new Error("Image is too large (max 15 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Could not read that image."));
      i.src = url;
    });
    const scale = Math.min(
      1,
      maxDim / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((res, rej) =>
      c.toBlob(
        (b) => (b ? res(b) : rej(new Error("Could not process image."))),
        "image/jpeg",
        0.85,
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}
function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
// Supabase mode: upload to the public "quiz-images" bucket and return its URL.
// Local/demo mode: keep a compressed data URL inside the quiz itself.
async function uploadImage(file) {
  const blob = await resizeImage(file);
  if (state.localMode) return blobToDataUrl(blob);
  const path = `${state.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from("quiz-images")
    .upload(path, blob, {
      contentType: "image/jpeg",
      cacheControl: "31536000",
    });
  if (error) throw error;
  return supabase.storage.from("quiz-images").getPublicUrl(path).data.publicUrl;
}
function createImagePicker({ url = "", label = "Add image" } = {}) {
  const el = document.createElement("div");
  el.className = "img-picker";
  el.innerHTML = `<input type="file" accept="image/*" hidden><button type="button" class="btn btn-ghost btn-small img-add">🖼 ${label}</button><div class="img-preview hidden"><img alt="Selected image preview"><button type="button" class="icon-btn img-remove" aria-label="Remove image">×</button></div>`;
  const file = el.querySelector("input");
  const add = el.querySelector(".img-add");
  const prev = el.querySelector(".img-preview");
  const img = prev.querySelector("img");
  const set = (u) => {
    el.dataset.url = u || "";
    if (u && isSafeImg(u)) {
      img.src = u;
      prev.classList.remove("hidden");
      add.classList.add("hidden");
    } else {
      img.removeAttribute("src");
      prev.classList.add("hidden");
      add.classList.remove("hidden");
    }
  };
  el.getUrl = () => el.dataset.url || "";
  add.onclick = () => file.click();
  el.querySelector(".img-remove").onclick = () => set("");
  file.onchange = async () => {
    const f = file.files[0];
    file.value = "";
    if (!f) return;
    el.dataset.busy = "1";
    add.disabled = true;
    add.textContent = "Uploading…";
    try {
      set(await uploadImage(f));
    } catch (e) {
      console.error(e);
      toast(e.message || "Image upload failed.");
    } finally {
      delete el.dataset.busy;
      add.disabled = false;
      add.textContent = "🖼 " + label;
    }
  };
  set(url);
  return el;
}

function mapExam(row) {
  return {
    id: row.id,
    title: row.title,
    instructions: row.instructions,
    duration: row.duration,
    passing: row.passing,
    questions: row.questions,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    createdAt: row.created_at,
  };
}
function mapSubmission(row) {
  return {
    id: row.id,
    examId: row.exam_id,
    examTitle: row.exam_title,
    studentId: row.student_id,
    studentName: row.student_name,
    studentInfo: row.student_info,
    studentEmail: row.student_email,
    answers: row.answers,
    points: row.points,
    maxPoints: row.max_points,
    correct: row.correct_count,
    total: row.total,
    percentage: row.percentage,
    status: row.status,
    warnings: row.warnings,
    reason: row.reason,
    submittedAt: row.submitted_at,
  };
}

/* ---------- auth (teacher / signed-in side) ---------- */
function setUser(user) {
  state.user = user;
  $("user-label").textContent = user
    ? user.user_metadata?.full_name || user.email
    : "";
  $("sign-in").classList.toggle("hidden", !!user);
  $("welcome-sign-in").classList.toggle("hidden", !!user);
  $("sign-out").classList.toggle("hidden", !user);
  if (user) {
    hide("welcome");
    show("app");
    $("role-switch-wrap").classList.remove("hidden");
    loadData();
  } else {
    hide("app");
    show("welcome");
  }
}
async function login() {
  if (!SUPABASE_ENABLED) {
    setUser(DEMO_USER);
    return;
  }
  try {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) throw error;
  } catch (e) {
    console.error(e);
    toast(e.message || "Google sign-in failed");
  }
}
$("sign-in").onclick = login;
$("welcome-sign-in").onclick = login;
$("sign-out").addEventListener("click", async (event) => {
  event.preventDefault();

  const button = $("sign-out");
  button.disabled = true;

  try {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      // onAuthStateChange will call setUser(null)
    } else {
      clearInterval(state.timer);
      state.activeExam = null;
      state.exams = [];
      state.submissions = [];
      hide("exam-screen");
      hide("warning-modal");
      hide("result-modal");
      setUser(null);
      toast("Signed out of demo mode.");
    }
  } catch (error) {
    console.error("Sign out failed:", error);
    toast(error.message || "Unable to sign out.");
  } finally {
    button.disabled = false;
  }
});

/* ---------- data ---------- */
async function loadData() {
  if (state.localMode) {
    state.exams = getLocal("fw_exams", sampleExams);
    state.submissions = getLocal("fw_submissions", []);
  } else {
    try {
      const [es, ss] = await Promise.all([
        supabase
          .from("exams")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("submissions")
          .select("*")
          .order("submitted_at", { ascending: false }),
      ]);
      if (es.error) throw es.error;
      if (ss.error) throw ss.error;
      state.exams = (es.data || []).map(mapExam);
      state.submissions = (ss.data || []).map(mapSubmission);
    } catch (e) {
      console.error(e);
      toast(
        "Could not load Supabase data. Check your SQL setup and RLS policies.",
      );
    }
  }
  render();
}
async function persistExam(exam) {
  if (state.localMode) {
    const all = getLocal("fw_exams", sampleExams);
    all.unshift(exam);
    saveLocal("fw_exams", all);
  } else {
    const { error } = await supabase
      .from("exams")
      .insert({
        title: exam.title,
        instructions: exam.instructions,
        duration: exam.duration,
        passing: exam.passing,
        questions: exam.questions,
        created_by: state.user.id,
        created_by_name:
          state.user.user_metadata?.full_name || state.user.email,
      })
      .select()
      .single();
    if (error) throw error;
  }
}
// Used for signed-in students (and local/demo mode). Public link students
// are graded on the server through the submit_public_exam function.
async function persistSubmission(sub) {
  if (state.localMode) {
    const all = getLocal("fw_submissions", []);
    all.unshift(sub);
    saveLocal("fw_submissions", all);
  } else {
    const { error } = await supabase.from("submissions").insert({
      exam_id: sub.examId,
      exam_title: sub.examTitle,
      student_id: sub.studentId,
      student_name: sub.studentName,
      student_info: sub.studentInfo || null,
      student_email: sub.studentEmail,
      answers: sub.answers,
      points: sub.points,
      max_points: sub.maxPoints,
      correct_count: sub.correct,
      total: sub.total,
      percentage: sub.percentage,
      status: sub.status,
      warnings: sub.warnings,
      reason: sub.reason,
    });
    if (error) throw error;
  }
}
function render() {
  renderStudent();
  renderTeacher();
}

/* ---------- role switch ---------- */
document.querySelectorAll(".role-btn").forEach(
  (b) =>
    (b.onclick = () => {
      state.role = b.dataset.role;
      document
        .querySelectorAll(".role-btn")
        .forEach((x) => x.classList.toggle("active", x === b));
      $("student-view").classList.toggle("hidden", state.role !== "student");
      $("teacher-view").classList.toggle("hidden", state.role !== "teacher");
      $("dashboard-title").textContent =
        state.role === "teacher" ? "Teacher dashboard" : "Student dashboard";
      $("dashboard-subtitle").textContent =
        state.role === "teacher"
          ? "Create exams and track class performance."
          : "Find an exam and check your results.";
    }),
);

/* ---------- student dashboard ---------- */
function renderStudent() {
  const list = $("exam-list");
  const available = state.exams;
  list.innerHTML = available.length
    ? available
        .map(
          (e) =>
            `<article class="exam-card"><span class="tag">QUIZ</span><h3>${safe(e.title)}</h3><p>${safe(e.instructions || "No additional instructions.")}</p><div class="exam-card-meta"><span>◷ ${e.duration} min</span><span>▤ ${e.questions?.length || 0} questions</span></div><button class="btn btn-primary" data-start="${safe(e.id)}">Start examination →</button></article>`,
        )
        .join("")
    : `<div class="empty-state">No examinations are available right now.</div>`;
  list
    .querySelectorAll("[data-start]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          startExam(state.exams.find((e) => e.id === b.dataset.start))),
    );
  const mine = state.submissions.filter((s) => s.studentId === state.user?.id);
  $("student-results").classList.toggle("hidden", !mine.length);
  $("my-results").innerHTML = mine
    .map(
      (s) =>
        `<div class="submission-row"><strong>${safe(s.examTitle)}</strong><span>${new Date(s.submittedAt || Date.now()).toLocaleDateString()}</span><strong>${s.percentage}%</strong><span>${safe(s.status || "Submitted")}</span></div>`,
    )
    .join("");
}

/* ---------- teacher dashboard ---------- */
function passingOf(examId) {
  return state.exams.find((e) => e.id === examId)?.passing ?? 60;
}
function summarize(list) {
  if (!list.length)
    return { attempts: 0, avg: null, high: null, low: null, passRate: null };
  const pcts = list.map((s) => Number(s.percentage) || 0);
  const passed = list.filter(
    (s) => (Number(s.percentage) || 0) >= passingOf(s.examId),
  ).length;
  return {
    attempts: list.length,
    avg: Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length),
    high: Math.max(...pcts),
    low: Math.min(...pcts),
    passRate: Math.round((passed / list.length) * 100),
  };
}
const pct = (v) => (v === null ? "—" : v + "%");

function renderTeacher() {
  const mine = state.exams.filter(
    (e) => e.createdBy === state.user?.id || state.localMode,
  );
  const subs = state.submissions.filter((s) =>
    mine.some((e) => e.id === s.examId),
  );
  const all = summarize(subs);
  $("stat-exams").textContent = mine.length;
  $("stat-submissions").textContent = subs.length;
  $("stat-average").textContent = pct(all.avg);
  $("stat-high").textContent = pct(all.high);

  $("teacher-exams").innerHTML = mine.length
    ? mine
        .map((e) => {
          const n = subs.filter((s) => s.examId === e.id).length;
          return `<div class="exam-row"><div class="exam-row-main"><strong>${safe(e.title)}</strong><span class="muted small">${e.questions.length} questions · ${e.duration} min · ${n} submission${n === 1 ? "" : "s"}</span></div><div class="exam-row-actions"><button class="btn btn-primary btn-small" data-copy="${safe(e.id)}">Copy link</button><button class="btn btn-ghost btn-small" data-delete="${safe(e.id)}">Remove</button></div></div>`;
        })
        .join("")
    : "<div class='empty-state'>You have not created an exam yet.</div>";
  $("teacher-exams")
    .querySelectorAll("[data-copy]")
    .forEach((b) => (b.onclick = () => copyLink(b.dataset.copy)));
  $("teacher-exams")
    .querySelectorAll("[data-delete]")
    .forEach(
      (b) =>
        (b.onclick = () => {
          if (!state.localMode) {
            toast("Deleting published exams is not enabled in this starter.");
            return;
          }
          saveLocal(
            "fw_exams",
            state.exams.filter((e) => e.id !== b.dataset.delete),
          );
          loadData();
        }),
    );

  renderAnalytics(mine, subs);
}

function renderAnalytics(exams, subs) {
  // Quiz filter dropdown
  if (
    state.quizFilter !== "all" &&
    !exams.some((e) => e.id === state.quizFilter)
  )
    state.quizFilter = "all";
  const filterEl = $("quiz-filter");
  filterEl.innerHTML =
    `<option value="all">All quizzes</option>` +
    exams
      .map((e) => `<option value="${safe(e.id)}">${safe(e.title)}</option>`)
      .join("");
  filterEl.value = state.quizFilter;
  filterEl.onchange = () => {
    state.quizFilter = filterEl.value;
    renderAnalytics(exams, subs);
  };

  $("analytics-empty").classList.toggle("hidden", !!subs.length);
  $("analytics-content").classList.toggle("hidden", !subs.length);
  if (!subs.length) return;

  const filtered =
    state.quizFilter === "all"
      ? subs
      : subs.filter((s) => s.examId === state.quizFilter);

  // Summary by quiz (click a row to filter)
  $("quiz-summary-table").innerHTML =
    `<div class="table-wrap"><table class="data-table"><thead><tr><th>Quiz</th><th>Attempts</th><th>Average</th><th>Highest</th><th>Lowest</th><th>Pass rate</th></tr></thead><tbody>${exams
      .map((e) => {
        const m = summarize(subs.filter((s) => s.examId === e.id));
        return `<tr class="clickable${e.id === state.quizFilter ? " selected" : ""}" data-quiz="${safe(e.id)}"><td><strong>${safe(e.title)}</strong></td><td>${m.attempts}</td><td>${pct(m.avg)}</td><td>${pct(m.high)}</td><td>${pct(m.low)}</td><td>${pct(m.passRate)}</td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  $("quiz-summary-table")
    .querySelectorAll("[data-quiz]")
    .forEach((row) => {
      row.onclick = () => {
        state.quizFilter =
          state.quizFilter === row.dataset.quiz ? "all" : row.dataset.quiz;
        renderAnalytics(exams, subs);
      };
    });

  // Cards for the current selection
  const m = summarize(filtered);
  $("selection-title").textContent =
    state.quizFilter === "all"
      ? "All quizzes"
      : exams.find((e) => e.id === state.quizFilter)?.title || "Quiz";
  $("quiz-summary-cards").innerHTML = [
    ["Attempts", m.attempts],
    ["Average", pct(m.avg)],
    ["Highest", pct(m.high)],
    ["Lowest", pct(m.low)],
    ["Pass rate", pct(m.passRate)],
  ]
    .map(
      ([label, value]) =>
        `<div class="summary-card"><span>${label}</span><strong>${value}</strong></div>`,
    )
    .join("");

  drawChart(filtered);

  // Student table
  $("submission-table").innerHTML = filtered.length
    ? `<div class="table-wrap tall"><table class="data-table"><thead><tr><th>Student</th><th>Class / ID</th><th>Quiz</th><th>Score</th><th>Points</th><th>Warnings</th><th>Status</th><th>Submitted</th></tr></thead><tbody>${filtered
        .map((s) => {
          const passed = (Number(s.percentage) || 0) >= passingOf(s.examId);
          const name = s.studentName || s.studentEmail || "Unknown";
          const email =
            s.studentName && s.studentEmail
              ? `<br><span class="muted small">${safe(s.studentEmail)}</span>`
              : "";
          return `<tr><td><strong>${safe(name)}</strong>${email}</td><td>${safe(s.studentInfo || "—")}</td><td>${safe(s.examTitle)}</td><td><strong>${s.percentage}%</strong> <span class="badge ${passed ? "pass" : "fail"}">${passed ? "Pass" : "Fail"}</span></td><td>${s.points}/${s.maxPoints}</td><td>${s.warnings ?? 0}</td><td>${safe(s.status || "Submitted")}</td><td>${safe(new Date(s.submittedAt || Date.now()).toLocaleString())}</td></tr>`;
        })
        .join("")}</tbody></table></div>`
    : `<div class="empty-state">No submissions for this quiz yet.</div>`;
}

function drawChart(subs) {
  const c = $("score-chart"),
    ctx = c.getContext("2d"),
    w = c.width,
    h = c.height;
  ctx.clearRect(0, 0, w, h);
  if (!subs.length) return;
  const bins = [0, 0, 0, 0, 0];
  subs.forEach((s) => bins[Math.min(4, Math.floor(s.percentage / 20))]++);
  const max = Math.max(1, ...bins);
  ctx.font = "14px DM Sans";
  ctx.fillStyle = "#747b91";
  bins.forEach((v, i) => {
    const x = 40 + i * 112,
      bh = ((h - 55) * v) / max;
    ctx.fillStyle = "#e9e7fb";
    ctx.fillRect(x, h - 35 - bh, 54, bh);
    ctx.fillStyle = "#6657d9";
    ctx.fillRect(x, h - 35 - bh, 54, bh);
    ctx.fillStyle = "#747b91";
    ctx.fillText(
      ["0–19", "20–39", "40–59", "60–79", "80–100"][i],
      x - 3,
      h - 12,
    );
    ctx.fillStyle = "#30334a";
    ctx.fillText(v, x + 22, h - 43 - bh);
  });
}

/* ---------- exam builder (modal) ---------- */
let questionCount = 0;

function renumberQuestions() {
  document
    .querySelectorAll("#question-builder .question-editor")
    .forEach((el, i) => {
      el.querySelector(".q-label").textContent = "Question " + (i + 1);
    });
}

function addQuestion(data = {}) {
  const q = {
    type: "mc",
    text: "",
    image: "",
    options: [{}, {}, {}, {}],
    correct: 0,
    points: 1,
    answers: [],
    ...data,
  };
  questionCount++;
  const n = questionCount;
  const wrap = document.createElement("div");
  wrap.className = "question-editor";
  wrap.dataset.type = q.type;
  wrap.innerHTML = `
    <div class="question-editor-head">
      <strong class="q-label">Question</strong>
      <div class="q-head-actions">
        <select class="q-type" aria-label="Question type">
          <option value="mc">Multiple choice</option>
          <option value="short">Short answer</option>
        </select>
        <button type="button" class="icon-btn q-remove" aria-label="Remove question">×</button>
      </div>
    </div>
    <textarea class="q-text" rows="2" required maxlength="500" placeholder="Enter your question"></textarea>
    <div class="q-image-slot"></div>
    <div class="mc-fields">
      <div class="opt-list"></div>
      <p class="form-note">Select the radio button beside the correct answer. Leave unused options blank. Each choice can have text, an image, or both.</p>
    </div>
    <div class="short-fields hidden">
      <label>Accepted answers
        <input class="q-answers" maxlength="300" placeholder="e.g. Mars; the red planet">
      </label>
      <p class="form-note">Matching ignores capitalization and extra spaces. Separate alternative answers with a semicolon (;).</p>
    </div>
    <label class="points-label">Points
      <input class="q-points" type="number" min="1" max="100" value="1">
    </label>`;

  wrap.querySelector(".q-text").value = q.text || "";
  wrap.querySelector(".q-points").value = q.points || 1;
  wrap.querySelector(".q-answers").value = (q.answers || []).join("; ");
  wrap.querySelector(".q-type").value = q.type;
  wrap
    .querySelector(".q-image-slot")
    .append(createImagePicker({ url: q.image, label: "Add question image" }));

  const list = wrap.querySelector(".opt-list");
  (q.options || []).forEach((o0, i) => {
    const o = optObj(o0);
    const row = document.createElement("div");
    row.className = "opt-row";
    row.innerHTML = `<input type="radio" name="correct-${n}" value="${i}" aria-label="Mark option ${i + 1} as correct"><div class="opt-fields"><input type="text" class="option-text" maxlength="180" placeholder="Option ${i + 1}"></div>`;
    row.querySelector(".option-text").value = o.text || "";
    row.querySelector("input[type=radio]").checked = i === q.correct;
    row
      .querySelector(".opt-fields")
      .append(createImagePicker({ url: o.image, label: "Add image" }));
    list.append(row);
  });

  const applyType = () => {
    const type = wrap.querySelector(".q-type").value;
    wrap.dataset.type = type;
    wrap.querySelector(".mc-fields").classList.toggle("hidden", type !== "mc");
    wrap
      .querySelector(".short-fields")
      .classList.toggle("hidden", type !== "short");
  };
  wrap.querySelector(".q-type").onchange = applyType;
  applyType();

  wrap.querySelector(".q-remove").onclick = () => {
    wrap.remove();
    renumberQuestions();
  };
  $("question-builder").append(wrap);
  renumberQuestions();
  return wrap;
}

function resetBuilder() {
  $("create-exam-form").reset();
  $("question-builder").innerHTML = "";
  questionCount = 0;
  addQuestion();
}
function builderIsDirty() {
  if ($("exam-title").value.trim() || $("exam-instructions").value.trim())
    return true;
  return [...document.querySelectorAll("#question-builder .q-text")].some((x) =>
    x.value.trim(),
  );
}
function openQuizModal() {
  resetBuilder();
  show("quiz-modal");
  document.body.classList.add("modal-open");
  $("exam-title").focus();
}
function closeQuizModal(force = false) {
  if (!force && builderIsDirty() && !confirm("Discard this quiz?")) return;
  hide("quiz-modal");
  document.body.classList.remove("modal-open");
}
$("open-quiz-modal").onclick = openQuizModal;
$("quiz-modal-close").onclick = () => closeQuizModal();
$("quiz-cancel").onclick = () => closeQuizModal();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("quiz-modal").classList.contains("hidden"))
    closeQuizModal();
});
$("add-question").onclick = () =>
  addQuestion().scrollIntoView({ behavior: "smooth", block: "nearest" });

// Read the builder into question objects. Returns { error } on the first problem.
function collectQuestions() {
  const out = [];
  const editors = [
    ...document.querySelectorAll("#question-builder .question-editor"),
  ];
  if (!editors.length) return { error: "Add at least one question." };
  for (let n = 0; n < editors.length; n++) {
    const el = editors[n];
    const label = "Question " + (n + 1);
    const text = el.querySelector(".q-text").value.trim();
    const image =
      el.querySelector(".q-image-slot .img-picker").getUrl() || null;
    const points = Math.min(
      100,
      Math.max(1, Number(el.querySelector(".q-points").value) || 1),
    );
    if (!text) return { error: `${label} needs question text.` };

    if (el.dataset.type === "short") {
      const answers = el
        .querySelector(".q-answers")
        .value.split(";")
        .map((a) => a.trim())
        .filter(Boolean);
      if (!answers.length)
        return { error: `${label} needs at least one accepted answer.` };
      out.push({ type: "short", text, image, answers, points });
    } else {
      const rows = [...el.querySelectorAll(".opt-row")].map((r, i) => ({
        i,
        text: r.querySelector(".option-text").value.trim(),
        image: r.querySelector(".img-picker").getUrl() || null,
      }));
      const checked = Number(
        el.querySelector("input[type=radio]:checked")?.value ?? 0,
      );
      const kept = rows.filter((r) => r.text || r.image);
      if (kept.length < 2)
        return { error: `${label} needs at least two options.` };
      const correct = kept.findIndex((r) => r.i === checked);
      if (correct < 0)
        return { error: `${label}: the correct option can't be blank.` };
      out.push({
        type: "mc",
        text,
        image,
        options: kept.map((r) => ({ text: r.text, image: r.image })),
        correct,
        points,
      });
    }
  }
  return { questions: out };
}

$("create-exam-form").onsubmit = async (e) => {
  e.preventDefault();
  if (document.querySelector("#question-builder .img-picker[data-busy]")) {
    toast("Please wait for images to finish uploading.");
    return;
  }
  const { questions, error } = collectQuestions();
  if (error) {
    toast(error);
    return;
  }
  const exam = {
    id: crypto.randomUUID(),
    title: $("exam-title").value.trim(),
    instructions: $("exam-instructions").value.trim(),
    duration: Number($("exam-duration").value),
    passing: Number($("exam-passing").value),
    questions,
    createdBy: state.user.id,
    createdByName: state.user.user_metadata?.full_name || state.user.email,
  };
  const submitBtn = $("create-exam-form").querySelector("[type=submit]");
  submitBtn.disabled = true;
  try {
    await persistExam(exam);
    closeQuizModal(true);
    await loadData();
    toast("Examination published. Use “Copy link” to share it.");
  } catch (err) {
    console.error(err);
    toast("Could not publish exam.");
  } finally {
    submitBtn.disabled = false;
  }
};

/* ---------- taking an exam ---------- */
function startExam(exam) {
  if (!exam) return;
  state.activeExam = exam;
  state.answers = {};
  state.warnings = 0;
  state.submitted = false;
  state.startedAt = Date.now();
  state.warningOpen = false;
  hide("app");
  hide("public-start");
  show("exam-screen");
  $("active-exam-title").textContent = exam.title;
  $("exam-student-name").textContent = state.publicMode
    ? "Taking as: " + state.publicStudent.name
    : "";
  $("exam-instructions-display").textContent =
    exam.instructions ||
    "Answer all questions. Your progress is saved as you go.";
  $("warning-count").textContent = "0 / 2";
  $("warning-fill").style.width = "0%";
  $("answer-progress").textContent = "0 answered";
  $("exam-questions").innerHTML = exam.questions
    .map((q, i) => {
      const pts = q.points || 1;
      const head = `<span class="question-number">QUESTION ${i + 1} · ${pts} PT${pts === 1 ? "" : "S"}</span><h3>${safe(q.text)}</h3>${imgTag(q.image, "q-image")}`;
      const body =
        q.type === "short"
          ? `<input type="text" class="short-answer" name="answer-${i}" maxlength="300" placeholder="Type your answer" autocomplete="off" spellcheck="false">`
          : (q.options || [])
              .map((o0, j) => {
                const o = optObj(o0);
                return `<label class="answer-option"><input type="radio" name="answer-${i}" value="${j}"><span class="answer-content">${o.text ? `<span>${safe(o.text)}</span>` : ""}${imgTag(o.image, "opt-image-view")}</span></label>`;
              })
              .join("");
      return `<article class="exam-question">${head}${body}</article>`;
    })
    .join("");
  const afterAnswer = () => {
    $("answer-progress").textContent =
      Object.keys(state.answers).length + " answered";
    saveDraft();
  };
  $("exam-questions")
    .querySelectorAll("input")
    .forEach((inp) => {
      const i = Number(inp.name.split("-")[1]);
      if (inp.type === "radio") {
        inp.onchange = () => {
          state.answers[i] = Number(inp.value);
          afterAnswer();
        };
      } else {
        inp.oninput = () => {
          if (inp.value.trim()) state.answers[i] = inp.value;
          else delete state.answers[i];
          afterAnswer();
        };
      }
    });
  $("submit-exam").onclick = () => submitExam("manual");
  $("submit-exam-bottom").onclick = () => submitExam("manual");
  $("exit-exam").onclick = () => {
    if (confirm("Exit this exam? Your current answers will be submitted."))
      submitExam("exit");
  };
  let remaining = exam.duration * 60;
  updateTimer(remaining);
  clearInterval(state.timer);
  state.timer = setInterval(() => {
    remaining--;
    updateTimer(remaining);
    if (remaining <= 0) submitExam("time limit");
  }, 1000);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("copy", onClipboard);
  document.addEventListener("cut", onClipboard);
  document.addEventListener("paste", onClipboard);
  window.addEventListener("beforeunload", onBeforeUnload);
}
function updateTimer(s) {
  s = Math.max(0, s);
  $("timer").textContent =
    String(Math.floor(s / 60)).padStart(2, "0") +
    ":" +
    String(s % 60).padStart(2, "0");
}
function saveDraft() {
  if (!state.activeExam) return;
  const key = "fw_draft_" + state.activeExam.id;
  saveLocal(key, {
    answers: state.answers,
    studentId: state.user?.id || null,
    studentName: state.publicStudent?.name || null,
    savedAt: Date.now(),
  });
}
function onVisibility() {
  if (document.hidden)
    warn(
      "Tab or window change",
      "You switched away from the examination. Please return to the exam tab.",
    );
}
function onClipboard(e) {
  e.preventDefault();
  warn(
    "Clipboard activity detected",
    "Copying, cutting, or pasting is disabled during this examination.",
  );
}
function onBeforeUnload(e) {
  if (state.activeExam && !state.submitted) {
    saveDraft();
    e.preventDefault();
    e.returnValue =
      "Your exam is in progress. Your latest saved answers may be recovered.";
    return e.returnValue;
  }
}
function warn(title, message) {
  if (state.submitted || state.warningOpen) return;
  state.warnings++;
  $("warning-count").textContent = state.warnings + " / 2";
  $("warning-fill").style.width = state.warnings * 50 + "%";
  $("warning-title").textContent = title;
  $("warning-message").textContent = message;
  $("warning-tally").textContent = "Warning " + state.warnings + " of 2";
  state.warningOpen = true;
  show("warning-modal");
  if (state.warnings >= 2) {
    $("dismiss-warning").textContent = "Submit examination";
    $("dismiss-warning").onclick = () => submitExam("two warnings");
  } else {
    $("dismiss-warning").textContent = "I understand — return to exam";
    $("dismiss-warning").onclick = () => {
      hide("warning-modal");
      state.warningOpen = false;
    };
  }
}

function gradeLocally(exam) {
  let points = 0,
    max = 0,
    correct = 0;
  exam.questions.forEach((q, i) => {
    const pts = q.points || 1;
    max += pts;
    const ans = state.answers[i];
    let ok = false;
    if (q.type === "short") {
      const given = normAnswer(ans);
      ok = !!given && (q.answers || []).some((a) => normAnswer(a) === given);
    } else {
      ok = ans === q.correct;
    }
    if (ok) {
      points += pts;
      correct++;
    }
  });
  return {
    points,
    max_points: max,
    correct,
    total: exam.questions.length,
    percentage: max ? Math.round((points / max) * 100) : 0,
    passing: exam.passing,
  };
}

async function submitExam(reason) {
  if (!state.activeExam || state.submitted) return;
  state.submitted = true;
  clearInterval(state.timer);
  document.removeEventListener("visibilitychange", onVisibility);
  document.removeEventListener("copy", onClipboard);
  document.removeEventListener("cut", onClipboard);
  document.removeEventListener("paste", onClipboard);
  window.removeEventListener("beforeunload", onBeforeUnload);
  hide("warning-modal");

  const exam = state.activeExam;
  const status = statusLabel(reason);
  let result = null;

  if (state.publicMode && !state.localMode) {
    // Shared-link student: the server grades the answers and stores the row.
    const args = {
      p_exam_id: exam.id,
      p_name: state.publicStudent.name,
      p_info: state.publicStudent.info || null,
      p_answers: state.answers,
      p_warnings: state.warnings,
      p_reason: reason,
    };
    try {
      const { data, error } = await supabase.rpc("submit_public_exam", args);
      if (error) throw error;
      result = data;
    } catch (e) {
      console.error(e);
      saveLocal("fw_pending_public", [
        ...getLocal("fw_pending_public", []),
        args,
      ]);
      toast(
        "Network issue: your answers were saved on this device and will sync next time you open this link.",
      );
    }
  } else {
    // Signed-in student or local/demo mode: grade here and store.
    result = gradeLocally(exam);
    const sub = {
      id: crypto.randomUUID(),
      examId: exam.id,
      examTitle: exam.title,
      studentId: state.publicMode ? null : state.user.id,
      studentName: state.publicMode
        ? state.publicStudent.name
        : state.user.user_metadata?.full_name || "",
      studentInfo: state.publicMode ? state.publicStudent.info : "",
      studentEmail: state.publicMode ? "" : state.user.email,
      answers: state.answers,
      points: result.points,
      maxPoints: result.max_points,
      correct: result.correct,
      total: result.total,
      percentage: result.percentage,
      status,
      warnings: state.warnings,
      reason,
      submittedAt: Date.now(),
    };
    try {
      await persistSubmission(sub);
    } catch (e) {
      console.error(e);
      saveLocal("fw_pending_submissions", [
        ...getLocal("fw_pending_submissions", []),
        sub,
      ]);
      toast(
        "Network issue: saved submission on this device; reconnect and retry sync.",
      );
    }
  }

  saveLocal("fw_draft_" + exam.id, null);
  showResult(exam, result, status);
  state.activeExam = null;
}

function showResult(exam, result, status) {
  $("result-close").textContent = state.publicMode
    ? "Finish"
    : "Back to dashboard";
  if (result) {
    const passed = result.percentage >= (result.passing ?? exam.passing);
    $("result-heading").textContent = passed ? "Well done!" : "Exam completed";
    $("result-score").textContent = result.percentage + "%";
    $("result-detail").textContent =
      `${status}. ${result.points} of ${result.max_points} points. Passing score: ${result.passing ?? exam.passing}%.`;
    $("result-correct").textContent = result.correct;
    $("result-total").textContent = result.total;
    $("result-points").textContent = result.points;
  } else {
    $("result-heading").textContent = "Answers saved";
    $("result-score").textContent = "—";
    $("result-detail").textContent =
      "We couldn't reach the server. Your answers are saved on this device and will be sent next time you open this link.";
    $("result-correct").textContent = "—";
    $("result-total").textContent = exam.questions.length;
    $("result-points").textContent = "—";
  }
  show("result-modal");
}

$("result-close").onclick = () => {
  hide("result-modal");
  hide("exam-screen");
  if (state.publicMode) {
    show("public-done");
    return;
  }
  show("app");
  loadData();
};

/* ---------- public (shared link) flow ---------- */
function showPublicError(msg) {
  $("public-title").textContent = "Exam unavailable";
  $("public-error").textContent = msg;
  show("public-error");
}
async function flushPendingPublic() {
  if (state.localMode) return;
  const pending = getLocal("fw_pending_public", []);
  if (!pending.length) return;
  const rest = [];
  for (const args of pending) {
    try {
      const { error } = await supabase.rpc("submit_public_exam", args);
      if (error) rest.push(args);
    } catch {
      rest.push(args);
    }
  }
  saveLocal("fw_pending_public", rest);
}
async function bootPublic() {
  hide("welcome");
  hide("app");
  hide("sign-in");
  hide("sign-out");
  $("user-label").textContent = "";
  show("public-start");
  try {
    let exam = null;
    if (state.localMode) {
      exam =
        getLocal("fw_exams", sampleExams).find((e) => e.id === publicExamId) ||
        null;
    } else {
      const { data, error } = await supabase.rpc("get_public_exam", {
        p_exam_id: publicExamId,
      });
      if (error) throw error;
      exam = data || null;
    }
    if (!exam) {
      showPublicError(
        "This exam link is not valid, or the exam is no longer available.",
      );
      return;
    }
    state.publicExam = exam;
    $("public-title").textContent = exam.title;
    $("public-instructions").textContent =
      exam.instructions || "Answer all questions before time runs out.";
    $("public-duration").textContent = "◷ " + exam.duration + " min";
    $("public-count").textContent =
      "▤ " + (exam.questions?.length || 0) + " questions";
    show("public-meta");
    show("public-form");
    $("public-name").focus();
    flushPendingPublic();
  } catch (e) {
    console.error(e);
    showPublicError(
      "We couldn't load this exam. Check the link and your connection, then try again.",
    );
  }
}
$("public-form").onsubmit = (e) => {
  e.preventDefault();
  const name = $("public-name").value.trim();
  if (!name) {
    toast("Please enter your name.");
    return;
  }
  state.publicStudent = { name, info: $("public-info").value.trim() };
  startExam(state.publicExam);
};

/* ---------- boot ---------- */
if (state.publicMode) {
  bootPublic();
} else if (SUPABASE_ENABLED) {
  supabase.auth.onAuthStateChange((_event, session) =>
    setUser(session?.user || null),
  );
  supabase.auth.getSession().then(({ data, error }) => {
    if (error) console.error(error);
    setUser(data.session?.user || null);
  });
} else {
  setUser(DEMO_USER);
  $("dashboard-title").textContent = "Student dashboard";
  $("dashboard-subtitle").textContent =
    "Demo mode — sign-in and data are local only.";
  $("role-switch-wrap").classList.remove("hidden");
  $("student-view").classList.remove("hidden");
  $("teacher-view").classList.add("hidden");
}
