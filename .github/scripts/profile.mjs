// Builds every picture in the profile README, in one consistent style.
// Run by .github/workflows/metrics.yml once a day. No dependencies (Node 20+).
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
  now: "Junior Software Developer at JoinWith",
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
    ["s-activity", "Activity", "updated daily"],
    ["s-contact", "Contact", "open to new roles"],
  ],
  // Newest first. now: true marks the current role.
  log: [
    { when: "2026.06 — now", what: "Junior Software Developer", where: "JoinWith · Nagpur, onsite", now: true },
    { when: "2026.03 — 06", what: "Full Stack Developer Intern", where: "JoinWith · remote" },
    { when: "2026", what: "B.Tech, Computer Science and Engineering", where: "VIT · CGPA 8.47" },
    { when: "2025.12", what: "Social volunteer", where: "Organic farming awareness across five villages, Jalna" },
    { when: "2024 — 25", what: "Logistics and vendors, Marathi Club", where: "VIT · 500+ attendee festival, 15% budget surplus" },
    { when: "cert.", what: "Full Stack Web Development (MERN)", where: "SmartBridge" },
  ],
  stack: [
    ["Frontend", ["React", "Next.js", "TypeScript", "JavaScript", "Tailwind CSS", "HTML · CSS"]],
    ["Backend", ["Node.js", "Express", "Socket.IO", "RabbitMQ", "BullMQ", "REST APIs"]],
    ["Data", ["PostgreSQL", "Redis", "TypeORM", "MongoDB", "MySQL", "SQL"]],
    ["Tooling", ["Git", "Docker", "GitHub Actions", "Vitest", "Postman", "Vercel · Render"]],
  ],
  also: "Also: C++ for data structures and algorithms",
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
      `<text x="${x - 8}" y="${y - 10}" class="mo" font-size="12" fill="${C.ink}" text-anchor="end">${m}th</text></g>`;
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
  const W = 1000, colW = 230, H = 324;
  const cols = PROFILE.stack.map(([head, items], c) => {
    const x = 40 + c * colW;
    const list = items.map((it, i) =>
      `<rect x="${x}" y="${96 + i * 30}" width="7" height="7" class="acc"/><text x="${x + 18}" y="${104 + i * 30}" class="mo" font-size="15" fill="${C.ink}">${esc(it)}</text>`).join("");
    return `<text x="${x}" y="52" class="lbl">${String(c + 1).padStart(2, "0")} / ${head.toUpperCase()}</text>
<line x1="${x}" y1="68" x2="${x + colW - 30}" y2="68" stroke="${C.line}"/>${list}`;
  }).join("");
  const body = `${cols}<text x="40" y="${H - 34}" class="se" font-size="16" font-style="italic" fill="${C.mute}">${esc(PROFILE.also)}</text>`;
  return card(W, H, PROFILE.stack.map(([h, it]) => `${h}: ${it.join(", ")}`).join(". "), body);
}

// ---------- footer ----------

function footer(today) {
  const W = 1000, H = 64;
  const body = `<text x="40" y="38" class="lbl">${esc(PROFILE.name.toUpperCase())} — END OF SHEET</text>
<text x="960" y="38" class="lbl" text-anchor="end">LAST UPDATED ${today} · BUILT BY A SCRIPT IN THIS REPO</text>`;
  return card(W, H, `Last updated ${today}`, body);
}

// ---------- main ----------

const today = ymd(process.env.TODAY ? new Date(process.env.TODAY) : new Date());
const data = process.env.DATA ? JSON.parse(readFileSync(process.env.DATA, "utf8")) : await fetchData();
const list = timeline(data, today);
mkdirSync(OUT_DIR, { recursive: true });
const files = {
  "header.svg": header(today),
  "activity.svg": activity(list, data.repos, today),
  "experience.svg": changelog(),
  "stack.svg": stackSheet(),
  "footer.svg": footer(today),
};
PROFILE.sections.forEach(([file, title, caption], i) => { files[`${file}.svg`] = strip(i + 1, title, caption); });
for (const [name, svg] of Object.entries(files)) writeFileSync(`${OUT_DIR}/${name}`, svg);
console.log(`Wrote ${Object.keys(files).join(", ")} to ${OUT_DIR}/`);
