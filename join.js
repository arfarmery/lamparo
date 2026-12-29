// The invite page. The plan's code sits after the # so it never reaches the web host.
// Everything shown comes from people, so it is only ever added as text, never as HTML.
"use strict";
const SERVER = "https://drrfxlhjoqzkmgxiodcj.supabase.co";
const KEY = "sb_publishable_LciTiKt9vSnlXyZReshxRw_CInApquI"; // public by design
const box = document.getElementById("plan");
const note = document.getElementById("note");
const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
let code = "", secret = null, shown = "", turn = 0, busy = false;

const store = {
  get: (c) => { try { return localStorage.getItem("scout-plan-" + c); } catch { return null; } },
  set: (c, v) => { try { v ? localStorage.setItem("scout-plan-" + c, v) : localStorage.removeItem("scout-plan-" + c); } catch {} },
};

const WORDS = {
  not_found: "This plan has ended, or the link is wrong.",
  bad_name: "Use a name of 1 to 24 letters.",
  full: "This plan is full.",
  locked: "The place has just been decided.",
  not_in_plan: "You are not in this plan any more.",
};

async function ask(name, args) {
  let answer;
  try {
    answer = await fetch(`${SERVER}/rest/v1/rpc/${name}`, {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(args),
    });
  } catch { throw new Error("offline"); }
  const text = await answer.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!answer.ok) throw new Error(data?.message ?? "offline");
  return data;
}

function el(tag, props = {}, ...inside) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...inside.filter((x) => x !== null && x !== undefined && x !== false));
  return node;
}

const say = (error) => { note.textContent = WORDS[error.message] ?? "That did not work. Check your connection and try again."; };

/** Runs one change, then shows the plan as the server now has it. */
async function act(work) {
  if (busy) return;
  busy = true; note.textContent = "";
  for (const b of box.querySelectorAll("button")) b.disabled = true;
  try { await work(); } catch (error) { say(error); }
  busy = false;
  await load(true);
}

async function load(force = false) {
  const mine = ++turn;
  let plan;
  try { plan = await ask("guest_plan", { p_code: code, p_key: secret }); } catch (error) {
    if (mine !== turn) return;
    if (!shown) box.replaceChildren(el("p", {}, "The plan could not be loaded."), el("button", { onclick: () => load(true) }, "Try again"));
    else if (force) { for (const b of box.querySelectorAll("button")) b.disabled = false; say(error); }
    return;
  }
  if (mine !== turn || (busy && !force)) return;
  if (!plan) { store.set(code, null); secret = null; shown = ""; return enterCode(WORDS.not_found); }
  if (!plan.me && secret) { store.set(code, null); secret = null; }
  const now = JSON.stringify(plan);
  // Nothing new: leave the page alone, so nobody loses what they are typing.
  if (now === shown && !force) return;
  const typing = document.getElementById("name");
  const kept = typing && { value: typing.value, focused: document.activeElement === typing };
  shown = now;
  draw(plan);
  const again = document.getElementById("name");
  if (kept && again) { again.value = kept.value; if (kept.focused) again.focus(); }
}

function draw(plan) {
  const { me } = plan;
  const when = new Date(plan.starts_at).toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  document.title = `${plan.title} · Scout AI`;
  const parts = [
    el("h1", {}, plan.title), el("p", {}, when),
    el("p", { className: "soft" }, `${plan.host} is organising · ${plan.going} going`),
  ];
  const winner = plan.venue_id && plan.options.find((o) => o.id === plan.venue_id);
  if (plan.venue_id) parts.push(el("h2", {}, "It's decided"), winner ? decided(winner) : el("p", { className: "card" }, "A place has been chosen."));
  if (!me) parts.push(joinForm(plan)); else parts.push(answer(me, plan.host));
  if (!plan.venue_id) {
    parts.push(el("h2", {}, me ? "Vote for as many as you like" : "The places so far"));
    if (!plan.options.length) parts.push(el("p", { className: "card" }, "No places yet. Check back soon."));
    const order = [...plan.options].sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
    for (const option of order) parts.push(place(option, me));
    if (plan.open_to_venues) parts.push(el("p", { className: "soft" }, "These places can see the group's size and time, never who you are, and may make an offer."));
  }
  if (me) parts.push(el("button", { className: "quiet", onclick: () => {
    if (confirm("Leave this plan? Your name and votes are deleted.")) act(async () => { await ask("guest_leave", { p_key: secret }); store.set(code, null); secret = null; });
  } }, "Leave this plan"));
  box.replaceChildren(...parts);
}

const about = (o) => el("div", {}, el("strong", {}, o.name), el("p", { className: "soft" }, `${o.category} · ${o.district}`),
  o.blurb && el("p", { className: "soft" }, o.blurb), o.bid && el("p", { className: "offer" }, `Offer: ${o.bid}`));

function decided(o) {
  const spot = `${Number(o.latitude)},${Number(o.longitude)}`;
  return el("div", { className: "card" }, about(o),
    el("p", { className: "soft" }, "This does not book a table."),
    el("a", { className: "button", target: "_blank", rel: "noopener noreferrer",
      href: apple ? `https://maps.apple.com/?daddr=${spot}` : `https://www.google.com/maps/dir/?api=1&destination=${spot}` }, "Directions"));
}

function place(o, me) {
  const count = `${o.votes} ${o.votes === 1 ? "vote" : "votes"}`;
  return el("div", { className: "card place" }, about(o), me
    ? el("button", { className: "vote", "aria-pressed": String(o.mine), "aria-label": `${o.mine ? "Take back your vote for" : "Vote for"} ${o.name}, ${count}`,
        onclick: () => act(() => ask("guest_vote", { p_key: secret, p_venue: o.id, p_on: !o.mine })) }, `${o.mine ? "✓ Voted" : "Vote"} · ${o.votes}`)
    : el("span", { className: "soft" }, count));
}

function answer(me, host) {
  const choose = (going, words) => el("button", { "aria-pressed": String(me.going === going),
    onclick: () => me.going !== going && act(() => ask("guest_answer", { p_key: secret, p_going: going })) }, words);
  return el("div", { className: "card" }, el("p", {}, `Hi ${me.name}, are you in?`),
    me.going && el("p", { className: "soft" }, me.confirmed ? "You're confirmed. See you there." : `Waiting for ${host} to confirm you.`), el("div", { className: "row" }, choose(true, "I'm in"), choose(false, "Can't make it")));
}

function joinForm(plan) {
  const name = el("input", { id: "name", maxLength: 24, autocomplete: "given-name", required: true });
  return el("form", { className: "card", onsubmit: (event) => {
    event.preventDefault();
    act(async () => { secret = await ask("guest_join", { p_code: code, p_name: name.value }); store.set(code, secret); });
  } },
    el("label", { htmlFor: "name" }, "What's your name?"), name,
    el("div", { className: "row" }, el("button", { className: "main", type: "submit" }, plan.venue_id ? "I'm in" : "Join and vote"),
      apple && el("a", { className: "button", href: `lamparo://plan/${code}` }, "I have the app")),
    el("p", { className: "soft" }, "No account needed. Everyone in the plan sees your name. It is deleted within about 30 days of the night."));
}

function enterCode(message) {
  const field = el("input", { id: "code", maxLength: 8, autocapitalize: "characters", autocomplete: "off", spellcheck: false });
  box.replaceChildren(el("h1", {}, "Join a plan"), message ? el("p", {}, message) : null ?? "", el("form", { className: "card", onsubmit: (event) => {
    event.preventDefault(); location.hash = field.value.trim();
  } }, el("label", { htmlFor: "code" }, "Plan code"), field, el("button", { className: "main", type: "submit" }, "Open")));
}

function start() {
  turn++; shown = ""; note.textContent = "";
  code = location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 8) return enterCode(code ? "A plan code has 8 letters and numbers." : "");
  secret = store.get(code);
  load(true);
}
addEventListener("hashchange", start);
document.addEventListener("visibilitychange", () => { if (!document.hidden && shown && !busy) load(); });
setInterval(() => { if (!document.hidden && shown && !busy) load(); }, 10000);
start();
