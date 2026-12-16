const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const INTERESTS = ["AI & tech", "Coding", "Business", "Money", "Games", "Entertainment", "Music", "Movies", "Sports", "Fitness", "Health", "Study", "Career", "Languages", "Travel", "Food", "Fashion", "Science", "News", "Writing", "Design", "Photography", "Startups", "Self-growth"];

const state = {
  me: null, roles: [], mode: "adults", chat: null, tasks: [], news: [], report: null,
  knowledge: [], authMode: "login", age: "", interests: new Set(), view: "chat",
  shownNews: new Set(), pollTimer: null, sending: false
};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
    body: opts.body && typeof opts.body !== "string" ? JSON.stringify(opts.body) : opts.body
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const err = new Error(data.error || "Request failed");
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, ms = 3200) {
  const t = $("#toast");
  t.innerHTML = `<div class="toast-title">${esc(msg)}</div>`;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), ms);
}

function showScreen(name) {
  ["authScreen", "onboardScreen", "appScreen"].forEach((id) => $("#" + id).classList.toggle("hidden", id !== name));
}

// ---------------- Auth ----------------
function setAuthMode(mode) {
  state.authMode = mode;
  $("#tabLogin").classList.toggle("on", mode === "login");
  $("#tabSignup").classList.toggle("on", mode === "signup");
  $("#nameField").classList.toggle("hidden", mode !== "signup");
  $("#authSubmit").textContent = mode === "login" ? "Log in" : "Create account";
  $("#authPassword").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("#authError").classList.add("hidden");
}
$("#tabLogin").onclick = () => setAuthMode("login");
$("#tabSignup").onclick = () => setAuthMode("signup");
$("#authForm").onsubmit = async (e) => {
  e.preventDefault();
  const err = $("#authError");
  err.classList.add("hidden");
  const body = { email: $("#authEmail").value.trim(), password: $("#authPassword").value };
  if (state.authMode === "signup") body.name = $("#authName").value.trim();
  const btn = $("#authSubmit");
  btn.disabled = true;
  try {
    const data = await api(state.authMode === "signup" ? "/api/signup" : "/api/login", { method: "POST", body });
    state.me = data.user;
    state.roles = data.roles || [];
    if (!state.me.profile.ageGroup) showOnboarding();
    else enterApp();
  } catch (ex) {
    err.textContent = ex.message;
    err.classList.remove("hidden");
  } finally { btn.disabled = false; }
};

// ---------------- Onboarding ----------------
function showOnboarding() {
  showScreen("onboardScreen");
  const chips = $("#interestChoices");
  chips.innerHTML = INTERESTS.map((i) => `<button type="button" class="chip" data-interest="${esc(i)}">${esc(i)}</button>`).join("");
  $$("#ageChoices .choice").forEach((b) => b.classList.toggle("on", b.dataset.age === state.age));
  $$("#interestChoices .chip").forEach((b) => b.classList.toggle("on", state.interests.has(b.dataset.interest)));
}
$("#ageChoices").onclick = (e) => {
  const b = e.target.closest(".choice");
  if (!b) return;
  state.age = b.dataset.age;
  $$("#ageChoices .choice").forEach((x) => x.classList.toggle("on", x === b));
};
$("#interestChoices").onclick = (e) => {
  const b = e.target.closest(".chip");
  if (!b) return;
  const v = b.dataset.interest;
  if (state.interests.has(v)) state.interests.delete(v); else state.interests.add(v);
  b.classList.toggle("on", state.interests.has(v));
};
$("#onboardSave").onclick = async () => {
  const err = $("#onboardError");
  err.classList.add("hidden");
  if (!state.age) { err.textContent = "Pick your age group."; err.classList.remove("hidden"); return; }
  if (!state.interests.size) { err.textContent = "Pick at least one interest."; err.classList.remove("hidden"); return; }
  try {
    const data = await api("/api/onboarding", { method: "POST", body: { ageGroup: state.age, interests: [...state.interests] } });
    state.me = data.user;
    state.mode = data.mode;
    enterApp();
  } catch (ex) { err.textContent = ex.message; err.classList.remove("hidden"); }
};

// ---------------- App shell ----------------
const MODE_LABEL = { adults: "Adults", young: "Young", researcher: "Researcher" };
function enterApp() {
  showScreen("appScreen");
  state.mode = state.me.profile.mode || "adults";
  $("#modeBadge").textContent = MODE_LABEL[state.mode] || "Adults";
  $("#adminNav").classList.toggle("hidden", !state.me.isAdmin);
  updateRolePill();
  switchView("chat");
  loadChat();
  loadTasks();
  loadNews();
  loadReport();
  if (state.me.isAdmin) loadKnowledge();
  startNewsPolling();
}
function updateRolePill() {
  const r = state.roles.find((x) => x.id === state.me.roleId) || state.roles[0];
  if (r) $("#rolePill").textContent = `${r.emoji} ${r.name} ▾`;
}
$("#logoutBtn").onclick = async () => {
  try { await api("/api/logout", { method: "POST" }); } catch {}
  state.me = null; state.chat = null;
  clearInterval(state.pollTimer);
  showScreen("authScreen");
  setAuthMode("login");
};

function switchView(view) {
  state.view = view;
  $$(".view").forEach((v) => v.classList.toggle("hidden", v.id !== "view-" + view));
  $$(".nav-btn").forEach((b) => b.classList.toggle("on", b.dataset.view === view));
  if (view === "news") markNewsSeen();
  if (view === "report") loadReport();
  if (view === "admin") loadKnowledge();
  window.scrollTo({ top: 0 });
}
$$(".nav-btn").forEach((b) => b.onclick = () => switchView(b.dataset.view));
$("#rolePill").onclick = () => switchView("roles");

// ---------------- Chat ----------------
function renderMessages() {
  const box = $("#messages");
  const msgs = state.chat?.messages || [];
  if (!msgs.length) {
    box.innerHTML = `<div class="msg bot"><div class="role-tag">Eddie</div>Hi ${esc(state.me?.name || "there")} 👋 I am Eddie. Tell me what is on your mind, or pick a role below. I can research the web, track your tasks and send you a daily report.</div>`;
    return;
  }
  box.innerHTML = msgs.map((m) => {
    if (m.role === "user") return `<div class="msg user">${esc(m.content)}</div>`;
    const role = state.roles.find((r) => r.id === m.roleId);
    const sources = (m.sources || []).length
      ? `<div class="sources">${m.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">🔗 ${esc(s.title)}</a>`).join("")}</div>` : "";
    return `<div class="msg bot"><div class="role-tag">${esc(role ? role.emoji + " " + role.name : "Eddie")}</div>${esc(m.content)}${sources}</div>`;
  }).join("");
  box.scrollIntoView({ block: "end" });
  window.scrollTo({ top: document.body.scrollHeight });
}
async function loadChat() {
  try {
    const data = await api("/api/chat");
    state.chat = data.chat;
    state.mode = data.mode || state.mode;
    renderMessages();
  } catch (e) { if (e.status === 401) return showScreen("authScreen"); }
}
function showSuggestion(s) {
  const wrap = $("#suggestionWrap");
  if (!s) { wrap.classList.add("hidden"); wrap.innerHTML = ""; return; }
  wrap.innerHTML = `<button type="button" id="suggestBtn">${esc(s.emoji || "🎭")} ${esc(s.text)}</button>`;
  wrap.classList.remove("hidden");
  $("#suggestBtn").onclick = async () => {
    try {
      const data = await api("/api/role", { method: "POST", body: { roleId: s.roleId } });
      state.me = data.user;
      updateRolePill();
      wrap.classList.add("hidden");
      toast(`Eddie is now your ${s.name.toLowerCase()}.`);
      loadChat();
    } catch (e) { toast(e.message); }
  };
}
$("#chatForm").onsubmit = async (e) => {
  e.preventDefault();
  if (state.sending) return;
  const input = $("#chatInput");
  const message = input.value.trim();
  if (!message) return;
  state.sending = true;
  input.value = "";
  $("#sendBtn").disabled = true;
  $("#eddieSvg").classList.add("talking");
  $("#charStatus").textContent = "Thinking…";
  showSuggestion(null);
  const box = $("#messages");
  box.insertAdjacentHTML("beforeend", `<div class="msg user">${esc(message)}</div><div class="msg bot" id="typingMsg"><div class="typing"><i></i><i></i><i></i></div></div>`);
  window.scrollTo({ top: document.body.scrollHeight });
  try {
    const data = await api("/api/chat", { method: "POST", body: { message, research: $("#researchToggle").checked } });
    state.chat = data.chat;
    state.mode = data.mode || state.mode;
    $("#modeBadge").textContent = MODE_LABEL[state.mode] || "Adults";
    renderMessages();
    showSuggestion(data.suggestion);
    loadTasks();
  } catch (ex) {
    const t = $("#typingMsg");
    if (t) t.innerHTML = `<div class="role-tag">Eddie</div>Sorry, I could not answer just now. ${esc(ex.message)}`;
  } finally {
    state.sending = false;
    $("#sendBtn").disabled = false;
    $("#eddieSvg").classList.remove("talking");
    $("#charStatus").textContent = "Here with you";
  }
};
$("#newChatBtn").onclick = async () => {
  try {
    const data = await api("/api/chat/new", { method: "POST" });
    state.chat = data.chat;
    showSuggestion(null);
    renderMessages();
  } catch (e) { toast(e.message); }
};

// ---------------- Roles ----------------
function renderRoles() {
  const grid = $("#roleGrid");
  grid.innerHTML = state.roles.map((r) => `<button type="button" class="role-card ${r.id === state.me.roleId ? "on" : ""}" data-role="${esc(r.id)}">
    <div class="emoji">${esc(r.emoji)}</div><strong>${esc(r.name)}</strong><span>${esc(r.tagline || "")}</span>
  </button>`).join("");
}
$("#roleGrid").onclick = async (e) => {
  const b = e.target.closest(".role-card");
  if (!b) return;
  try {
    const data = await api("/api/role", { method: "POST", body: { roleId: b.dataset.role } });
    state.me = data.user;
    updateRolePill();
    renderRoles();
    toast(`Eddie is now your ${data.role.name.toLowerCase()}.`);
    switchView("chat");
    loadChat();
  } catch (ex) { toast(ex.message); }
};

// ---------------- Tasks ----------------
function renderTasks() {
  const list = $("#taskList");
  if (!state.tasks.length) { list.innerHTML = `<div class="empty">No tasks or goals yet. Add one above.</div>`; return; }
  list.innerHTML = state.tasks.map((t) => `<div class="item ${t.done ? "done" : ""}">
    <input type="checkbox" data-task="${esc(t.id)}" ${t.done ? "checked" : ""} />
    <div class="item-main"><div class="item-title">${t.kind === "goal" ? "🎯 " : "✅ "}${esc(t.title)}</div>
    <div class="item-sub">${t.kind === "goal" ? "Goal" : "Task"}${t.done ? " · done" : ""}</div></div>
    <button class="del" data-del-task="${esc(t.id)}" type="button" title="Delete">✕</button>
  </div>`).join("");
}
async function loadTasks() {
  try { const d = await api("/api/tasks"); state.tasks = d.tasks || []; renderTasks(); } catch {}
}
$("#taskForm").onsubmit = async (e) => {
  e.preventDefault();
  const title = $("#taskTitle").value.trim();
  if (!title) return;
  try {
    const d = await api("/api/tasks", { method: "POST", body: { title, kind: $("#taskKind").value } });
    state.tasks = d.tasks; $("#taskTitle").value = ""; renderTasks();
  } catch (ex) { toast(ex.message); }
};
$("#taskList").onclick = async (e) => {
  const cb = e.target.closest("input[data-task]");
  const del = e.target.closest("button[data-del-task]");
  try {
    if (cb) {
      const d = await api("/api/tasks/" + cb.dataset.task, { method: "PATCH", body: { done: cb.checked } });
      state.tasks = d.tasks; renderTasks();
    } else if (del) {
      const d = await api("/api/tasks/" + del.dataset.delTask, { method: "DELETE" });
      state.tasks = d.tasks; renderTasks();
    }
  } catch (ex) { toast(ex.message); }
};

// ---------------- News ----------------
function renderNews() {
  const list = $("#newsList");
  if (!state.news.length) { list.innerHTML = `<div class="empty">No news yet. Tap refresh or check again in a moment.</div>`; return; }
  list.innerHTML = state.news.map((n) => `<div class="item">
    <div class="item-main">
      <div class="item-title"><a href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.title)}</a></div>
      <div class="item-sub">${esc(n.source || "")} · ${esc((n.summary || "").slice(0, 150))}</div>
    </div>
  </div>`).join("");
}
async function loadNews() {
  try {
    const d = await api("/api/news");
    state.news = d.items || [];
    renderNews();
    updateNewsDot();
  } catch {}
}
function updateNewsDot() {
  const unread = state.news.filter((n) => !n.seen).length;
  $("#newsDot").classList.toggle("hidden", unread === 0);
}
async function markNewsSeen() {
  const links = state.news.filter((n) => !n.seen).map((n) => n.link);
  if (!links.length) return;
  state.news.forEach((n) => { n.seen = true; });
  updateNewsDot();
  try { await api("/api/news/seen", { method: "POST", body: { links } }); } catch {}
}
$("#enablePush").onclick = async () => {
  if (!("Notification" in window)) { toast("This browser does not support pop-ups."); return; }
  const p = await Notification.requestPermission();
  $("#enablePush").textContent = p === "granted" ? "Pop-ups on" : "Pop-ups blocked";
  if (p === "granted") toast("News pop-ups are on.");
};
function showNewsPopup(item) {
  const t = $("#toast");
  t.innerHTML = `<div class="toast-kicker">This happened today</div>
    <div class="toast-title">${esc(item.title)}</div>
    <div class="toast-actions"><button type="button" id="toastDismiss">Dismiss</button><button type="button" class="open" id="toastOpen">Read</button></div>`;
  t.classList.remove("hidden");
  const close = () => { t.classList.add("hidden"); api("/api/news/seen", { method: "POST", body: { links: [item.link] } }).catch(() => {}); };
  $("#toastDismiss").onclick = close;
  $("#toastOpen").onclick = () => { window.open(item.link, "_blank", "noopener"); close(); };
  if ("Notification" in window && Notification.permission === "granted") {
    try { new Notification("Eddie · This happened today", { body: item.title }); } catch {}
  }
}
function startNewsPolling() {
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(async () => {
    if (!state.me) return;
    try {
      const d = await api("/api/news");
      state.news = d.items || [];
      renderNews();
      updateNewsDot();
      const fresh = state.news.find((n) => !n.seen && !state.shownNews.has(n.link));
      if (fresh && state.view !== "news") {
        state.shownNews.add(fresh.link);
        showNewsPopup(fresh);
      }
    } catch {}
  }, 45000);
}

// ---------------- Report ----------------
function renderReport() {
  const box = $("#reportBox");
  const r = state.report;
  if (!r) { box.innerHTML = `<div class="empty">No report yet. Tap "Generate now" for today's summary.</div>`; return; }
  box.innerHTML = `<div class="card">
    <div class="muted" style="font-size:.78rem">${esc(r.date)}</div>
    <p style="margin-top:8px">${esc(r.summary)}</p>
    <div class="report-stat">
      <div class="stat"><strong>${(r.done || []).length}</strong><span>Done today</span></div>
      <div class="stat"><strong>${(r.open || []).length}</strong><span>Open items</span></div>
      <div class="stat"><strong>${r.goals?.done || 0}/${r.goals?.total || 0}</strong><span>Goals</span></div>
    </div>
    ${(r.done || []).length ? `<div class="item-sub"><strong>Finished:</strong> ${esc(r.done.join(", "))}</div>` : ""}
    ${(r.open || []).length ? `<div class="item-sub" style="margin-top:6px"><strong>Still open:</strong> ${esc(r.open.join(", "))}</div>` : ""}
    ${r.news ? `<div class="item-sub" style="margin-top:6px"><strong>Top news:</strong> ${esc(r.news)}</div>` : ""}
  </div>`;
}
async function loadReport() {
  try { const d = await api("/api/report"); state.report = d.report; renderReport(); } catch {}
}
$("#genReport").onclick = async () => {
  try { const d = await api("/api/report/generate", { method: "POST" }); state.report = d.report; renderReport(); toast("Daily report ready."); }
  catch (ex) { toast(ex.message); }
};

// ---------------- Developer box ----------------
function renderKnowledge() {
  const list = $("#knowledgeList");
  if (!state.knowledge.length) { list.innerHTML = `<div class="empty">Knowledge store is empty. Add a topic above.</div>`; return; }
  list.innerHTML = state.knowledge.map((k) => `<div class="item">
    <div class="item-main"><div class="item-title">${esc(k.topic)}</div>
    <div class="item-sub">${esc((k.summary || "").slice(0, 220))}${(k.summary || "").length > 220 ? "…" : ""}</div>
    ${(k.sources || []).length ? `<div class="item-sub">${k.sources.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join(" · ")}</div>` : ""}
    </div>
    <button class="del" data-del-k="${esc(k.id)}" type="button">✕</button>
  </div>`).join("");
}
async function loadKnowledge() {
  if (!state.me?.isAdmin) return;
  try { const d = await api("/api/admin/knowledge"); state.knowledge = d.knowledge || []; renderKnowledge(); } catch {}
}
$("#knowledgeForm").onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector("button[type=submit]");
  const body = { topic: $("#kTopic").value.trim(), info: $("#kInfo").value.trim(), url: $("#kUrl").value.trim() };
  if (!body.topic && !body.info) { toast("Add a topic or paste information."); return; }
  btn.disabled = true; btn.textContent = "Researching…";
  try {
    const d = await api("/api/admin/knowledge", { method: "POST", body });
    state.knowledge = d.knowledge || [];
    renderKnowledge();
    $("#kTopic").value = ""; $("#kInfo").value = ""; $("#kUrl").value = "";
    toast("Added to knowledge store.");
  } catch (ex) { toast(ex.message); }
  finally { btn.disabled = false; btn.textContent = "Add to knowledge store"; }
};
$("#knowledgeList").onclick = async (e) => {
  const del = e.target.closest("button[data-del-k]");
  if (!del) return;
  try { const d = await api("/api/admin/knowledge/" + del.dataset.delK, { method: "DELETE" }); state.knowledge = d.knowledge || []; renderKnowledge(); }
  catch (ex) { toast(ex.message); }
};

// ---------------- Boot ----------------
(async function boot() {
  setAuthMode("login");
  try {
    const data = await api("/api/me");
    state.me = data.user;
    state.roles = data.roles || [];
    state.mode = data.mode || "adults";
    if (!state.me.profile.ageGroup) showOnboarding();
    else enterApp();
  } catch {
    showScreen("authScreen");
  }
})();
