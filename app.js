"use strict";
// Everything about the company arrives encrypted and is opened here, in the browser. The password is sent nowhere and kept nowhere.
const $ = id => document.getElementById(id);
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
  e.append(...kids.flat(9).filter(x => x !== false && x != null && x !== "").map(x => x instanceof Node ? x : String(x)));
  return e;
}
const MONTH = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const nice = d => d ? `${+d.slice(8, 10)} ${MONTH[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : "not stated";
const count = (n, one, many) => n === 1 ? "1 " + one : n + " " + many;
const left = d => { if (!d) return null; const [y, m, t] = d.split("-").map(Number), n = new Date(); return Math.round((Date.UTC(y, m - 1, t) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5); };
const PAGES = { find: "Tenders & grants", apps: "Our applications", daily: "Daily summary", install: "Install" };
let D = null, key = null, view = "find", words = "", filter = "best", busy = false;

class Missing extends Error {}
async function part(what) {
  const r = await fetch(what === "data" ? "data.bin" : "app.bin", { cache: "no-store" });
  if (r.status === 404) throw new Missing();
  if (!r.ok) throw new Error("The page could not be loaded. Try again in a minute.");
  return new Uint8Array(await r.arrayBuffer());
}
async function derive(pw, salt) {
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: +document.body.dataset.rounds }, raw, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}
const unseal = (k, b, what) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(16, 28), additionalData: new TextEncoder().encode(what) }, k, b.slice(28));

$("gate").addEventListener("submit", async e => {
  e.preventDefault();
  if (busy) return;
  const button = $("open"); busy = button.disabled = true; $("msg").textContent = "Opening…";
  try {
    const b = await part("data");
    let plain;
    try { key = await derive($("pw").value, b.slice(0, 16)); plain = await unseal(key, b, "data"); } catch { key = null; throw new Error("That password does not open this page."); }
    D = JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
    $("pw").value = ""; $("msg").textContent = "";
    draw(); rest();
  } catch (x) { $("msg").textContent = x instanceof Missing ? "Nothing has been published here yet. It starts when the password is set on the main laptop: Set up, then Websites." : x.message; $("pw").select(); }
  busy = button.disabled = false;
});
$("lock").addEventListener("click", () => location.reload());
let idle; function rest() { clearTimeout(idle); if (D) idle = setTimeout(() => location.reload(), 30 * 60e3); }          // locks itself when nobody is there
for (const n of ["pointerdown", "keydown", "scroll"]) addEventListener(n, rest, { passive: true });

const go = v => { view = v; draw(); scrollTo(0, 0); };
const open = o => { const n = left(o.deadline); return ["new", "interested"].includes(o.status) && (n === null || n >= 0); };
const FILTER = { best: ["Best match first", open, (a, b) => b.score - a.score], soon: ["Closing first", o => open(o) && o.deadline, (a, b) => a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : b.score - a.score],
  mine: ["Shortlisted", o => o.status === "interested"], funds: ["Grants and schemes", o => open(o) && o.kind !== "tender"], applied: ["Applied", o => o.status === "applied"] };
const VERDICT = { "GO": "Go", "NO-GO": "No-go", "CHECK FIRST": "Check first" };
const url = u => /^https?:\/\//.test(u || "") ? u : "";

function row(o) {
  const n = left(o.deadline);
  return h("li", {}, h("details", {}, h("summary", {}, h("span", { class: "days" + (n !== null && n <= 3 ? " hot" : "") }, n === null ? h("span", {}, "open") : n < 0 ? h("span", {}, "closed") : n === 0 ? h("span", {}, "closes today") : [h("b", {}, n), h("span", {}, n === 1 ? "day left" : "days left")]),
    h("span", {}, h("span", { class: "t" }, o.title), h("span", { class: "meta" }, h("span", {}, o.score + "% match"), h("span", {}, o.source), o.status === "interested" && h("b", {}, "Shortlisted"), o.status === "applied" && h("b", {}, "Applied"),
      o.verdict && h("b", { class: "chip " + o.verdict.split(" ")[0] }, VERDICT[o.verdict] || o.verdict)))),
    h("div", { class: "more" }, h("dl", {}, [["Closes", nice(o.deadline)], ["Buyer", o.org || "not stated"], ["Value", o.value || "not stated"], ["Number", o.id], ...o.facts.map(f => [f[0], f[1]])].map(([a, b]) => h("div", {}, h("dt", {}, a), h("dd", {}, b)))),
      o.verdict && o.reason && h("p", {}, h("b", {}, (VERDICT[o.verdict] || o.verdict) + ": "), o.reason), o.why && h("p", {}, h("b", {}, "Why it fits: "), o.why), o.product && h("p", {}, h("b", {}, "Product: "), o.product), o.check && h("p", {}, h("b", {}, "Check: "), o.check),
      o.warnings.length > 0 && h("ul", { class: "care" }, o.warnings.map(w => h("li", {}, w))), url(o.url) && h("a", { class: "btn slim", href: url(o.url), target: "_blank", rel: "noopener noreferrer" }, "Open the official page"))));
}
function list() {
  const [, keep, order] = FILTER[filter], q = words.trim().toLowerCase();
  const l = D.opps.filter(o => keep(o) && (!q || `${o.title} ${o.org} ${o.product}`.toLowerCase().includes(q))); if (order) l.sort(order);
  return l.length ? h("ul", { class: "list", id: "list" }, l.map(row)) : h("p", { class: "card", id: "list" }, q ? "Nothing matches that word." : "Nothing here at the moment.");
}
function find() {
  const s = h("select", { "aria-label": "Show", onchange: e => { filter = e.target.value; $("list").replaceWith(list()); } }, Object.entries(FILTER).map(([k, f]) => h("option", { value: k, selected: k === filter }, `${f[0]} (${D.opps.filter(f[1]).length})`)));
  const q = h("input", { type: "search", placeholder: "Search by product or buyer", "aria-label": "Search by product or buyer", oninput: e => { words = e.target.value; $("list").replaceWith(list()); } }); q.value = words;
  return [h("div", { class: "tools" }, s, q), list()];
}
const apps = () => D.apps.length ? h("ul", { class: "list" }, D.apps.map(a => { const n = left(a.deadline), over = /^(submitted|filed|won|lost|dropped)/i.test(a.status); return h("li", { class: "app" }, h("h2", {}, a.name), h("p", {}, a.status + (a.blanks ? `, ${count(a.blanks, "blank", "blanks")} to fill` : "")),
  h("p", { class: "mute" }, (a.deadline ? `${over ? "Closed" : "Closes"} ${nice(a.deadline)}${!over && n >= 0 ? `, ${count(n, "day", "days")} left` : ""}. ` : "") + (a.next ? "Next: " + a.next : ""))); })) : h("p", { class: "card" }, "No applications on record.");
const daily = () => D.days.length ? h("ul", { class: "list" }, D.days.map(d => h("li", { class: "app" }, h("h2", {}, nice(d.day)), d.text.split(/\n+/).map(p => h("p", {}, p.replace(/\*\*/g, "")))))) : h("p", { class: "card" }, "No report yet.");
async function download(e) {
  const b = e.target, say = t => { $("dl").textContent = t; }; b.disabled = true; say("Preparing the file…");
  try {
    const zip = await unseal(key, await part("app"), "app"), a = h("a", { href: URL.createObjectURL(new Blob([zip], { type: "application/zip" })), download: `${D.short.replace(/\s+/g, "-")}-Agents-${D.version}.zip` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); say("Saved in your Downloads folder. Please do not pass it on.");
  } catch (x) { say(x instanceof Missing || x.name === "OperationError" ? "The page was renewed in the meantime. Lock it, open it again, and retry." : "The download did not work. Try again in a minute."); }
  b.disabled = false;
}
const install = () => h("div", { class: "card steps" }, h("h2", {}, "Use the agents on your own computer"), h("p", {}, `The website only shows results. To give the agents work, such as checking a bid or writing a draft, install the program. ${D.short} and its products are already filled in, and it needs no subscription.`),
  h("p", {}, h("b", {}, "You need: "), "Windows 10 or 11, 16 GB of memory, 10 GB of free space."),
  h("ol", {}, h("li", {}, h("button", { class: "btn go", type: "button", onclick: download }, "Download the program"), h("p", { id: "dl", role: "status", class: "mute" })), h("li", {}, "Right-click the zip file in Downloads and choose ", h("b", {}, "Extract All"), "."),
    h("li", {}, "Open the new folder and double-click ", h("b", {}, "Install.cmd"), ". If Windows shows a blue warning, choose ", h("b", {}, "More info"), ", then ", h("b", {}, "Run anyway"), ". Answer the questions with y."), h("li", {}, "Open ", h("b", {}, `${D.short} Agents`), " on the Desktop and add your documents under ", h("b", {}, "Set up"), ".")),
  h("p", { class: "mute" }, "Each computer works on its own: what you mark or write there does not appear here."),
  h("h2", {}, "On the main laptop"), h("p", {}, "The full version is already installed there. This link works on that laptop only, while the agents are running: ", h("a", { href: "http://127.0.0.1:8791/", target: "_blank", rel: "noopener noreferrer" }, "open Company Agents"), "."));

function draw() {
  const o = D.opps.filter(open), soon = o.filter(x => { const n = left(x.deadline); return n !== null && n <= 7; }).length;
  $("nav").hidden = $("lock").hidden = false;
  $("nav").replaceChildren(...Object.entries(PAGES).map(([k, t]) => h("button", { type: "button", "aria-current": k === view ? "page" : null, onclick: () => go(k) }, t)));
  $("head").textContent = { find: `${count(o.length, "match is", "matches are")} open, ${soon} closing within a week`, apps: "Where our applications stand", daily: "The last days in short", install: "Install the agents" }[view];
  $("sub").textContent = `As of ${nice(D.made)}, ${D.made.slice(11, 16)}. Renewed after each search and each evening. Read only.`;
  $("main").replaceChildren(...[{ find, apps, daily, install }[view]()].flat());
}
if (top !== self) document.documentElement.hidden = true;          // never inside another site
