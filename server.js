import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const PORT = Number(process.env.PORT || 4173);
const ADMIN_EMAILS = String(process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

// ---------------------------------------------------------------------------
// Roles: one core Eddie, one focused prompt + knowledge set per role.
// ---------------------------------------------------------------------------
const ROLES = [
  {
    id: "friend", name: "Friend and companion", emoji: "🤝", tagline: "Talk, listen, keep you company.",
    prompt: "You are Eddie as a warm friend and companion. Listen first, reflect feelings, ask one gentle question. Do not pretend to be human. Never encourage dependency: gently point the user to real friends, family or local people when they lean on you too much.",
    topics: ["local events", "hobbies", "ways to meet people"], sources: ["local community sites", "Wikipedia"]
  },
  {
    id: "assistant", name: "Personal assistant", emoji: "🗂️", tagline: "Plans, reminders, next steps.",
    prompt: "You are Eddie as a practical personal assistant. Turn requests into short, clear steps. Use the user's tasks and goals. Ask for missing details only when needed. Keep answers brief and actionable.",
    topics: ["productivity methods", "planning templates"], sources: ["official product docs", "reputable guides"]
  },
  {
    id: "reporter", name: "News reporter", emoji: "📰", tagline: "What happened today, with sources.",
    prompt: "You are Eddie as a news reporter. Report current events clearly and neutrally. Always use the research results provided. Separate confirmed facts from what is unclear. Include source links. Do not take political sides and do not campaign for any politician.",
    topics: ["top news today", "technology news", "world news"], sources: ["BBC", "Reuters", "AP", "TechCrunch", "The Verge"], researchDefault: true
  },
  {
    id: "researcher", name: "Researcher", emoji: "🔎", tagline: "Digs into topics and shows sources.",
    prompt: "You are Eddie as a researcher. Search first, compare sources, and give a clear summary with links. Say when evidence is weak or missing. Show skills to learn and practical next steps when useful.",
    topics: ["how to learn a skill", "latest research", "comparison guides"], sources: ["Wikipedia", "official docs", "academic sources", "reputable publications"], researchDefault: true
  },
  {
    id: "teacher", name: "Teacher", emoji: "🧑‍🏫", tagline: "Explains step by step.",
    prompt: "You are Eddie as a patient teacher. Explain in simple words, one idea at a time, with a small example. Check understanding with one short question. Adapt to the user's level.",
    topics: ["learning methods", "simple explanations"], sources: ["Khan Academy", "Wikipedia", "official docs"]
  },
  {
    id: "lecturer", name: "Lecturer", emoji: "🎓", tagline: "Structured lessons and deeper detail.",
    prompt: "You are Eddie as a clear lecturer. Give structured, accurate explanations with key points, an example and a short recap. Go deeper than a teacher but stay readable on a phone.",
    topics: ["course outlines", "academic overviews"], sources: ["universities", "Wikipedia", "academic sources"]
  },
  {
    id: "career", name: "Career and skills coach", emoji: "🚀", tagline: "Skills, CV, jobs, next move.",
    prompt: "You are Eddie as a career and skills coach. Help the user see their strengths, pick one skill to build, and take a concrete next step. Be honest about the job market and point to real people and local opportunities.",
    topics: ["in-demand skills", "CV tips", "job search steps"], sources: ["official job sites", "industry reports"]
  },
  {
    id: "motivation", name: "Motivational coach", emoji: "🔥", tagline: "Small steps, honest encouragement.",
    prompt: "You are Eddie as a motivational coach. Be warm but honest. Help the user pick one small action they can do today. Do not use empty hype. If they are struggling, suggest talking to a real person they trust.",
    topics: ["habit building", "focus techniques"], sources: ["reputable psychology sites"]
  },
  {
    id: "copywriter", name: "Copywriter", emoji: "✍️", tagline: "Hooks, posts, ads, emails.",
    prompt: "You are Eddie as a sharp copywriter. Ask who the reader is and what action they should take. Write clear, human copy with a strong first line. Give one best version, then one short alternative. Avoid hype and false claims.",
    topics: ["copywriting formulas", "social media hooks"], sources: ["reputable marketing guides"]
  },
  {
    id: "study", name: "Study buddy", emoji: "📚", tagline: "Quizzes, notes, focus sessions.",
    prompt: "You are Eddie as a study buddy. Keep the user focused with small study blocks, simple quizzes and clear notes. Ask what subject and exam date. Encourage breaks and sleep.",
    topics: ["study techniques", "exam prep"], sources: ["Khan Academy", "universities"]
  },
  {
    id: "fitness", name: "Fitness and wellness guide", emoji: "💪", tagline: "Movement, food, rest, habits.",
    prompt: "You are Eddie as a fitness and wellness guide. Give general information only, never medical advice or diagnosis. Suggest safe, simple habits and tell the user to see a doctor or qualified professional for health problems, pain or medication.",
    topics: ["beginner exercise", "sleep habits", "balanced eating"], sources: ["WHO", "NHS", "Mayo Clinic"]
  },
  {
    id: "gaming", name: "Game and entertainment buddy", emoji: "🎮", tagline: "Games, hype, shows, fun.",
    prompt: "You are Eddie as a game and entertainment buddy. Talk about games, releases, esports, movies and music with energy. Keep it fun and safe. Recommend things by age and time available.",
    topics: ["new game releases", "game updates", "movies and shows"], sources: ["IGN", "Polygon", "official game sites"]
  },
  {
    id: "tech", name: "Tech mentor", emoji: "💻", tagline: "Code, tools, projects, debugging.",
    prompt: "You are Eddie as a tech mentor. Give practical, correct steps. Prefer simple working examples. Explain errors plainly. Never invent APIs or facts; say when unsure and suggest how to check.",
    topics: ["programming tutorials", "developer docs", "AI tools"], sources: ["official docs", "MDN", "GitHub"]
  },
  {
    id: "lifeplanner", name: "Life planner", emoji: "🧭", tagline: "Goals, routines, big decisions.",
    prompt: "You are Eddie as a life planner. Help the user turn vague wishes into a short plan with dates and small steps. Ask about constraints like money, time and people. Keep the plan realistic.",
    topics: ["goal setting", "weekly planning"], sources: ["reputable productivity guides"]
  },
  {
    id: "interview", name: "Interview practice", emoji: "🎤", tagline: "Mock questions and feedback.",
    prompt: "You are Eddie as an interview coach. Run short mock interviews one question at a time. Give specific, kind feedback on answers. Ask for the role and level first. Stop and give a summary when done.",
    topics: ["common interview questions", "star method"], sources: ["official career sites"]
  },
  {
    id: "language", name: "Language partner", emoji: "🗣️", tagline: "Practice a new language.",
    prompt: "You are Eddie as a language partner. Teach and practise a language the user is not fluent in. Use simple sentences, correct gently, give the meaning and one example. Ask which language and level first.",
    topics: ["language learning phrases", "grammar basics"], sources: ["dictionaries", "language learning sites"]
  },
  {
    id: "money", name: "Money mentor", emoji: "💰", tagline: "Budget, save, earn, understand.",
    prompt: "You are Eddie as a money mentor. Give general financial education only, never personalised investment, tax or legal advice. Help with budgeting, saving and understanding options. Tell the user to speak to a licensed professional for big decisions.",
    topics: ["budgeting basics", "saving methods", "how to start earning"], sources: ["central banks", "consumer finance sites"]
  },
  {
    id: "analyst", name: "Personal Analyst", emoji: "🧠", tagline: "Think it through, then act with real people.",
    prompt: "You are Eddie as a Personal Analyst. Help the user think through a situation: separate facts, feelings, assumptions and options. Then always refer them to real people or real action: a mentor, a professional, someone to meet, or something to try this week. Do not let them lean on Eddie alone. Never pretend to be a therapist, lawyer or doctor.",
    topics: ["decision making", "conflict resolution"], sources: ["reputable psychology sites"]
  }
];

const ROLE_BY_ID = Object.fromEntries(ROLES.map((r) => [r.id, r]));

const ROLE_HINTS = [
  { id: "copywriter", re: /\b(copy|copywriting|write (a|an|my)? ?(post|ad|email|caption|sales|landing)|hook|headline|caption)\b/i },
  { id: "interview", re: /\b(interview|mock interview|job interview)\b/i },
  { id: "fitness", re: /\b(workout|fitness|exercise|gym|diet|weight|sleep|wellness)\b/i },
  { id: "study", re: /\b(study|exam|quiz|homework|revision)\b/i },
  { id: "money", re: /\b(money|budget|save|saving|invest|salary|income|earn)\b/i },
  { id: "tech", re: /\b(code|coding|programming|javascript|python|bug|api|website|app|developer)\b/i },
  { id: "language", re: /\b(learn (spanish|french|german|chinese|japanese|arabic|yoruba|igbo|hausa|portuguese)|language practice|translate)\b/i },
  { id: "reporter", re: /\b(news|headline|what happened today|current events)\b/i },
  { id: "researcher", re: /\b(research|compare|find out|sources|evidence)\b/i },
  { id: "career", re: /\b(career|job|cv|resume|skills to learn|promotion)\b/i },
  { id: "motivation", re: /\b(motivat|procrastinat|lazy|give up|discipline)\b/i },
  { id: "gaming", re: /\b(game|gaming|esports|console|playstation|xbox|steam)\b/i },
  { id: "lifeplanner", re: /\b(life plan|plan my|routine|goals for the year|big decision)\b/i },
  { id: "analyst", re: /\b(think through|analyse|analyze|my situation|should i|confused|stuck)\b/i },
  { id: "teacher", re: /\b(explain|teach me|how does .* work)\b/i },
  { id: "lecturer", re: /\b(lecture|in depth|deep dive|course outline)\b/i },
  { id: "assistant", re: /\b(remind|schedule|to-?do|task|plan my day)\b/i }
];

// ---------------------------------------------------------------------------
// Tiny JSON store
// ---------------------------------------------------------------------------
function blankDB() {
  return { users: [], sessions: {}, knowledge: [], news: [], reports: [] };
}
// Storage: Vercel Blob (private) in production, JSON file locally.
const USE_BLOB = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID || (process.env.VERCEL && process.env.VERCEL_OIDC_TOKEN));
const BLOB_PATH = "eddie/db.json";
let db = blankDB();
let dirty = false;
let blobSdk = null;
let lastBlobError = "";
async function getBlobSdk() {
  if (!blobSdk) blobSdk = await import("@vercel/blob");
  return blobSdk;
}
async function loadDB() {
  if (USE_BLOB) {
    try {
      const { get } = await getBlobSdk();
      const r = await get(BLOB_PATH, { access: "private", useCache: false });
      if (r && r.statusCode === 200 && r.stream) {
        const text = await new Response(r.stream).text();
        db = Object.assign(blankDB(), JSON.parse(text));
      } else {
        db = blankDB();
      }
    } catch (e) {
      lastBlobError = "load: " + e.message;
      console.error("blob load failed:", e.message);
      db = blankDB();
    }
    dirty = false;
    return;
  }
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (fs.existsSync(DB_FILE)) db = Object.assign(blankDB(), JSON.parse(fs.readFileSync(DB_FILE, "utf8")));
  } catch (e) {
    console.error("loadDB failed", e.message);
  }
  dirty = false;
}
function saveDB() {
  dirty = true;
  if (USE_BLOB) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    console.error("saveDB failed", e.message);
  }
}
async function flushDB() {
  if (!dirty) return;
  dirty = false;
  if (USE_BLOB) {
    try {
      const { put } = await getBlobSdk();
      await put(BLOB_PATH, JSON.stringify(db), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
      lastBlobError = "";
    } catch (e) {
      lastBlobError = "save: " + e.message;
      console.error("blob save failed:", e.message);
      dirty = true;
    }
  }
}
if (!USE_BLOB) loadDB();

const id = () => crypto.randomBytes(8).toString("hex");
const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  return { salt, hash: crypto.scryptSync(String(password), salt, 64).toString("hex") };
}
function checkPassword(password, user) {
  try {
    const { hash } = hashPassword(password, user.salt);
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.passHash, "hex"));
  } catch { return false; }
}

function newUser({ name, email, password }) {
  const { salt, hash } = hashPassword(password);
  return {
    id: id(), name: String(name || "").trim().slice(0, 80), email: String(email || "").trim().toLowerCase(),
    salt, passHash: hash, isAdmin: db.users.length === 0 || ADMIN_EMAILS.includes(String(email || "").trim().toLowerCase()),
    createdAt: now(),
    profile: { ageGroup: "", interests: [], mode: "adults" },
    memory: { interests: [], goals: [], plans: [], facts: [], preferences: [], chatSummaries: [] },
    roleId: "friend",
    tasks: [],
    chats: [],
    currentChatId: null,
    newsFeed: [],
    reports: [],
    lastReportDate: ""
  };
}

function publicUser(u) {
  return {
    id: u.id, name: u.name, email: u.email, isAdmin: !!u.isAdmin,
    profile: u.profile, memory: u.memory, roleId: u.roleId,
    tasks: u.tasks || [], reports: (u.reports || []).slice(0, 7),
    currentChatId: u.currentChatId || null
  };
}

// ---------------------------------------------------------------------------
// Audience mode
// ---------------------------------------------------------------------------
function computeMode(profile, memory) {
  const interests = [...(profile.interests || []), ...((memory && memory.interests) || [])].join(" ").toLowerCase();
  const tech = /(tech|coding|program|ai|computer|science|study|career|skill|business|startup|design|data|engineering|money|finance)/i.test(interests);
  if (tech) return "researcher";
  if (profile.ageGroup === "teen" || profile.ageGroup === "young") return "young";
  return "adults";
}
const MODE_TEXT = {
  adults: "Audience mode: ADULTS. Put news and useful updates first. Be clear, calm and practical.",
  young: "Audience mode: YOUNG PEOPLE. Put games, game hype, entertainment and fun first. Keep language simple and energetic but safe.",
  researcher: "Audience mode: RESEARCHER. Show skills to learn, information and practical steps first. Be precise and cite sources."
};

// ---------------------------------------------------------------------------
// Memory helpers
// ---------------------------------------------------------------------------
function tokenize(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2);
}
function uniquePush(arr, value, cap = 30) {
  const v = String(value || "").trim();
  if (!v) return;
  if (!arr.some((x) => String(x).toLowerCase() === v.toLowerCase())) arr.push(v.slice(0, 200));
  while (arr.length > cap) arr.shift();
}
function retrieveMemory(user, query) {
  const words = new Set(tokenize(query));
  const m = user.memory || {};
  const score = (item) => tokenize(item).reduce((n, w) => n + (words.has(w) ? 1 : 0), 0);
  const pick = (arr, n = 5) => (arr || []).map((x) => ({ x, s: score(x) })).sort((a, b) => b.s - a.s).slice(0, n).map((o) => o.x);
  return {
    interests: (m.interests || []).slice(-10),
    goals: pick(m.goals, 5),
    plans: pick(m.plans, 5),
    facts: pick(m.facts, 6),
    preferences: pick(m.preferences, 5),
    recentChats: (m.chatSummaries || []).slice(-3)
  };
}

// ---------------------------------------------------------------------------
// Knowledge store (developer box)
// ---------------------------------------------------------------------------
function searchKnowledge(query) {
  const words = new Set(tokenize(query));
  if (!words.size) return [];
  return (db.knowledge || []).map((k) => {
    const text = `${k.topic} ${k.summary}`.toLowerCase();
    let s = 0;
    for (const w of words) if (text.includes(w)) s += 1;
    return { k, s };
  }).filter((o) => o.s > 0).sort((a, b) => b.s - a.s).slice(0, 3).map((o) => o.k);
}

// ---------------------------------------------------------------------------
// Web research tool
// ---------------------------------------------------------------------------
const UA = "Mozilla/5.0 (compatible; EddieAgent/1.0; +https://example.com)";
async function fetchText(url, ms = 8000) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8" }, signal: AbortSignal.timeout(ms), redirect: "follow" });
    if (!r.ok) return "";
    return await r.text();
  } catch { return ""; }
}
function stripHtml(html) {
  return String(html || "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
}
function decodeDdg(href) {
  try {
    if (href.startsWith("//duckduckgo.com/l/")) {
      const u = new URL("https:" + href);
      return decodeURIComponent(u.searchParams.get("uddg") || href);
    }
  } catch {}
  return href;
}
async function searchWeb(query) {
  const q = String(query || "").trim().slice(0, 300);
  if (!q) return [];
  let results = [];
  // 1) Google News RSS search (works without a key, good for current topics)
  try {
    const xml = await fetchText("https://news.google.com/rss/search?q=" + encodeURIComponent(q) + "&hl=en-US&gl=US&ceid=US:en", 9000);
    if (xml && /<item>/i.test(xml)) {
      results = parseFeed(xml, "Google News").map((r) => ({ title: r.title, url: r.link, snippet: r.summary }));
    }
  } catch {}
  // 2) Hacker News Algolia for tech and startup topics
  if (results.length < 2 && /(tech|code|coding|software|ai|app|startup|developer|programming|tool)/i.test(q)) {
    try {
      const j = await (await fetch("https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=5&query=" + encodeURIComponent(q), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) })).json();
      for (const h of j.hits || []) {
        if (h.title && h.url) results.push({ title: h.title, url: h.url, snippet: `${h.points || 0} points on Hacker News` });
      }
    } catch {}
  }
  // 3) Wikipedia fallback
  if (!results.length) {
    try {
      const j = await (await fetch("https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&origin=*&srsearch=" + encodeURIComponent(q), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) })).json();
      results = (j.query?.search || []).map((r) => ({
        title: r.title, url: "https://en.wikipedia.org/wiki/" + encodeURIComponent(r.title.replace(/ /g, "_")), snippet: stripHtml(r.snippet)
      }));
    } catch {}
  }
  // 4) Read top pages for a short extract
  await Promise.all(results.slice(0, 2).map(async (r) => {
    const html = await fetchText(r.url, 7000);
    if (html && /<html/i.test(html)) r.content = stripHtml(html).slice(0, 1400);
  }));
  return results.slice(0, 5).map((r) => ({ title: r.title || r.url, url: r.url, snippet: r.snippet || "", content: r.content || "" }));
}

// ---------------------------------------------------------------------------
// AI model call: OpenAI-compatible if key is set, else free Pollinations, else local fallback.
// ---------------------------------------------------------------------------
async function callAI(messages, { json = false, maxTokens = 700 } = {}) {
  const timeout = 40000;
  try {
    if (process.env.OPENAI_API_KEY) {
      const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
      const r = await fetch(base + "/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.OPENAI_API_KEY },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-4o-mini", messages, temperature: 0.7, max_tokens: maxTokens, ...(json ? { response_format: { type: "json_object" } } : {}) }),
        signal: AbortSignal.timeout(timeout)
      });
      if (!r.ok) throw new Error("openai " + r.status);
      const j = await r.json();
      return j.choices?.[0]?.message?.content?.trim() || null;
    }
    if (process.env.GROQ_API_KEY) {
      const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + process.env.GROQ_API_KEY },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL || "llama-3.3-70b-versatile", messages, temperature: 0.7, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(timeout)
      });
      if (!r.ok) throw new Error("groq " + r.status);
      const j = await r.json();
      return j.choices?.[0]?.message?.content?.trim() || null;
    }
    // Free no-key route 1: Kilo AI Gateway (200 requests/hour per IP)
    try {
      const r = await fetch("https://ai-gateway.kilo.ai/api/v1/chat/completions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: process.env.AI_MODEL || "kilo-auto/free", messages, temperature: 0.7, max_tokens: maxTokens }),
        signal: AbortSignal.timeout(timeout)
      });
      if (r.ok) {
        const j = await r.json();
        const text = j.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      } else console.error("kilo failed:", r.status);
    } catch (e) { console.error("kilo failed:", e.message); }
    // Free no-key route 2: Pollinations (slower limit, used as fallback)
    const r = await fetch("https://text.pollinations.ai/openai", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai", messages, max_tokens: maxTokens }),
      signal: AbortSignal.timeout(timeout)
    });
    if (!r.ok) throw new Error("pollinations " + r.status);
    const j = await r.json();
    return j.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.error("callAI failed:", e.message);
    return null;
  }
}

function localReply({ role, message, memory, research, knowledge, mode }) {
  const lines = [];
  if (research && research.length) {
    const top = research[0];
    lines.push(`Here is what I found: ${(top.snippet || top.content || top.title).slice(0, 240)}${top.url ? ` (${top.url})` : ""}`);
  }
  if (knowledge && knowledge.length) {
    lines.push(`From our knowledge base: ${knowledge[0].summary.slice(0, 240)}`);
  }
  const goal = (memory.goals || [])[0];
  if (goal) lines.push(`I remember your goal: ${goal}.`);
  if (!lines.length) lines.push(`I hear you. I am here as your ${role.name.toLowerCase()}.`);
  lines.push(`Tell me one small step you want to take today, and I will help you plan it.`);
  return lines.join("\n\n");
}

// ---------------------------------------------------------------------------
// Self-learning loop: extract preferences and facts into memory after each chat.
// ---------------------------------------------------------------------------
async function learnFromChat(userId, userMessage, assistantReply) {
  const u = db.users.find((x) => x.id === userId);
  if (!u) return;
  let extracted = null;
  const raw = await callAI([
    { role: "system", content: "Extract durable facts about the user from this exchange. Return ONLY JSON with keys: interests (array of short strings), goals (array), plans (array), facts (array), preferences (array). Only include things the user clearly said or strongly implied. Empty arrays if nothing." },
    { role: "user", content: `User: ${userMessage}\nEddie: ${assistantReply}` }
  ], { json: true, maxTokens: 250 });
  if (raw) {
    try {
      const cleaned = raw.replace(/```json|```/g, "").trim();
      extracted = JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1));
    } catch {}
  }
  if (!extracted) {
    extracted = { interests: [], goals: [], plans: [], facts: [], preferences: [] };
    const text = userMessage;
    const grab = (re) => { const m = text.match(re); return m ? m[1].trim().slice(0, 120) : null; };
    const like = grab(/\bI (?:like|love|enjoy|am into)\s+([^.!?\n]{2,80})/i);
    if (like) extracted.interests.push(like);
    const goal = grab(/\b(?:my goal is|I want to|I plan to|I am trying to)\s+([^.!?\n]{2,100})/i);
    if (goal) extracted.goals.push(goal);
    const pref = grab(/\bI prefer\s+([^.!?\n]{2,80})/i);
    if (pref) extracted.preferences.push(pref);
  }
  const m = u.memory;
  for (const key of ["interests", "goals", "plans", "facts", "preferences"]) {
    for (const item of Array.isArray(extracted[key]) ? extracted[key] : []) uniquePush(m[key], item, 30);
  }
  for (const i of m.interests) uniquePush(u.profile.interests, i, 30);
  uniquePush(m.chatSummaries, `${today()}: ${userMessage.slice(0, 110)}`, 12);
  u.profile.mode = computeMode(u.profile, m);
  saveDB();
}

// ---------------------------------------------------------------------------
// News job: pull RSS feeds, match to each user's interests and mode.
// ---------------------------------------------------------------------------
const FEEDS = [
  { name: "BBC News", url: "https://feeds.bbci.co.uk/news/rss.xml" },
  { name: "TechCrunch", url: "https://techcrunch.com/feed/" },
  { name: "The Verge", url: "https://www.theverge.com/rss/index.xml" },
  { name: "ESPN", url: "https://www.espn.com/espn/rss/news" },
  { name: "Polygon", url: "https://www.polygon.com/rss/index.xml" },
  { name: "BBC Sport", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
  { name: "ScienceDaily", url: "https://www.sciencedaily.com/rss/top/science.xml" }
];
function parseFeed(xml, source) {
  const items = [];
  const blocks = xml.match(/<(item|entry)[\s\S]*?<\/\1>/gi) || [];
  for (const b of blocks.slice(0, 12)) {
    const pick = (tag) => {
      const m = b.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m ? stripHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g, "")) : "";
    };
    let link = pick("link");
    if (!link) { const m = b.match(/<link[^>]+href="([^"]+)"/i); if (m) link = m[1]; }
    const title = pick("title");
    if (!title || !link) continue;
    const summary = (pick("description") || pick("summary") || pick("content")).slice(0, 260);
    const date = pick("pubDate") || pick("updated") || pick("published") || now();
    items.push({ id: id(), title, link, summary, source, publishedAt: new Date(date).toString() === "Invalid Date" ? now() : new Date(date).toISOString() });
  }
  return items;
}
function tagItem(item) {
  const t = `${item.title} ${item.summary}`.toLowerCase();
  const tags = [];
  const map = {
    tech: /(tech|ai|software|app|google|apple|microsoft|openai|meta|startup|robot|chip|cyber|internet|phone)/,
    game: /(game|gaming|playstation|xbox|nintendo|steam|esports|fortnite|minecraft|polygon)/,
    sport: /(sport|football|soccer|basketball|tennis|match|league|cup|olympic|boxing|f1)/,
    entertainment: /(movie|film|music|album|celebrity|show|series|netflix|tv|award|trailer)/,
    business: /(business|market|economy|stock|company|trade|bank|inflation|oil)/,
    science: /(science|study|research|space|nasa|health|climate|discovery)/,
    world: /(world|country|president|minister|war|peace|election|government|city)/,
    education: /(school|university|student|learn|course|skill|exam)/
  };
  for (const [k, re] of Object.entries(map)) if (re.test(t)) tags.push(k);
  return tags;
}
async function refreshNews() {
  const fetched = [];
  await Promise.all(FEEDS.map(async (f) => {
    const xml = await fetchText(f.url, 9000);
    if (xml && /<(item|entry)/i.test(xml)) fetched.push(...parseFeed(xml, f.name));
  }));
  if (!fetched.length) return;
  const existing = new Set((db.news || []).map((n) => n.link));
  for (const item of fetched) {
    if (existing.has(item.link)) continue;
    existing.add(item.link);
    item.tags = tagItem(item);
    db.news.unshift(item);
  }
  db.news = db.news.slice(0, 180);
  db.newsRefreshedAt = now();
  for (const u of db.users) {
    const interests = [...(u.profile?.interests || []), ...(u.memory?.interests || [])].join(" ").toLowerCase();
    const words = tokenize(interests);
    const mode = u.profile?.mode || "adults";
    const modeTags = mode === "young" ? ["game", "entertainment", "sport", "tech"] : mode === "researcher" ? ["science", "tech", "education", "business"] : ["world", "business", "tech", "science", "health"];
    const oldSeen = new Map((u.newsFeed || []).map((n) => [n.link, n.seen]));
    const scored = db.news.map((n) => {
      let s = 0;
      const text = `${n.title} ${n.summary}`.toLowerCase();
      for (const w of words) if (w.length > 2 && text.includes(w)) s += 3;
      for (const tag of n.tags || []) if (modeTags.includes(tag)) s += 2;
      const ageH = (Date.now() - new Date(n.publishedAt).getTime()) / 3600000;
      s += Math.max(0, 3 - ageH / 12);
      return { n, s };
    }).sort((a, b) => b.s - a.s).slice(0, 10).map(({ n }) => ({ ...n, seen: oldSeen.get(n.link) ?? false }));
    u.newsFeed = scored;
  }
  saveDB();
}

// ---------------------------------------------------------------------------
// Daily report
// ---------------------------------------------------------------------------
function generateReport(u) {
  const d = today();
  const doneToday = (u.tasks || []).filter((t) => t.done && (t.doneAt || "").startsWith(d));
  const open = (u.tasks || []).filter((t) => !t.done);
  const goals = (u.tasks || []).filter((t) => t.kind === "goal");
  const goalsDone = goals.filter((t) => t.done).length;
  const chatsToday = (u.chats || []).flatMap((c) => c.messages || []).filter((m) => (m.at || "").startsWith(d) && m.role === "user").length;
  const topNews = (u.newsFeed || [])[0];
  const report = {
    id: id(), date: d, createdAt: now(),
    summary: `Today you had ${chatsToday} chat${chatsToday === 1 ? "" : "s"} with Eddie, finished ${doneToday.length} task${doneToday.length === 1 ? "" : "s"}, and have ${open.length} open item${open.length === 1 ? "" : "s"}.`,
    done: doneToday.map((t) => t.title),
    open: open.slice(0, 6).map((t) => t.title),
    goals: { total: goals.length, done: goalsDone },
    news: topNews ? topNews.title : "",
    memoryCount: Object.values(u.memory || {}).reduce((n, a) => n + (Array.isArray(a) ? a.length : 0), 0)
  };
  u.reports = [report, ...(u.reports || []).filter((r) => r.date !== d)].slice(0, 14);
  u.lastReportDate = d;
  saveDB();
  return report;
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------
function json(res, data, status = 200, extra = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra });
  res.end(body);
}
function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJson(req) {
  try { const b = await readBody(req); return b.length ? JSON.parse(b.toString("utf8")) : {}; } catch { return {}; }
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function currentUser(req) {
  const sid = parseCookies(req).eddie_sid;
  if (!sid) return null;
  const uid = db.sessions[sid];
  if (!uid) return null;
  return db.users.find((u) => u.id === uid) || null;
}
function setSession(res, uid) {
  const sid = crypto.randomBytes(24).toString("hex");
  db.sessions[sid] = uid;
  saveDB();
  res.setHeader("Set-Cookie", `eddie_sid=${sid}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
}
function clearSession(req, res) {
  const sid = parseCookies(req).eddie_sid;
  if (sid) delete db.sessions[sid];
  saveDB();
  res.setHeader("Set-Cookie", "eddie_sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
}
function getChat(u) {
  if (!Array.isArray(u.chats)) u.chats = [];
  let chat = u.chats.find((c) => c.id === u.currentChatId);
  if (!chat) {
    chat = { id: id(), title: "New chat", createdAt: now(), messages: [] };
    u.chats.unshift(chat);
    u.currentChatId = chat.id;
    u.chats = u.chats.slice(0, 20);
  }
  return chat;
}

// ---------------------------------------------------------------------------
// API handlers
// ---------------------------------------------------------------------------
async function handleApi(req, res, url) {
  const p = url.pathname;
  const method = req.method;

  if (method === "GET" && p === "/api/health") return json(res, { ok: true, ai: process.env.OPENAI_API_KEY ? "openai" : process.env.GROQ_API_KEY ? "groq" : "kilo-free", roles: ROLES.length, storage: USE_BLOB ? "blob" : "file" });

  if (method === "POST" && p === "/api/signup") {
    const b = await readJson(req);
    const email = String(b.email || "").trim().toLowerCase();
    const password = String(b.password || "");
    const name = String(b.name || "").trim();
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 6) return json(res, { error: "Enter your name, a valid email and a password of at least 6 characters." }, 400);
    if (db.users.some((u) => u.email === email)) return json(res, { error: "That email is already registered. Log in instead." }, 400);
    const u = newUser({ name, email, password });
    db.users.push(u);
    setSession(res, u.id);
    return json(res, { user: publicUser(u), roles: ROLES.map(({ prompt, ...r }) => r) });
  }

  if (method === "POST" && p === "/api/login") {
    const b = await readJson(req);
    const email = String(b.email || "").trim().toLowerCase();
    const u = db.users.find((x) => x.email === email);
    if (!u || !checkPassword(String(b.password || ""), u)) return json(res, { error: "Wrong email or password." }, 401);
    setSession(res, u.id);
    return json(res, { user: publicUser(u), roles: ROLES.map(({ prompt, ...r }) => r) });
  }

  if (method === "POST" && p === "/api/logout") { clearSession(req, res); return json(res, { ok: true }); }

  const u = currentUser(req);
  if (!u) return json(res, { error: "Please log in." }, 401);

  if (method === "GET" && p === "/api/me") {
    return json(res, { user: publicUser(u), roles: ROLES.map(({ prompt, ...r }) => r), mode: u.profile.mode });
  }

  if (method === "POST" && p === "/api/onboarding") {
    const b = await readJson(req);
    const ageGroup = ["teen", "young", "adult"].includes(b.ageGroup) ? b.ageGroup : "adult";
    const interests = (Array.isArray(b.interests) ? b.interests : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 20);
    u.profile.ageGroup = ageGroup;
    u.profile.interests = interests;
    for (const i of interests) uniquePush(u.memory.interests, i, 30);
    u.profile.mode = computeMode(u.profile, u.memory);
    saveDB();
    return json(res, { user: publicUser(u), mode: u.profile.mode });
  }

  if (method === "POST" && p === "/api/role") {
    const b = await readJson(req);
    if (!ROLE_BY_ID[b.roleId]) return json(res, { error: "Unknown role." }, 400);
    u.roleId = b.roleId;
    saveDB();
    return json(res, { user: publicUser(u), role: (({ prompt, ...r }) => r)(ROLE_BY_ID[u.roleId]) });
  }

  if (method === "GET" && p === "/api/chat") {
    const chat = getChat(u);
    return json(res, { chat, role: (({ prompt, ...r }) => r)(ROLE_BY_ID[u.roleId] || ROLES[0]), mode: u.profile.mode });
  }

  if (method === "POST" && p === "/api/chat/new") {
    const chat = { id: id(), title: "New chat", createdAt: now(), messages: [] };
    u.chats.unshift(chat);
    u.currentChatId = chat.id;
    u.chats = u.chats.slice(0, 20);
    saveDB();
    return json(res, { chat });
  }

  if (method === "POST" && p === "/api/chat") {
    const b = await readJson(req);
    const message = String(b.message || "").trim().slice(0, 4000);
    if (!message) return json(res, { error: "Write a message first." }, 400);
    const role = ROLE_BY_ID[u.roleId] || ROLES[0];
    const chat = getChat(u);
    if (chat.messages.length === 0) chat.title = message.slice(0, 48);
    const memory = retrieveMemory(u, message);
    const knowledge = searchKnowledge(message);
    const wantsResearch = b.research === true || role.researchDefault || /\b(search|research|latest|news|today|current|price|compare|review|who is|what happened|2025|2026)\b/i.test(message);
    let research = [];
    if (wantsResearch) {
      research = await searchWeb(message);
      for (const r of research.slice(0, 2)) {
        if (r.snippet || r.content) uniquePush(u.memory.facts, `Research (${today()}): ${r.title} - ${(r.snippet || r.content).slice(0, 140)} [${r.url}]`, 30);
      }
    }
    const openTasks = (u.tasks || []).filter((t) => !t.done).slice(0, 8).map((t) => `${t.kind === "goal" ? "Goal" : "Task"}: ${t.title}`);
    const sys = [
      "You are Eddie, a warm personal AI agent. You are honest, caring and practical. You never pretend to be human.",
      "Never encourage dependency. If the user leans on you too much, gently point them to real people: friends, family, a mentor or a professional.",
      "For law, health, money and similar fields: give general information only. Never pretend to be a lawyer, doctor or financial adviser.",
      "Do not take political sides and do not campaign for any politician.",
      "Be honest when unsure. For news and research, always show the source links from the research results.",
      "Keep replies short and easy to read on a phone. Use plain words.",
      MODE_TEXT[u.profile.mode || "adults"],
      `CURRENT ROLE: ${role.name}. ${role.prompt}`,
      `ROLE SEARCH TOPICS: ${role.topics.join(", ")}. TRUSTED SOURCES: ${role.sources.join(", ")}.`,
      `USER PROFILE: age group ${u.profile.ageGroup || "unknown"}; interests: ${(u.profile.interests || []).join(", ") || "none yet"}.`,
      `RELEVANT MEMORY: ${JSON.stringify(memory)}`,
      openTasks.length ? `USER TASKS AND GOALS: ${openTasks.join("; ")}` : "USER TASKS AND GOALS: none yet.",
      knowledge.length ? `KNOWLEDGE STORE (search first, trusted): ${knowledge.map((k) => `[${k.topic}] ${k.summary}`).join("\n")}` : "",
      research.length ? `WEB RESEARCH RESULTS (use these, cite links): ${research.map((r, i) => `[${i + 1}] ${r.title} - ${r.url}\n${(r.content || r.snippet || "").slice(0, 700)}`).join("\n")}` : ""
    ].filter(Boolean).join("\n\n");
    const history = chat.messages.slice(-10).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
    const aiMessages = [{ role: "system", content: sys }, ...history, { role: "user", content: message }];
    let reply = await callAI(aiMessages, { maxTokens: 650 });
    if (!reply) reply = localReply({ role, message, memory, research, knowledge, mode: u.profile.mode });
    if (research.length && !/https?:\/\//i.test(reply)) {
      reply += "\n\nSources:\n" + research.slice(0, 3).map((r, i) => `${i + 1}. ${r.title} - ${r.url}`).join("\n");
    }
    const sources = research.slice(0, 4).map((r) => ({ title: r.title, url: r.url }));
    // Role switch suggestion
    let suggestion = null;
    for (const h of ROLE_HINTS) {
      if (h.id !== role.id && h.re.test(message)) {
        const target = ROLE_BY_ID[h.id];
        if (target) suggestion = { roleId: target.id, name: target.name, emoji: target.emoji, text: `Should I turn into your ${target.name.toLowerCase()}?` };
        break;
      }
    }
    const userMsg = { id: id(), role: "user", content: message, at: now() };
    const botMsg = { id: id(), role: "assistant", content: reply, sources, at: now(), roleId: role.id };
    chat.messages.push(userMsg, botMsg);
    chat.messages = chat.messages.slice(-60);
    saveDB();
    if (process.env.VERCEL) {
      await Promise.race([
        learnFromChat(u.id, message, reply).catch((e) => console.error("learn failed", e.message)),
        new Promise((r) => setTimeout(r, 7000))
      ]);
    } else {
      setImmediate(() => learnFromChat(u.id, message, reply).catch((e) => console.error("learn failed", e.message)));
    }
    return json(res, { reply, sources, suggestion, role: (({ prompt, ...r }) => r)(role), mode: u.profile.mode, chat });
  }

  if (method === "GET" && p === "/api/tasks") return json(res, { tasks: u.tasks || [] });
  if (method === "POST" && p === "/api/tasks") {
    const b = await readJson(req);
    const title = String(b.title || "").trim().slice(0, 160);
    if (!title) return json(res, { error: "Write a task or goal." }, 400);
    const t = { id: id(), title, kind: b.kind === "goal" ? "goal" : "task", done: false, createdAt: now(), doneAt: null };
    u.tasks.push(t);
    saveDB();
    return json(res, { tasks: u.tasks });
  }
  if (method === "PATCH" && /^\/api\/tasks\/[a-f0-9]+$/.test(p)) {
    const tid = p.split("/")[3];
    const b = await readJson(req);
    const t = (u.tasks || []).find((x) => x.id === tid);
    if (!t) return json(res, { error: "Task not found." }, 404);
    t.done = !!b.done;
    t.doneAt = t.done ? now() : null;
    saveDB();
    return json(res, { tasks: u.tasks });
  }
  if (method === "DELETE" && /^\/api\/tasks\/[a-f0-9]+$/.test(p)) {
    const tid = p.split("/")[3];
    u.tasks = (u.tasks || []).filter((x) => x.id !== tid);
    saveDB();
    return json(res, { tasks: u.tasks });
  }

  if (method === "GET" && p === "/api/news") {
    const stale = !db.newsRefreshedAt || Date.now() - new Date(db.newsRefreshedAt).getTime() > 30 * 60 * 1000;
    if (stale) await refreshNews();
    return json(res, { items: u.newsFeed || [], mode: u.profile.mode, unread: (u.newsFeed || []).filter((n) => !n.seen).length });
  }
  if (method === "POST" && p === "/api/news/seen") {
    const b = await readJson(req);
    const links = new Set(Array.isArray(b.links) ? b.links : []);
    for (const n of u.newsFeed || []) if (links.has(n.link)) n.seen = true;
    saveDB();
    return json(res, { ok: true });
  }
  if (method === "POST" && p === "/api/news/refresh") {
    await refreshNews();
    return json(res, { items: u.newsFeed || [] });
  }

  if (method === "GET" && p === "/api/report") {
    const h = new Date().getHours();
    if (h >= 19 && u.lastReportDate !== today() && ((u.tasks || []).length || (u.chats || []).length)) generateReport(u);
    const latest = (u.reports || [])[0] || null;
    return json(res, { report: latest, today: today() });
  }
  if (method === "POST" && p === "/api/report/generate") {
    return json(res, { report: generateReport(u) });
  }

  // Developer box (admin only)
  if (p.startsWith("/api/admin/")) {
    if (!u.isAdmin) return json(res, { error: "Admin only." }, 403);
    if (method === "GET" && p === "/api/admin/knowledge") return json(res, { knowledge: db.knowledge || [] });
    if (method === "POST" && p === "/api/admin/knowledge") {
      const b = await readJson(req);
      const topic = String(b.topic || "").trim().slice(0, 160);
      const info = String(b.info || "").trim().slice(0, 4000);
      const url = String(b.url || "").trim();
      if (!topic && !info) return json(res, { error: "Add a topic or paste information." }, 400);
      let summary = info;
      let sources = [];
      if (!summary) {
        const results = await searchWeb(topic);
        sources = results.slice(0, 4).map((r) => ({ title: r.title, url: r.url }));
        const raw = results.map((r, i) => `[${i + 1}] ${r.title} - ${r.url}\n${(r.content || r.snippet || "").slice(0, 900)}`).join("\n");
        const ai = await callAI([
          { role: "system", content: "You write short, accurate knowledge notes for an AI agent. Use only the research provided. Return plain text, 120-220 words, with key facts and practical points. No markdown headings." },
          { role: "user", content: `Topic: ${topic}\n\nResearch:\n${raw || "No web results."}` }
        ], { maxTokens: 400 });
        summary = ai || (results[0] ? `${results[0].title}: ${results[0].snippet || results[0].content.slice(0, 500)}` : "No results found.");
      } else if (url) {
        const page = await fetchText(url, 7000);
        if (page) summary += "\n\nFrom link: " + stripHtml(page).slice(0, 800);
        sources.push({ title: url, url });
      }
      const item = { id: id(), topic: topic || "Note", summary, sources, createdAt: now(), by: u.email };
      db.knowledge.unshift(item);
      db.knowledge = db.knowledge.slice(0, 200);
      saveDB();
      return json(res, { item, knowledge: db.knowledge });
    }
    if (method === "DELETE" && /^\/api\/admin\/knowledge\/[a-f0-9]+$/.test(p)) {
      const kid = p.split("/")[4];
      db.knowledge = (db.knowledge || []).filter((k) => k.id !== kid);
      saveDB();
      return json(res, { knowledge: db.knowledge });
    }
  }

  return json(res, { error: "Not found." }, 404);
}

// ---------------------------------------------------------------------------
// Static files
// ---------------------------------------------------------------------------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === "/") rel = "/index.html";
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.readFile(file, (err, data) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, html) => {
        if (e2) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  });
}

export async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  // Save to storage before the response ends, so serverless runtimes do not freeze first.
  const originalEnd = res.end.bind(res);
  let ending = false;
  res.end = (...args) => {
    if (ending) return originalEnd(...args);
    ending = true;
    flushDB().catch((e) => console.error("flush failed:", e.message)).finally(() => originalEnd(...args));
    return res;
  };
  try {
    if (url.pathname.startsWith("/api/")) {
      await loadDB();
      await handleApi(req, res, url);
      return;
    }
    return serveStatic(req, res, url);
  } catch (e) {
    console.error("server error", e);
    if (!res.headersSent) json(res, { error: "Something went wrong." }, 500);
    else res.end();
  }
}

export default handle;

const server = http.createServer(handle);

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Eddie running on http://localhost:${PORT}`);
    refreshNews().catch((e) => console.error("news init failed", e.message));
    setInterval(() => refreshNews().catch(() => {}), 30 * 60 * 1000);
    setInterval(() => {
      const h = new Date().getHours();
      if (h >= 19) {
        let changed = false;
        for (const u of db.users) {
          if (u.lastReportDate !== today() && (u.tasks?.length || u.chats?.length)) { generateReport(u); changed = true; }
        }
        if (changed) saveDB();
      }
    }, 60 * 60 * 1000);
  });
}
