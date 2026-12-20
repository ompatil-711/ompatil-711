// Draws every GitHub contribution since the account was created:
//   metrics/galaxy.svg     one star per day, spiralling out from day one
//   metrics/rhythm.svg     which weekday, month and year you code the most
// Run by .github/workflows/metrics.yml. No dependencies (Node 20+).
//
//   GH_TOKEN  personal access token (no scopes needed)
//   GH_LOGIN  GitHub username   (default: ompatil-711)
//   OUT_DIR   output folder     (default: metrics)
//   DATA      optional JSON {createdAt, days:[{date,count}]} to use instead of the API

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const LOGIN = process.env.GH_LOGIN || "ompatil-711";
const OUT_DIR = process.env.OUT_DIR || "metrics";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const W = 480, H = 400;

// ---------- data ----------

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${process.env.GH_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "profile-visuals",
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors ?? json)}`);
  return json.data;
}

async function fetchData() {
  if (!process.env.GH_TOKEN) throw new Error("GH_TOKEN is empty: check the secret name in metrics.yml");
  const { user } = await gql("query($l:String!){user(login:$l){createdAt}}", { l: LOGIN });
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
  return { createdAt: user.createdAt, days };
}

const ymd = (d) => d.toISOString().slice(0, 10);
const r1 = (n) => Math.round(n * 10) / 10;
const monthName = (key) => `${MONTHS[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;

// Every day from the join date to today, in order, with its count.
function timeline({ createdAt, days }, today) {
  const counts = new Map(days.map((d) => [d.date, d.count]));
  const list = [];
  for (let d = new Date(createdAt.slice(0, 10) + "T00:00:00Z"); ymd(d) <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = ymd(d);
    list.push({ key, c: counts.get(key) ?? 0 });
  }
  return list;
}

function summary(list) {
  let total = 0, active = 0, best = 0, longest = 0, run = 0;
  for (const { c } of list) {
    total += c;
    if (c > 0) active++;
    best = Math.max(best, c);
    run = c > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return { total, active, best, longest };
}

// Deterministic pseudo-random numbers, so the picture only changes when the data does.
function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

const BASE_CSS = `text{font-family:'Segoe UI',Ubuntu,'Helvetica Neue',Arial,sans-serif}
.h{font-size:20px;font-weight:700;fill:#fff}.sub{font-size:12px;fill:#b9a3c0}
.sv{font-size:17px;font-weight:700;fill:url(#ac)}.sl{font-size:10.5px;fill:#9c8ab0;letter-spacing:.05em}
.ft{font-size:11px;fill:#8f7fa3}`;

const FRAME = (id) => `<defs>
<linearGradient id="bg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d0a1f"/><stop offset="1" stop-color="#1c1235"/></linearGradient>
<linearGradient id="ac" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff79c6"/><stop offset="1" stop-color="#f6a56b"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffb4d9" stop-opacity=".55"/><stop offset="1" stop-color="#ff79c6" stop-opacity="0"/></radialGradient>
</defs>
<rect width="${W}" height="${H}" rx="14" fill="url(#bg${id})"/>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="14" fill="none" stroke="#2f2652"/>`;

function statRow(items, y) {
  const colW = (W - 48) / items.length;
  return items.map(([v, l], i) => {
    const x = 24 + i * colW;
    return `<text x="${r1(x)}" y="${y}" class="sv">${v}</text><text x="${r1(x)}" y="${y + 16}" class="sl">${l.toUpperCase()}</text>`;
  }).join("");
}

// ---------- galaxy ----------

function galaxy(list, st) {
  const cx = W / 2, cy = 202, R = 132;
  const max = Math.max(1, ...list.map((d) => d.c));
  const nz = list.filter((d) => d.c > 0).map((d) => d.c).sort((a, b) => a - b);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] ?? 1;
  const cuts = [q(0.25), q(0.5), q(0.75)];
  const level = (c) => (c <= 0 ? 0 : c <= cuts[0] ? 1 : c <= cuts[1] ? 2 : c <= cuts[2] ? 3 : 4);
  const COL = ["#4a3f78", "#a8458a", "#e0559a", "#ff8fc8", "#ffc98a"];
  const k = R / Math.sqrt(Math.max(1, list.length - 1));
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));

  const rand = rng(7);
  const dust = Array.from({ length: 70 }, () => {
    const x = r1(rand() * W), y = r1(rand() * H), r = r1(0.4 + rand() * 0.8);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity="${r1(0.15 + rand() * 0.35)}"/>`;
  }).join("");

  const glows = [], stars = [];
  list.forEach(({ key, c }, i) => {
    const r = k * Math.sqrt(i), a = i * GOLDEN;
    const x = r1(cx + Math.cos(a) * r), y = r1(cy + Math.sin(a) * r);
    const lv = level(c);
    const delay = r1(0.2 + (2.8 * i) / list.length);
    if (c === 0) {
      stars.push(`<circle cx="${x}" cy="${y}" r=".9" fill="${COL[0]}" class="p" style="animation-delay:${delay}s"/>`);
      return;
    }
    const size = r1(1.5 + 4.2 * Math.sqrt(c / max));
    if (lv >= 3) glows.push(`<circle cx="${x}" cy="${y}" r="${r1(size * 3.2)}" fill="url(#glow)" class="p" style="animation-delay:${delay}s"/>`);
    stars.push(
      `<circle cx="${x}" cy="${y}" r="${size}" fill="${COL[lv]}" class="p s" style="animation-delay:${delay}s,${r1(delay + 0.6 + (i % 5) * 0.4)}s;animation-duration:.6s,${2.6 + (i % 4) * 0.7}s"><title>${c} on ${key}</title></circle>`,
    );
  });

  const last = list.length - 1, lr = k * Math.sqrt(last), la = last * GOLDEN;
  const tx = r1(cx + Math.cos(la) * lr), ty = r1(cy + Math.sin(la) * lr);
  const today = `<circle cx="${tx}" cy="${ty}" r="4" fill="none" stroke="#fff" stroke-width="1.2">
<animate attributeName="r" values="3;9;3" dur="2.4s" repeatCount="indefinite"/>
<animate attributeName="stroke-opacity" values=".9;0;.9" dur="2.4s" repeatCount="indefinite"/></circle>`;

  const legend = [0.9, 1.8, 2.8, 4, 5.4].map((r, i) => `<circle cx="${W - 122 + i * 16}" cy="34" r="${r}" fill="${COL[i]}"/>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t">
<title id="t">Contribution galaxy: ${st.total} contributions over ${list.length} days, one star per day</title>
${FRAME("g")}
<style>${BASE_CSS}
.p{animation:pop .6s cubic-bezier(.2,.9,.3,1.4) both}
.s{animation-name:pop,tw;animation-iteration-count:1,infinite;animation-timing-function:cubic-bezier(.2,.9,.3,1.4),ease-in-out}
@keyframes pop{from{opacity:0;transform:scale(0)}}
@keyframes tw{50%{opacity:.45}}
.p{transform-box:fill-box;transform-origin:center}
.spin{transform-box:view-box;transform-origin:${cx}px ${cy}px;animation:spin 240s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.p,.s,.spin{animation:none}}
</style>
${dust}
<text x="24" y="38" class="h">Contribution galaxy</text>
<text x="24" y="57" class="sub">1 star = 1 day · centre is day one, edge is today</text>
<g class="spin">${glows.join("")}${stars.join("")}
<circle cx="${cx}" cy="${cy}" r="3.2" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="10" fill="url(#glow)"/>
${today}</g>
${statRow([[st.total.toLocaleString("en-US"), "contributions"], [String(st.active), "active days"], [list.length.toLocaleString("en-US"), "days on GitHub"]], 352)}
<text x="${W - 134}" y="38" class="ft" text-anchor="end">less</text>${legend}<text x="${W - 24}" y="38" class="ft" text-anchor="end">more</text>
</svg>
`;
}

// ---------- coding rhythm ----------

function rhythm(list, st) {
  const CW = 450, CH = 195;
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const byDay = Array(7).fill(0), byMonth = new Map(), byYear = new Map();
  for (const { key, c } of list) {
    byDay[(new Date(key + "T00:00:00Z").getUTCDay() + 6) % 7] += c;
    byMonth.set(key.slice(0, 7), (byMonth.get(key.slice(0, 7)) ?? 0) + c);
    byYear.set(key.slice(0, 4), (byYear.get(key.slice(0, 4)) ?? 0) + c);
  }
  const topDay = byDay.indexOf(Math.max(...byDay));
  const [bm, bmc] = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0];
  const [by, byc] = [...byYear.entries()].sort((a, b) => b[1] - a[1])[0];

  const x0 = 26, bw = 22, gap = 8, base = 158, hMax = 92, maxD = Math.max(1, ...byDay);
  const bars = byDay.map((v, i) => {
    const h = Math.max(3, (hMax * v) / maxD), x = x0 + i * (bw + gap);
    const fill = i === topDay ? "url(#ac)" : "#3a2f5c";
    return `<rect x="${x}" y="${r1(base - h)}" width="${bw}" height="${r1(h)}" rx="4" fill="${fill}" class="b" style="animation-delay:${0.15 + i * 0.08}s"><title>${v} on ${DAYS[i]}s</title></rect>` +
      `<text x="${x + bw / 2}" y="${base + 18}" class="dl${i === topDay ? " on" : ""}" text-anchor="middle">${DAYS[i][0]}</text>`;
  }).join("");

  const fx = 262;
  const fact = (y, v, l, d) => `<g class="f" style="animation-delay:${d}s"><text x="${fx}" y="${y}" class="fv">${v}</text><text x="${fx}" y="${y + 16}" class="fl">${l}</text></g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}" viewBox="0 0 ${CW} ${CH}" role="img" aria-labelledby="t">
<title id="t">Coding rhythm: most productive on ${DAYS[topDay]}s, busiest month ${monthName(bm)} with ${bmc} contributions</title>
<defs><linearGradient id="ac" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff79c6"/><stop offset="1" stop-color="#f6a56b"/></linearGradient></defs>
<style>
text{font-family:'Segoe UI',Ubuntu,'Helvetica Neue',Arial,sans-serif}
.h{font-size:18px;font-weight:600;fill:#ff79c6}
.dl{font-size:11px;fill:#8b949e}.dl.on{fill:#f6a56b;font-weight:700}
.fv{font-size:16px;font-weight:700;fill:#fff}.fl{font-size:11px;fill:#8b949e}
.b{transform-box:fill-box;transform-origin:bottom;animation:grow .8s cubic-bezier(.2,.9,.3,1.2) both}
@keyframes grow{from{transform:scaleY(0)}}
.f{animation:in .6s ease-out both}@keyframes in{from{opacity:0;transform:translateX(8px)}}
@media (prefers-reduced-motion:reduce){.b,.f{animation:none}}
</style>
<rect x=".5" y=".5" width="${CW - 1}" height="${CH - 1}" rx="12" fill="#0d1117" stroke="#30363d"/>
<text x="25" y="38" class="h">Coding rhythm</text>
${bars}
<line x1="${fx - 18}" y1="56" x2="${fx - 18}" y2="172" stroke="#30363d"/>
${fact(72, DAYS[topDay] + "s", "most productive day", 0.5)}
${fact(116, `${monthName(bm)} · ${bmc}`, "busiest month", 0.65)}
${fact(160, `${by} · ${byc}`, "best year so far", 0.8)}
</svg>
`;
}

// ---------- main ----------

const now = process.env.TODAY ? new Date(process.env.TODAY) : new Date();
const data = process.env.DATA ? JSON.parse(readFileSync(process.env.DATA, "utf8")) : await fetchData();
const list = timeline(data, ymd(now));
const st = summary(list);
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(`${OUT_DIR}/galaxy.svg`, galaxy(list, st));
writeFileSync(`${OUT_DIR}/rhythm.svg`, rhythm(list, st));
console.log(`${st.total} contributions over ${list.length} days -> ${OUT_DIR}/galaxy.svg, rhythm.svg`);
