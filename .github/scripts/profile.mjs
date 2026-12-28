// Builds every picture in the profile README, in one consistent style.
// Run by .github/workflows/metrics.yml every hour. No dependencies (Node 20+).
//
//   GH_TOKEN  personal access token (no scopes needed)
//   GH_LOGIN  GitHub username (default: ompatil-711)
//   OUT_DIR   output folder   (default: assets)
//   DATA      optional JSON {createdAt, repos, days:[{date,count}]} to use instead of the API

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const LOGIN = process.env.GH_LOGIN || "ompatil-711";
const OUT_DIR = process.env.OUT_DIR || "assets";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Things only you know. Edit freely.
const PROFILE = {
  name: "Om Patil",
  role: "Full-stack software developer.",
  now: "Junior Full Stack Developer at JoinWith",
  place: "Nagpur, India",
  coords: "21.15°N 79.09°E",
  spec: [
    ["Focus", "Node.js · PostgreSQL · queues"],
    ["Front", "React · TypeScript · Next.js"],
    ["Degree", "B.Tech CSE, VIT · 2026"],
    ["Open to", "Backend & full-stack roles"],
  ],
  productsLive: 3,
  // Section strips: [file, title, caption on the right]
  sections: [
    ["s-work", "Selected work", "3 projects · all live"],
    ["s-experience", "Experience", "changelog, newest first"],
    ["s-stack", "Stack", "what I build with"],
    ["s-activity", "Activity", "updated hourly"],
  ],
  // Newest first. now: true marks the current role.
  log: [
    { when: "2026.06 — now", what: "Junior Full Stack Developer", where: "JoinWith · Nagpur, onsite", now: true },
    { when: "2026.03 — 06", what: "Full Stack Developer Intern", where: "JoinWith · remote" },
  ],
  // One row per layer: [layer, main tools, also use]. Keep main to four or fewer so it fits its column.
  stack: [
    ["Languages", ["TypeScript", "JavaScript", "SQL"], ["C++ (data structures, algorithms)"]],
    ["Frontend", ["React", "Next.js", "Tailwind CSS"], ["HTML", "CSS"]],
    ["Backend", ["Node.js", "Express", "RabbitMQ", "BullMQ"], ["Socket.IO", "REST APIs"]],
    ["Data", ["PostgreSQL", "Redis", "TypeORM"], ["MongoDB", "MySQL"]],
    ["Tooling", ["Docker", "GitHub Actions", "Vitest"], ["Git", "Postman", "Vercel", "Render"]],
  ],
};

// ---------- style ----------

const C = { bg: "#0e0f11", line: "#25272c", ink: "#ece7df", mute: "#8b8f98", dim: "#5d616a", acc: "#d7ff3e" };
const SERIF = "Georgia,'Iowan Old Style','Times New Roman',serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const CSS = `.se{font-family:${SERIF}}.mo{font-family:${MONO}}
.lbl{font-family:${MONO};font-size:13px;letter-spacing:.08em;fill:${C.mute}}
.acc{fill:${C.acc}}`;

const r1 = (n) => Math.round(n * 10) / 10;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const ymd = (d) => d.toISOString().slice(0, 10);

function card(w, h, title, body, extraCss = "") {
  const m = 14; // crop marks, like a printed sheet
  const marks = [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]]
    .map(([x, y, sx, sy]) => `<path d="M${x} ${y + 9 * sy}V${y}H${x + 9 * sx}" stroke="${C.dim}" fill="none"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="t">
<title id="t">${esc(title)}</title>
<style>${CSS}
${extraCss}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="10" fill="${C.bg}" stroke="${C.line}"/>
${marks}
${body}
</svg>
`;
}

// ---------- data ----------

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${process.env.GH_TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-readme" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

async function fetchData() {
  if (!process.env.GH_TOKEN) throw new Error("GH_TOKEN is empty: check the secret name in metrics.yml");
  const { user } = await gql(
    "query($l:String!){user(login:$l){createdAt repositories(ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC){totalCount}}}",
    { l: LOGIN },
  );
  const days = [];
  for (let y = new Date(user.createdAt).getUTCFullYear(); y <= new Date().getUTCFullYear(); y++) {
    const data = await gql(
      `query($l:String!,$f:DateTime!,$t:DateTime!){user(login:$l){contributionsCollection(from:$f,to:$t){
        contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`,
      { l: LOGIN, f: `${y}-01-01T00:00:00Z`, t: `${y}-12-31T23:59:59Z` },
    );
    for (const week of data.user.contributionsCollection.contributionCalendar.weeks)
      for (const d of week.contributionDays) days.push({ date: d.date, count: d.contributionCount });
  }
  return { createdAt: user.createdAt, repos: user.repositories.totalCount, days };
}

function timeline({ createdAt, days }, today) {
  const counts = new Map(days.map((d) => [d.date, d.count]));
  const list = [];
  for (let d = new Date(createdAt.slice(0, 10) + "T00:00:00Z"); ymd(d) <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = ymd(d);
    list.push({ key, c: counts.get(key) ?? 0 });
  }
  return list;
}

// ---------- header ----------

function header(today) {
  const W = 1000, H = 360;
  const spec = PROFILE.spec.map(([k, v], i) => {
    const y = 132 + i * 34;
    return `<text x="606" y="${y}" class="lbl">${esc(k.toUpperCase())}</text>` +
      `<text x="700" y="${y}" class="mo" font-size="14" fill="${C.ink}">${esc(v)}</text>` +
      (i < PROFILE.spec.length - 1 ? `<line x1="606" y1="${y + 13}" x2="960" y2="${y + 13}" stroke="${C.line}"/>` : "");
  }).join("");
  let ix = 40;
  const index = ["Work", "Experience", "Stack", "Activity", "Contact"].map((s, i) => {
    const t = `<text x="${ix}" y="318" class="lbl"><tspan class="acc">0${i + 1}</tspan>  ${s.toUpperCase()}</text>`;
    ix += (s.length + 4) * 9.2 + 36;
    return t;
  }).join("");
  const rev = `REV. ${today.slice(0, 7).replace("-", ".")}`;

  const body = `
<text x="40" y="52" class="lbl">${esc(PROFILE.name.toUpperCase())} — PROFILE</text>
<text x="960" y="52" class="lbl" text-anchor="end">${esc(PROFILE.place.toUpperCase())} · ${PROFILE.coords} · ${rev}</text>
<line x1="40" y1="68" x2="960" y2="68" stroke="${C.line}"/>
<line x1="40" y1="68" x2="960" y2="68" stroke="${C.acc}" stroke-width="2" class="rule"/>
<text x="36" y="176" class="se" font-size="92" fill="${C.ink}" letter-spacing="-2">${esc(PROFILE.name)}</text>
<text x="40" y="218" class="se" font-size="26" font-style="italic" fill="${C.mute}">${esc(PROFILE.role)}</text>
<circle cx="46" cy="255" r="5" class="acc dot"/>
<text x="60" y="260" class="mo" font-size="15" fill="${C.ink}">Now: ${esc(PROFILE.now)}</text>
${spec}
<line x1="40" y1="288" x2="960" y2="288" stroke="${C.line}"/>
${index}`;
  return card(W, H, `${PROFILE.name}, ${PROFILE.role} ${PROFILE.now}, ${PROFILE.place}.`, body, `
.rule{stroke-dasharray:920;animation:draw 1.6s cubic-bezier(.6,0,.2,1) both}
@keyframes draw{from{stroke-dashoffset:920}}
.dot{animation:blink 2s ease-in-out infinite}@keyframes blink{50%{opacity:.2}}`);
}

// ---------- activity ----------

function activity(list, repos, today) {
  const W = 1000, H = 330;
  let total = 0;
  const cum = list.map(({ key, c }) => ({ key, v: (total += c) }));
  const years = Math.max(1, Math.floor((Date.parse(today) - Date.parse(list[0].key)) / (365.25 * 864e5)));

  const stats = [
    [total.toLocaleString("en-US"), "contributions"],
    [String(repos), "public repositories"],
    [String(PROFILE.productsLive), "products live"],
    [`${years}+`, years === 1 ? "year building" : "years building"],
  ].map(([v, l], i) => {
    const x = 40 + (i % 2) * 128, y = 118 + Math.floor(i / 2) * 104;
    return `<text x="${x}" y="${y}" class="se" font-size="40" fill="${C.ink}">${v}</text>` +
      `<text x="${x}" y="${y + 22}" class="lbl" font-size="11">${l.toUpperCase().replace(" ", "</text><text x=\"" + x + "\" y=\"" + (y + 37) + "\" class=\"lbl\" font-size=\"11\">")}</text>`;
  }).join("");

  // Running total: always climbs, so quiet months read as a pause, not a hole.
  const x0 = 330, x1 = 940, yTop = 70, yBot = 262;
  const n = cum.length - 1 || 1;
  const X = (i) => x0 + ((x1 - x0) * i) / n;
  const Y = (v) => yBot - ((yBot - yTop) * v) / Math.max(1, total);
  const pts = cum.map(({ v }, i) => `${r1(X(i))} ${r1(Y(v))}`);
  const line = "M" + pts.join("L");
  const area = `${line}L${x1} ${yBot}L${x0} ${yBot}Z`;

  const raw = Math.max(1, total) / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const grid = [];
  for (let v = step; v < total * 0.97; v += step) {
    const y = r1(Y(v));
    grid.push(`<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="${C.line}" stroke-dasharray="2 4"/>` +
      `<text x="${x1 + 8}" y="${y + 4}" class="mo" font-size="11" fill="${C.dim}">${v}</text>`);
  }
  const ticks = cum.map(({ key }, i) => (key.endsWith("-01-01") || i === 0
    ? `<line x1="${r1(X(i))}" y1="${yBot}" x2="${r1(X(i))}" y2="${yBot + 6}" stroke="${C.dim}"/><text x="${r1(X(i))}" y="${yBot + 22}" class="mo" font-size="12" fill="${C.mute}" text-anchor="middle">${i === 0 ? MONTHS[+key.slice(5, 7) - 1] + " " + key.slice(0, 4) : key.slice(0, 4)}</text>`
    : "")).join("");

  const marks = [100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000].filter((m) => m <= total).map((m, j) => {
    const i = cum.findIndex(({ v }) => v >= m);
    const x = r1(X(i)), y = r1(Y(cum[i].v));
    return `<g class="mk" style="animation-delay:${1.2 + j * 0.25}s"><circle cx="${x}" cy="${y}" r="3.5" fill="${C.bg}" stroke="${C.acc}" stroke-width="1.5"/>` +
      `<text x="${x - 8}" y="${x1 - x < 100 && y - yTop < 30 ? y + 20 : y - 10}" class="mo" font-size="12" fill="${C.ink}" text-anchor="end">${m}th</text></g>`;
  }).join("");
  const ex = r1(X(n)), ey = r1(Y(total));

  const body = `
<text x="40" y="44" class="lbl">ACTIVITY</text>
<text x="${x0}" y="44" class="lbl">CONTRIBUTIONS TO DATE · RUNNING TOTAL</text>
<line x1="296" y1="36" x2="296" y2="290" stroke="${C.line}"/>
${stats}
${grid.join("")}
<line x1="${x0}" y1="${yBot}" x2="${x1}" y2="${yBot}" stroke="${C.dim}"/>
${ticks}
<path d="${area}" fill="${C.acc}" fill-opacity=".07" class="ar"/>
<path d="${line}" fill="none" stroke="${C.acc}" stroke-width="2" stroke-linejoin="round" pathLength="1000" class="ln"/>
${marks}
<circle cx="${ex}" cy="${ey}" r="4.5" class="acc"/><circle cx="${ex}" cy="${ey}" r="4.5" fill="none" stroke="${C.acc}" class="pulse"/>
<text x="${ex - 10}" y="${ey - 12}" class="se" font-size="20" fill="${C.ink}" text-anchor="end">${total}</text>`;
  return card(W, H, `${total} contributions, ${repos} public repositories, ${PROFILE.productsLive} products live`, body, `
.ln{stroke-dasharray:1000;animation:draw 2.4s cubic-bezier(.5,0,.2,1) .2s both}@keyframes draw{from{stroke-dashoffset:1000}}
.ar{animation:fade 1s ease-out 1.6s both}.mk{animation:fade .5s ease-out both}@keyframes fade{from{opacity:0}}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse 2.2s ease-out infinite}
@keyframes pulse{from{transform:scale(1);opacity:.9}to{transform:scale(3.2);opacity:0}}`);
}

// ---------- section strip ----------

function strip(n, title, caption) {
  const W = 1000, H = 72;
  const body = `
<text x="40" y="45" class="mo acc" font-size="15">${String(n).padStart(2, "0")}</text>
<text x="78" y="46" class="se" font-size="28" fill="${C.ink}">${esc(title)}</text>
<line x1="${r1(96 + title.length * 14)}" y1="38" x2="${r1(944 - caption.length * 8.6)}" y2="38" stroke="${C.line}"/>
<text x="960" y="43" class="lbl" text-anchor="end">${esc(caption.toUpperCase())}</text>`;
  return card(W, H, `${n}. ${title}`, body);
}

// ---------- experience changelog ----------

function changelog() {
  const W = 1000, rowH = 58, top = 34, H = top + PROFILE.log.length * rowH + 14;
  const rows = PROFILE.log.map((e, i) => {
    const y = top + i * rowH + 22;
    const dot = e.now
      ? `<circle cx="196" cy="${y - 5}" r="6" class="acc"/><circle cx="196" cy="${y - 5}" r="6" fill="none" stroke="${C.acc}" class="pulse"/>`
      : `<circle cx="196" cy="${y - 5}" r="5" fill="${C.bg}" stroke="${C.mute}" stroke-width="1.5"/>`;
    return `<g class="row" style="animation-delay:${0.15 + i * 0.12}s">
<text x="40" y="${y}" class="mo" font-size="14" fill="${e.now ? C.acc : C.mute}">${esc(e.when)}</text>
${dot}
<text x="226" y="${y}" class="se" font-size="21" fill="${C.ink}">${esc(e.what)}</text>
<text x="226" y="${y + 21}" class="mo" font-size="13" fill="${C.mute}">${esc(e.where)}</text></g>`;
  }).join("");
  const body = `<line x1="196" y1="${top + 17}" x2="196" y2="${top + (PROFILE.log.length - 1) * rowH + 17}" stroke="${C.line}" stroke-width="2"/>${rows}`;
  return card(W, H, PROFILE.log.map((e) => `${e.when}: ${e.what}, ${e.where}`).join(". "), body, `
.row{animation:in .6s ease-out both}@keyframes in{from{opacity:0;transform:translateX(-10px)}}
.pulse{transform-box:fill-box;transform-origin:center;animation:pulse 2.2s ease-out infinite}
@keyframes pulse{from{transform:scale(1);opacity:.9}to{transform:scale(2.8);opacity:0}}`);
}

// ---------- stack sheet ----------

function stackSheet() {
  const W = 1000, top = 68, rowH = 56, H = top + PROFILE.stack.length * rowH + 18;
  const X = { layer: 40, main: 226, also: 640 }; // main lines up with the experience entries above
  const join = (items) => items.map(esc).join(`<tspan fill="${C.dim}"> · </tspan>`);
  const rows = PROFILE.stack.map(([layer, main, also], i) => {
    const y = top + i * rowH + 34;
    return (i ? `<line x1="40" y1="${top + i * rowH}" x2="960" y2="${top + i * rowH}" stroke="${C.line}"/>` : "") +
      `<text x="${X.layer}" y="${y}" class="se" font-size="21" fill="${C.ink}">${esc(layer)}</text>` +
      `<text x="${X.main}" y="${y}" class="mo" font-size="16" fill="${C.ink}">${join(main)}</text>` +
      `<text x="${X.also}" y="${y}" class="mo" font-size="14" fill="${C.mute}">${join(also)}</text>`;
  }).join("\n");
  const body = `<text x="${X.layer}" y="48" class="lbl">LAYER</text>
<text x="${X.main}" y="48" class="lbl" style="fill:${C.acc}">MAIN TOOLS</text>
<text x="${X.also}" y="48" class="lbl">ALSO USE</text>
<line x1="40" y1="${top}" x2="960" y2="${top}" stroke="${C.dim}"/>
${rows}`;
  return card(W, H, PROFILE.stack.map(([l, m, a]) => `${l}: ${m.join(", ")}; also ${a.join(", ")}`).join(". "), body);
}

// ---------- building site: the last 12 months as a building under construction ----------
// About 80% of the year is already built. A tower crane and a crew lay the rest, block by block, on a loop.
// Pure SVG animation (SMIL), so it plays inside the README image.

function buildingSite(list, today) {
  const SPEED = 2; // 1 = slow, 2 = twice as fast
  const SKIN = "#e2c4a6", SHIRT = "#5a6170", PANTS = "#353b47", VEST = "#2c3038", STEEL = "#4a4e56", STEEL2 = "#3a3d44";
  const RAMP = ["#17191c", "#3a4612", "#6a8417", "#a4cc24", C.acc];
  const GX = 28, P = 10.6, CS = 8.4, GY = 92, GROUND = 192, JY = 46, UP = JY + 13, MX = 640, PX = 610, PICK = GROUND - 14;

  // last 53 weeks, like the graph on a GitHub profile
  const counts = new Map(list.map((d) => [d.key, d.c]));
  const end = new Date(today + "T00:00:00Z");
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 364 - end.getUTCDay());
  const cells = [];
  for (let d = new Date(start), k = 0; d <= end; d.setUTCDate(d.getUTCDate() + 1), k++)
    cells.push({ c: counts.get(ymd(d)) ?? 0, w: Math.floor(k / 7), wd: d.getUTCDay(), m: d.getUTCMonth(), date: d.getUTCDate() });
  const nz = cells.filter((c) => c.c).map((c) => c.c).sort((a, b) => a - b);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] ?? 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const lv = (c) => (c <= 0 ? 0 : c <= cuts[0] ? 1 : c <= cuts[1] ? 2 : c <= cuts[2] ? 3 : 4);
  const X = (c) => GX + c.w * P, Y = (c) => GY + c.wd * P;
  const TOTAL = cells.reduce((a, c) => a + c.c, 0);
  const act = cells.map((c, i) => (c.c ? i : -1)).filter((i) => i >= 0);
  const nR = Math.max(1, Math.round(act.length * 0.2));
  const built = act.slice(0, act.length - nR), rem = act.slice(-nR);
  const DONE0 = built.reduce((a, i) => a + cells[i].c, 0);

  // timeline, in milliseconds
  const J = 3600 / SPEED, END = nR * J, HOLD = 5000 / SPEED, RESET = 1400 / SPEED, CYC = END + HOLD + RESET;
  const n2 = (v) => +v.toFixed(2);
  const IO = ".65 0 .35 1", LIN = "0 0 1 1";

  // frames: [[time, value, "io" | "lin" | "step"], ...] -> one SMIL element on the shared clock
  function anim(attr, frames, { tag = "animate", type = "" } = {}) {
    const f = frames.map(([t, v, e]) => ({ t: Math.max(0, Math.min(CYC, t)), v: String(v), e: e || "lin" })).sort((a, b) => a.t - b.t);
    const pts = [];
    if (f[0].t > 0) pts.push({ t: 0, v: f[0].v, e: "lin" });
    for (const p of f) {
      const prev = pts[pts.length - 1];
      if (p.e === "step" && prev) {
        if (p.v === prev.v) continue;
        pts.push({ t: Math.max(p.t - 0.5, prev.t), v: prev.v, e: "lin" });
        pts.push({ t: p.t, v: p.v, e: "lin" });
      } else pts.push(p);
    }
    if (pts[pts.length - 1].t < CYC) pts.push({ t: CYC, v: pts[pts.length - 1].v, e: "lin" });
    let last = -1;
    const kt = pts.map((p, i) => {
      let k = i === pts.length - 1 ? 1 : +(p.t / CYC).toFixed(6);
      if (i === 0) k = 0;
      if (k <= last) k = +(last + 0.000001).toFixed(6);
      last = k;
      return k;
    });
    kt[kt.length - 1] = 1;
    const splines = pts.slice(1).map((p) => (p.e === "io" ? IO : LIN)).join(";");
    return `<${tag} attributeName="${attr}"${type ? ` type="${type}"` : ""} dur="${n2(CYC / 1000)}s" repeatCount="indefinite" calcMode="spline" keyTimes="${kt.join(";")}" keySplines="${splines}" values="${pts.map((p) => p.v).join(";")}"/>`;
  }
  const loop = (attr, values, dur, extra = "") => `<animate attributeName="${attr}" values="${values}" dur="${dur}s" repeatCount="indefinite"${extra}/>`;
  const spin = (values, dur, extra = "") => `<animateTransform attributeName="transform" type="rotate" values="${values}" dur="${dur}s" repeatCount="indefinite"${extra}/>`;

  // little people
  const arm = (col, a, inner = "", tool = "", swing = "") =>
    `<g transform="rotate(${n2(a)})">${inner}<g>${swing}<line x1="0" y1="0" x2="0" y2="6" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/><circle cy="6.6" r="1.1" fill="${SKIN}"/>${tool}</g></g>`;
  function person({ kneel = false, mask = false, back = "", front = "", walk = 0 }) {
    const H = kneel ? -6 : -8, T = H - 7.6, HY = T - 3.2, SY = T + 1.2;
    let legs;
    if (kneel) {
      legs = `<path d="M0 ${H}L4 ${H}L4 -0.4" fill="none" stroke="${PANTS}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<path d="M-0.5 ${H}L-2.5 -0.6L-6 -0.6" fill="none" stroke="${PANTS}" stroke-width="2.6" stroke-linejoin="round"/>` +
        `<rect x="3" y="-1.6" width="3.4" height="1.6" rx=".4" fill="#1f2226"/>`;
    } else {
      const leg = (s) => `<g transform="translate(${s * 0.3} ${H})"><g>${walk ? spin(`${-s * 18};${s * 18};${-s * 18}`, walk) : ""}` +
        `<rect x="-1.2" width="2.4" height="6.6" fill="${PANTS}"/><rect x="-1.4" y="6.4" width="3.6" height="1.6" rx=".4" fill="#1f2226"/></g></g>`;
      legs = leg(-1) + leg(1);
    }
    const face = mask
      ? `<rect x="-.4" y="${HY - 1.9}" width="3.4" height="3.6" rx=".6" fill="#1b1d21" stroke="#3a3d44" stroke-width=".4"/>`
      : `<circle cx="1.4" cy="${HY - 0.2}" r=".35" fill="#2a2420"/>`;
    return `<g transform="translate(-0.4 ${SY})">${back}</g>${legs}` +
      `<rect x="-3.4" y="${T}" width="6.8" height="7.8" rx="1.4" fill="${VEST}"/>` +
      `<path d="M-3.4 ${T + 3.4}H3.4M-3.4 ${T + 5.8}H3.4" stroke="${C.acc}" stroke-width=".9"/>` +
      `<path d="M-1.4 ${T}v3M1.4 ${T}v3" stroke="${C.acc}" stroke-width=".7"/>` +
      `<circle cy="${HY}" r="2.6" fill="${SKIN}"/>${face}` +
      `<path d="M-3 ${HY - 0.5}A3 3 0 0 1 3 ${HY - 0.5}Z" fill="${C.acc}"/>` +
      `<line x1="-3.2" y1="${HY - 0.5}" x2="4.4" y2="${HY - 0.5}" stroke="${C.acc}" stroke-width="1.1" stroke-linecap="round"/>` +
      `<g transform="translate(0.4 ${SY})">${front}</g>`;
  }
  const SY_STAND = -8 - 7.6 + 1.2, SY_KNEEL = -6 - 7.6 + 1.2, S = 0.9;
  const ang = (dx, dy) => (Math.atan2(-dx, dy) * 180) / Math.PI;

  // where the lift parks for each new block, and what the crew aims at
  const jobs = rem.map((ci) => {
    const c = cells[ci], lx = Math.min(574, Math.max(46, X(c) + CS / 2)), py = Math.min(GROUND - 9, Y(c) + CS + 15);
    const hs = { x: -6 + 0.36, y: SY_STAND * S };
    const th = ang(X(c) + 2 - lx - hs.x, Y(c) + CS / 2 - py - hs.y);
    const tip = { x: (11 - (X(c) + CS - 0.5 - lx)) / S, y: (Y(c) + CS - 0.3 - py) / S }; // welder's own (mirrored) coordinates
    const wa = ang(tip.x - 0.4, tip.y - SY_KNEEL);
    const r = (wa * Math.PI) / 180;
    const flame = { x: 11 - S * (0.4 - 11.6 * Math.sin(r)), y: S * (SY_KNEEL + 11.6 * Math.cos(r)) };
    return { c, lx, py, th, wa, flame };
  });

  // ---- frames for everything that moves ----
  const fx = [], fhy = [], fload = [], ffill = [], fpal = [], flx = [], fpy = [], fh = [], fwork = [], fth = [], fwa = [], fsp = [];
  const bt = GROUND - 7.5;
  jobs.forEach((jb, j) => {
    const t0 = j * J, at = (k) => t0 + k * J, cx = X(jb.c) + CS / 2, dn = Y(jb.c) - 7, prev = j ? jobs[j - 1] : jb;
    fx.push([at(0.32), PX], [at(0.5), cx, "io"], [at(0.84), cx], [at(1), PX, "io"]);
    fhy.push([at(0), UP], [at(0.14), PICK, "io"], [at(0.18), PICK], [at(0.32), UP, "io"], [at(0.5), UP], [at(0.66), dn, "io"], [at(0.7), dn], [at(0.84), UP, "io"]);
    fload.push([at(0.16), 1, "step"], [at(0.7), 0, "step"]);
    ffill.push([at(0), RAMP[lv(jb.c.c)], "step"]);
    fpal.push([at(0.16), 0, "step"], [at(0.9), 1, "step"]);
    flx.push([at(0.3), `${n2(prev.lx)} 0`], [at(0.55), `${n2(jb.lx)} 0`, "io"]);
    fpy.push([at(0.3), `0 ${n2(prev.py)}`], [at(0.55), `0 ${n2(jb.py)}`, "io"]);
    fh.push([at(0.3), `1 ${n2(bt - prev.py - 2.6)}`], [at(0.55), `1 ${n2(bt - jb.py - 2.6)}`, "io"]);
    fwork.push([at(0), j ? 1 : 0, "step"], [at(0.27), 0, "step"], [at(0.72), 1, "step"]);
    fth.push([at(0.5), n2(jb.th), "step"]);
    fwa.push([at(0.5), n2(jb.wa), "step"]);
    fsp.push([at(0.5), `${n2(jb.flame.x)} ${n2(jb.flame.y)}`, "step"]);
  });
  const lastJ = jobs[jobs.length - 1];
  fx.push([END, PX]); fhy.push([END, UP]); fwork.push([END, 1, "step"], [END + 2600 / SPEED, 0, "step"]);
  [fth, fwa].forEach((f, i) => f.unshift([0, n2(i ? jobs[0].wa : jobs[0].th)]));
  fsp.unshift([0, `${n2(jobs[0].flame.x)} ${n2(jobs[0].flame.y)}`]);
  const notWork = fwork.map(([t, v, e]) => [t, 1 - v, e]);

  // blocks still to lay, and the counter
  let done = DONE0;
  const steps = [[0, DONE0]];
  const remRects = rem.map((ci, k) => {
    const c = cells[ci], pt = k * J + 0.7 * J;
    done += c.c; steps.push([pt, done]);
    return `<rect x="${n2(X(c))}" y="${n2(Y(c))}" width="${CS}" height="${CS}" rx="1.8" fill="${RAMP[lv(c.c)]}" opacity="0">` +
      anim("opacity", [[0, 0], [pt, 1, "step"], [END + HOLD, 1], [CYC, 0, "io"]]) +
      anim("fill", [[0, "#ffffff"], [pt + 300 / SPEED, RAMP[lv(c.c)], "step"]]) + `</rect>`;
  }).join("");
  const counter = steps.map(([t, v], i) => {
    const next = steps[i + 1]?.[0] ?? CYC;
    const fr = i === 0 ? [[0, 1], [next, 0, "step"]] : [[0, 0], [t, 1, "step"], [next, 0, "step"]];
    if (i === steps.length - 1) fr.splice(2);
    return `<text x="520" y="22" text-anchor="end" class="mo" font-size="12" fill="${C.ink}" opacity="${i ? 0 : 1}">${v} / ${TOTAL}${anim("opacity", fr)}</text>`;
  }).join("");
  const barFrames = steps.flatMap(([t, v], i) => (i ? [[t, n2((110 * steps[i - 1][1]) / TOTAL)], [t + 300 / SPEED, n2((110 * v) / TOTAL), "io"]] : [[0, n2((110 * v) / TOTAL)]]));
  barFrames.push([END + HOLD, 110], [CYC, n2((110 * DONE0) / TOTAL), "io"]);

  // ---- static scene ----
  let s = "";
  s += `<text x="20" y="22" class="mo" font-size="11" fill="${C.mute}" letter-spacing=".08em">UNDER CONSTRUCTION · LAST 12 MONTHS</text>`;
  s += counter + `<text x="556" y="22" text-anchor="end" class="mo" font-size="11" fill="${C.mute}" letter-spacing=".08em">DONE</text>`;
  s += `<rect x="446" y="28" width="110" height="3" rx="1.5" fill="#1d1f23"/><rect x="446" y="28" width="${n2((110 * DONE0) / TOTAL)}" height="3" rx="1.5" fill="${C.acc}">${anim("width", barFrames)}</rect>`;
  let lm = -1, lx0 = -99;
  for (const c of cells) if (c.m !== lm && c.date <= 7) { const x = X(c); if (x - lx0 > 28) { s += `<text x="${n2(x)}" y="${GY - 6}" class="mo" font-size="10" fill="${C.dim}">${MONTHS[c.m]}</text>`; lx0 = x; } lm = c.m; }
  for (const c of cells) s += `<rect x="${n2(X(c) + 0.5)}" y="${n2(Y(c) + 0.5)}" width="${CS - 1}" height="${CS - 1}" rx="1.4" fill="#121316" stroke="#262930" stroke-width=".6" stroke-dasharray="2 1.4"/>`;
  const sx0 = X(cells[rem[0]]) - 6, sx1 = GX + 53 * P + 2;
  for (let x = sx0; x <= sx1; x += P * 3) s += `<line x1="${n2(x)}" y1="${GY - 10}" x2="${n2(x)}" y2="${GROUND}" stroke="#2b2e34"/>`;
  for (const y of [GY - 10, GY + 3 * P - 1, GY + 6 * P - 1]) s += `<line x1="${n2(sx0)}" y1="${n2(y)}" x2="${n2(sx1)}" y2="${n2(y)}" stroke="#2b2e34"/>`;
  for (const i of built) { const c = cells[i]; s += `<rect x="${n2(X(c))}" y="${n2(Y(c))}" width="${CS}" height="${CS}" rx="1.8" fill="${RAMP[lv(c.c)]}"/>`; }
  s += remRects;

  // tower crane
  const JL = Math.min(300, ...rem.map((i) => X(cells[i]) - 16));
  for (let y = JY; y < GROUND - 4; y += 9) s += `<path d="M${MX - 5} ${y}L${MX + 5} ${y + 9}M${MX + 5} ${y}L${MX - 5} ${y + 9}" stroke="${STEEL2}" stroke-width=".7"/>`;
  s += `<path d="M${MX - 5} ${JY}V${GROUND - 4}M${MX + 5} ${JY}V${GROUND - 4}" stroke="${STEEL}" stroke-width="1.3"/>`;
  s += `<rect x="${MX - 11}" y="${GROUND - 4}" width="22" height="4" fill="#2a2d33"/>`;
  s += `<path d="M${n2(JL)} ${JY - 7}H${MX}M${n2(JL)} ${JY}H${MX}M${n2(JL)} ${JY - 7}V${JY}" stroke="${STEEL}" stroke-width="1.2"/>`;
  let truss = "";
  for (let x = JL; x < MX - 1; x += 9) truss += `M${n2(x)} ${JY}L${n2(x + 4.5)} ${JY - 7}L${n2(x + 9)} ${JY}`;
  s += `<path d="${truss}" fill="none" stroke="${STEEL2}" stroke-width=".7"/>`;
  s += `<path d="M${MX} ${JY - 4}H676M${MX} ${JY}H676" stroke="${STEEL}" stroke-width="1.2"/>`;
  s += `<rect x="662" y="${JY}" width="12" height="6" fill="#33363d"/><rect x="662" y="${JY + 6.5}" width="12" height="6" fill="#2b2e34"/>`;
  s += `<path d="M${MX - 5} ${JY - 7}L${MX} ${JY - 24}L${MX + 5} ${JY - 7}" fill="none" stroke="${STEEL}" stroke-width="1.1"/>`;
  s += `<path d="M${MX} ${JY - 24}L${n2(JL + 40)} ${JY - 7}M${MX} ${JY - 24}L676 ${JY - 4}" stroke="${STEEL2}" stroke-width=".6"/>`;
  s += `<rect x="${MX - 16}" y="${JY + 1}" width="10" height="9" rx="1" fill="#1d1f23" stroke="${STEEL}" stroke-width=".8"/><rect x="${MX - 15}" y="${JY + 2.5}" width="5" height="4" fill="${C.acc}" opacity=".45"/>`;
  s += `<circle cx="${MX}" cy="${JY - 25}" r="1.5" fill="${C.acc}">${loop("opacity", "1;.15;1", 1.7, ' calcMode="discrete"')}</circle>`;
  s += `<circle cx="${n2(JL)}" cy="${JY - 8}" r="1.2" fill="${C.acc}">${loop("opacity", ".15;1;.15", 1.7, ' calcMode="discrete"')}</circle>`;
  // pallet of blocks at the foot of the crane
  s += `<rect x="600" y="${GROUND - 3}" width="20" height="3" fill="#5a4a38"/>`;
  s += `<rect x="601" y="${GROUND - 3 - CS}" width="${CS}" height="${CS}" rx="1.5" fill="${RAMP[2]}"/><rect x="611" y="${GROUND - 3 - CS}" width="${CS}" height="${CS}" rx="1.5" fill="${RAMP[3]}"/>`;
  s += `<rect x="${PX - CS / 2}" y="${GROUND - 3.5 - 2 * CS}" width="${CS}" height="${CS}" rx="1.5" fill="${C.acc}">${anim("opacity", [[0, 1], ...fpal])}</rect>`;

  // worker with a wheelbarrow, walking up and down the finished part
  const A = 48, B = Math.min(sx0 - 60, 330);
  const barrow = `<path d="M3 -9.5L9 -6.5" stroke="#6a6f78"/><path d="M6 -9L19 -9L16.5 -4.5L8 -4.5Z" fill="#3d424b" stroke="#5a6070" stroke-width=".6"/>` +
    `<rect x="9.5" y="-12" width="5.5" height="3.4" rx=".8" fill="${RAMP[3]}"/><path d="M9 -4.5V-1" stroke="#5a6070" stroke-width=".8"/>` +
    `<g transform="translate(17 -2.4)"><g>${spin("0;360", 1.1)}<circle r="2.4" fill="#1f2226" stroke="#6a6f78" stroke-width=".6"/><path d="M-2 0H2" stroke="#6a6f78" stroke-width=".5"/></g></g>` +
    `<g transform="scale(${S})">${person({ walk: 0.3, back: arm("#4b515e", -44), front: arm(SHIRT, -48) })}</g>`;
  s += `<g transform="translate(${A} ${GROUND})"><animateTransform attributeName="transform" type="translate" dur="${24 / SPEED}s" repeatCount="indefinite" keyTimes="0;.5;.5001;1" values="${A} ${GROUND};${n2(B)} ${GROUND};${n2(B + 24)} ${GROUND};${A + 24} ${GROUND}"/>` +
    `<g><animateTransform attributeName="transform" type="scale" dur="${24 / SPEED}s" repeatCount="indefinite" calcMode="discrete" keyTimes="0;.5" values="1 1;-1 1"/>${barrow}</g></g>`;

  // scissor lift with a hammer hand and a welder
  let p1 = [], p2 = [];
  for (let i = 0; i <= 5; i++) { p1.push(`${i % 2 ? 13 : -13},${n2(-i / 5)}`); p2.push(`${i % 2 ? -13 : 13},${n2(-i / 5)}`); }
  const j0 = jobs[0];
  const hammer = `<path d="M0 5.6V11.4" stroke="#9b7a55" stroke-width="1.1" stroke-linecap="round"/><rect x="-2.3" y="10.4" width="4.6" height="2.3" rx=".4" fill="#a7adb7"/>`;
  const swing = `<animateTransform attributeName="transform" type="rotate" values="0;-75;0;0" keyTimes="0;.62;.76;1" calcMode="spline" keySplines=".45 0 .55 1;.6 0 1 1;0 0 1 1" dur="${n2(0.76 / SPEED)}s" repeatCount="indefinite"/>`;
  const rot = (f) => anim("transform", f, { tag: "animateTransform", type: "rotate" });
  const workOn = anim("opacity", [[0, 0], ...fwork]), workOff = anim("opacity", [[0, 1], ...notWork]);
  const hammerArmWork = `<g>${workOn}${arm(SHIRT, j0.th, rot(fth), hammer, swing)}</g>`;
  const hammerArmRest = `<g>${workOff}${arm(SHIRT, -15, "", hammer)}</g>`;
  const torch = `<path d="M0 6.2V11" stroke="#a7adb7" stroke-width="1.2" stroke-linecap="round"/>`;
  const welderArmWork = `<g>${workOn}${arm(SHIRT, j0.wa, rot(fwa), torch)}</g>`;
  const welderArmRest = `<g>${workOff}${arm(SHIRT, -10, "", torch)}</g>`;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let sparks = "";
  for (let i = 0; i < 12; i++) {
    const dx = n2((rnd() - 0.5) * 16), up = n2(-2 - rnd() * 5), fall = n2(4 + rnd() * 6), d = n2(0.35 + rnd() * 0.35), b = n2(-rnd() * d);
    sparks += `<circle r=".7" fill="${i % 2 ? "#ffffff" : C.acc}">` +
      `<animate attributeName="cx" values="0;${dx}" dur="${d}s" begin="${b}s" repeatCount="indefinite"/>` +
      `<animate attributeName="cy" values="0;${up};${fall}" keyTimes="0;.35;1" calcMode="spline" keySplines="0 0 .5 1;.5 0 1 1" dur="${d}s" begin="${b}s" repeatCount="indefinite"/>` +
      `<animate attributeName="opacity" values="1;0" dur="${d}s" begin="${b}s" repeatCount="indefinite"/></circle>`;
  }
  const flameGrp = `<g transform="translate(${n2(j0.flame.x)} ${n2(j0.flame.y)})">${anim("transform", [...fsp], { tag: "animateTransform", type: "translate" })}` +
    `<g opacity="0">${workOn}<circle r="3.2" fill="${C.acc}" opacity=".22"/><circle r="1.2" fill="#ffffff">${loop("opacity", "1;.55;.9;.6;1", 0.3)}</circle>${sparks}</g></g>`;
  const crew =
    `<g transform="translate(-6 0) scale(${S})">${person({ back: arm("#4b515e", 35), front: hammerArmWork + hammerArmRest })}</g>` +
    `<g transform="translate(11 0) scale(${-S} ${S})">${person({ kneel: true, mask: true, back: arm("#4b515e", -5), front: welderArmWork + welderArmRest })}</g>`;
  s += `<g transform="translate(${n2(j0.lx)} 0)">${anim("transform", [[0, `${n2(j0.lx)} 0`], ...flx], { tag: "animateTransform", type: "translate" })}` +
    `<g transform="translate(0 ${bt})"><g transform="scale(1 ${n2(bt - j0.py - 2.6)})">${anim("transform", [[0, `1 ${n2(bt - j0.py - 2.6)}`], ...fh], { tag: "animateTransform", type: "scale" })}` +
    `<polyline points="${p1.join(" ")}" fill="none" stroke="#6a6f78" stroke-width="1.1" vector-effect="non-scaling-stroke"/>` +
    `<polyline points="${p2.join(" ")}" fill="none" stroke="#6a6f78" stroke-width="1.1" vector-effect="non-scaling-stroke"/></g></g>` +
    `<rect x="-16" y="${GROUND - 7.5}" width="32" height="4.5" rx="1" fill="#2f333b" stroke="${C.acc}" stroke-width=".5"/>` +
    `<circle cx="-11" cy="${GROUND - 2.2}" r="2" fill="#1f2226"/><circle cx="11" cy="${GROUND - 2.2}" r="2" fill="#1f2226"/>` +
    `<g transform="translate(0 ${n2(j0.py)})">${anim("transform", [[0, `0 ${n2(j0.py)}`], ...fpy], { tag: "animateTransform", type: "translate" })}` +
    `<rect x="-18" width="36" height="2.6" rx=".6" fill="${STEEL}"/>${crew}${flameGrp}` +
    `<path d="M-17 0v-8M17 0v-8M-17 -8H17M-17 -4H17" fill="none" stroke="#7a7f88" stroke-width=".9"/></g></g>`;

  // crane trolley, hook and load
  const hyFrames = [[0, UP], ...fhy];
  const cable = (x) => `<line x1="${x}" y1="${JY + 3}" x2="${x}" y2="${UP - 2}" stroke="${C.mute}" stroke-width=".6">${anim("y2", hyFrames.map(([t, v, e]) => [t, n2(v - 2), e]))}</line>`;
  s += `<g transform="translate(${PX} 0)">${anim("transform", [[0, `${PX} 0`], ...fx.map(([t, v, e]) => [t, `${n2(v)} 0`, e])], { tag: "animateTransform", type: "translate" })}` +
    `<rect x="-5.5" y="${JY - 0.5}" width="11" height="3.5" rx=".8" fill="#6a6f78"/>${cable(-1.5)}${cable(1.5)}` +
    `<g transform="translate(0 ${UP})">${anim("transform", hyFrames.map(([t, v, e]) => [t, `0 ${n2(v)}`, e]), { tag: "animateTransform", type: "translate" })}` +
    `<rect x="-2.5" y="-3" width="5" height="4" rx=".8" fill="${C.acc}"/><path d="M0 1v1.6a1.7 1.7 0 1 1 -2.2 1.4" fill="none" stroke="${C.ink}" stroke-width=".9"/>` +
    `<g opacity="0">${anim("opacity", [[0, 0], ...fload])}<path d="M0 3L${n2(-CS / 2 + 1)} 7M0 3L${n2(CS / 2 - 1)} 7" stroke="${C.mute}" stroke-width=".5"/>` +
    `<rect x="${-CS / 2}" y="7" width="${CS}" height="${CS}" rx="1.5" fill="${RAMP[lv(j0.c.c)]}">${anim("fill", [[0, RAMP[lv(j0.c.c)]], ...ffill])}</rect></g></g></g>`;

  // signalman under the counter-jib
  const flag = `<path d="M0 5V13" stroke="#9aa0aa" stroke-width=".7"/><path d="M0 9.5L4.5 11L0 13Z" fill="${C.acc}"/>`;
  const radio = `<rect x="-1" y="5.6" width="2" height="3.4" rx=".5" fill="#1b1d21"/>`;
  s += `<g transform="translate(664 ${GROUND}) scale(${-S} ${S})">${person({ back: arm("#4b515e", -165, "", radio), front: arm(SHIRT, -150, "", flag, spin("0;-28;0;28;0", 1.3)) })}</g>`;

  // ground
  let stripes = "";
  for (let x = 12; x < 668; x += 10) stripes += `M${x} ${GROUND + 1}l5 0l-4 5l-5 0z`;
  s += `<path d="M12 ${GROUND}H668" stroke="#2a2d33"/><path d="${stripes}" fill="${C.acc}" opacity=".22"/>`;

  const W = 1000, K = W / 680, H = Math.round(206 * K);
  return card(W, H, `The last 12 months as a building under construction: ${TOTAL} contributions, ${DONE0} already built, the rest being laid by a crane and a crew.`,
    `<g transform="scale(${n2(K)})">${s}</g>`);
}

// ---------- contact, the closing card ----------

function contact() {
  const W = 1000, H = 276;
  const body = `<text x="40" y="50" class="lbl acc">05 · CONTACT</text>
<text x="40" y="122" class="se" font-size="50" fill="${C.ink}">Let’s build something</text>
<text x="40" y="178" class="se" font-size="50" font-style="italic" fill="${C.mute}">that holds up.</text>
<line x1="40" y1="214" x2="960" y2="214" stroke="${C.line}"/>
<circle cx="47" cy="244" r="5" fill="${C.acc}" class="pulse"/>
<text x="62" y="249" class="mo" font-size="15" fill="${C.ink}" letter-spacing=".06em">OPEN TO NEW ROLES</text>
<text x="960" y="249" class="mo" font-size="15" fill="${C.mute}" text-anchor="end" letter-spacing=".06em">${esc(PROFILE.place.toUpperCase())} · ONSITE OR REMOTE</text>`;
  return card(W, H, `Let's build something that holds up. Open to new roles, ${PROFILE.place}, onsite or remote.`, body,
    `.pulse{animation:pulse 1.8s ease-in-out infinite}@keyframes pulse{50%{opacity:.2}}`);
}

// ---------- footer ----------

function footer() {
  const W = 1000, H = 64;
  const body = `<text x="40" y="38" class="lbl">${esc(PROFILE.name.toUpperCase())} — END OF SHEET</text>
<text x="960" y="38" class="lbl" text-anchor="end">THANKS FOR READING</text>`;
  return card(W, H, "End of sheet. Thanks for reading.", body);
}

// ---------- main ----------

const today = ymd(process.env.TODAY ? new Date(process.env.TODAY) : new Date());
const data = process.env.DATA ? JSON.parse(readFileSync(process.env.DATA, "utf8")) : await fetchData();
const list = timeline(data, today);
mkdirSync(OUT_DIR, { recursive: true });
const files = {
  "header.svg": header(today),
  "activity.svg": activity(list, data.repos, today),
  "building.svg": buildingSite(list, today),
  "experience.svg": changelog(),
  "stack.svg": stackSheet(),
  "contact.svg": contact(),
  "footer.svg": footer(),
};
PROFILE.sections.forEach(([file, title, caption], i) => { files[`${file}.svg`] = strip(i + 1, title, caption); });
for (const [name, svg] of Object.entries(files)) writeFileSync(`${OUT_DIR}/${name}`, svg);
console.log(`Wrote ${Object.keys(files).join(", ")} to ${OUT_DIR}/`);
