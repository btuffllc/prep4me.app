// Prep4Me web prototype. All rules come from logic.js (a port of the iOS app's Swift rules).
// State lives in localStorage on this device. Sample data only. No network calls.
(function () {
  "use strict";
  var L = window.P4M_LOGIC, C = window.P4M_CATALOG, SAMPLE = window.P4M_SAMPLE;
  var KEY = "p4m-web-proto-v2";
  var DAY = 86400000;

  /* ---------- state ---------- */
  function fresh() {
    return { v: 2, setupDone: false, draft: SAMPLE().draft, items: [], meds: [], contacts: [], points: [],
      recipes: [], tasks: [], schedules: [], timer: null, logs: [], requests: [], marks: [], outage: { isStorm: false, powerOutAt: null },
      budgetCents: null, finishHidden: false, walletCardShared: false, backupOn: false, notif: "none", installDismissed: false, sampled: false };
  }
  function load() { try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 2) return s; } catch (e) {} return fresh(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("This browser would not save. Private mode can block storage."); } }
  var S = load();
  var setupStep = 0, askPower = false, undoState = null, stormSheet = null, formErr = {};

  function commitSetup() {
    var profile = L.profileOf(S.draft);
    S.items = L.regenerate(S.items, C, profile, new Date());
    var b = L.parseBudget(S.draft.budgetText);
    S.budgetCents = b.kind === "amount" ? b.cents : null;
    if (!S.sampled) {
      var smp = SAMPLE(new Date()), now = Date.now();
      Object.keys(smp.stock).forEach(function (cid) {
        var it = S.items.filter(function (i) { return i.catalogID === cid; })[0];
        if (!it) return;
        smp.stock[cid].forEach(function (p) { var exp = p[1] == null ? null : new Date(now + p[1] * DAY); if (exp) exp.setHours(12, 0, 0, 0); L.addLot(it, p[0], exp, new Date(now - 30 * DAY)); });
      });
      S.meds = smp.meds; S.contacts = smp.contacts; S.points = smp.points; S.logs = smp.logs;
      S.recipes = L.sampleRecipes();
      S.tasks = L.maintenanceSeeds().map(function (t) { var d = smp.tasksDoneDaysAgo[t.id]; if (d != null) t.lastDone = now - d * DAY; return t; });
      S.schedules = L.STARTER_CHECKIN_HOURS.map(function (h) { return { hour: h, minute: 0, enabled: true }; });
      S.marks = smp.markWeeksAgo.map(function (w) { return +L.startOfDay(new Date(now - w * 7 * DAY)); });
      S.sampled = true;
    }
    S.setupDone = true;
  }

  /* ---------- helpers ---------- */
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(c) { return c == null ? "No price" : L.money(c); }
  function dayText(n) { n = Math.max(0, Math.floor(n)); return n + (n === 1 ? " day" : " days"); }
  function md(ts) { var d = new Date(ts); return { m: d.toLocaleDateString("en-US", { month: "short" }), d: d.getDate() }; }
  function relDays(ts) {
    var days = Math.round((+L.startOfDay(new Date(ts)) - +L.startOfDay(new Date())) / DAY);
    if (days < -1) return (-days) + " days ago"; if (days === -1) return "yesterday";
    if (days === 0) return "today"; if (days === 1) return "tomorrow"; return "in " + days + " days";
  }
  function timeOf(h, m) { var d = new Date(); d.setHours(h, m, 0, 0); return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }
  function dur(ms) { var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h + "h " + (m < 10 ? "0" : "") + m + "m"; }
  function itemById(id) { return S.items.filter(function (i) { return i.id === id; })[0]; }
  function catLabel(id) { var c = L.CATEGORIES.filter(function (x) { return x.id === id; })[0]; return c ? c.label : id; }
  function ringLabel(id) { return L.RINGS.filter(function (r) { return r.id === id; })[0].label; }
  function profile() { return L.profileOf(S.draft); }
  function goal() { return profile().durationDays; }
  function derive() {
    var now = new Date(), p = profile();
    var lines = L.supplyLines(S.items, S.meds, C, p, now);
    return { now: now, profile: p, lines: lines, pic: L.picture(lines, p.durationDays), step: L.nextStep(lines, p.durationDays),
      shortest: L.shortestRing(lines, p.durationDays), ready: L.readinessCount(S.items) };
  }
  var IC = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
    plan: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.4-3.4 2.8-5.5 6-5.5s5.6 2.1 6 5.5"/><circle cx="17.5" cy="9" r="2.4"/><path d="M17 14.5c2.3.2 3.7 1.7 4 4"/>',
    pantry: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    chev: '<path d="m9 6 6 6-6 6"/>', back: '<path d="m15 6-6 6 6 6"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    power: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    heat: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-3.8 2.5-5 .3 1.7 1.2 2.6 2.2 3 0-3 .3-5.4.3-8z"/>',
    water: '<path d="M12 3.5c3 4 6 7.4 6 10.5a6 6 0 0 1-12 0c0-3.1 3-6.5 6-10.5z"/>',
    food: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-1.7 1-3 3.3-3 6v3h3v9"/>',
    medical: '<rect x="3.5" y="7" width="17" height="12" rx="2"/><path d="M9 7V5h6v2M12 10v6M9 13h6"/>',
    comms: '<path d="M12 13v8M8.5 9.5a5 5 0 0 1 7 0M6 7a8.5 8.5 0 0 1 12 0"/><circle cx="12" cy="12" r="1.2"/>',
    morale: '<rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 11v4M6 13h4M15.5 12.5h.01M17.5 14.5h.01"/>',
    pets: '<circle cx="7" cy="10" r="1.6"/><circle cx="11" cy="6.5" r="1.6"/><circle cx="15.5" cy="7" r="1.6"/><circle cx="18" cy="11" r="1.6"/><path d="M8.5 18c0-2.5 1.6-5 4-5s4 2.5 4 5c0 1.4-1.3 2-2.5 1.6-1-.3-2-.3-3 0C9.8 20 8.5 19.4 8.5 18z"/>',
    share: '<path d="M12 15V3"/><path d="m8 7 4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>'
  };
  function icon(n, cls) { return '<svg' + (cls ? ' class="' + cls + '"' : "") + ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + "</svg>"; }

  /* ---------- install helper ---------- */
  var deferredPrompt = null;
  function isStandalone() { return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; }
  function isIOS() { var ua = navigator.userAgent || ""; return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferredPrompt = e; render(false); });
  window.addEventListener("appinstalled", function () { deferredPrompt = null; render(false); toast("Installed. Open Prep4Me from your home screen."); });
  function installCard(opts) {
    opts = opts || {};
    if (isStandalone()) return "";
    if (deferredPrompt) {
      return '<section class="install" id="install-android" aria-labelledby="inst-h"><h2 id="inst-h">Add Prep4Me to this phone</h2>' +
        "<p>It opens full screen from your home screen and keeps working with no signal.</p>" +
        '<div class="btn-row"><button class="btn primary" data-act="install">Install app</button>' +
        (opts.dismissible ? '<button class="btn quiet" data-act="dismiss-install">Not now</button>' : "") + "</div></section>";
    }
    if (isIOS()) {
      return '<section class="install" id="install-ios" aria-labelledby="inst-h"><h2 id="inst-h">Add Prep4Me to your Home Screen</h2>' +
        "<p>Safari does not show an install button. Do this once:</p>" +
        "<ol><li>Tap the Share button " + icon("share", "share-icon") + " at the bottom of Safari.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Open Prep4Me from the new icon.</li></ol>" +
        "<p>Reminders only work after this step, on iOS 16.4 or newer.</p>" +
        (opts.dismissible ? '<div class="btn-row"><button class="btn" data-act="dismiss-install">Got it</button></div>' : "") + "</section>";
    }
    return "";
  }
  function installStatusLine() {
    if (isStandalone()) return "Installed. You are using the home screen version.";
    if (deferredPrompt || isIOS()) return "";
    return "Your browser has not offered an install button. On a computer, look for an install icon in the address bar. On Android, open the browser menu.";
  }

  /* ---------- shell ---------- */
  var NAV = [["home", "#/home", "Home"], ["plan", "#/plan", "Plan"], ["people", "#/people", "People"], ["pantry", "#/pantry", "Pantry"], ["more", "#/more", "More"]];
  function tabOf(route) {
    if (/^\/(plan|item|tobuy)/.test(route)) return "plan";
    if (/^\/(more|meds|checkup|reminders|about)/.test(route)) return "more";
    var m = route.match(/^\/(\w+)/); return m ? m[1] : "home";
  }
  function shell(route, inner) {
    var tab = tabOf(route);
    var cur = function (id) { return tab === id ? ' aria-current="page"' : ""; };
    var brand = '<a class="brand" href="#/home"><img src="icons/icon-192.png" alt="" width="30" height="30">Prep4Me</a>';
    return '<div class="app">' +
      '<nav class="sidenav" aria-label="Main">' + brand + NAV.map(function (n) { return '<a class="nav" href="' + n[1] + '"' + cur(n[0]) + ">" + icon(n[0]) + n[2] + "</a>"; }).join("") +
      '<p class="foot">Private test build. Sample data, stored only in this browser.</p></nav>' +
      '<header class="topbar">' + brand + '<span class="test-tag">Test</span><span class="spacer"></span>' +
      '<a class="storm-btn" href="#/storm" data-act="enter-storm">' + icon("bolt") + "Storm mode</a></header>" +
      '<main id="main" tabindex="-1">' + inner + "</main>" +
      '<nav class="tabs" aria-label="Tabs">' + NAV.map(function (n) { return '<a href="' + n[1] + '"' + cur(n[0]) + ">" + icon(n[0]) + n[2] + "</a>"; }).join("") + "</nav></div>";
  }
  function head(title, sub, backHref, backLabel) {
    return (backHref ? '<a class="back" href="' + backHref + '">' + icon("back", "chev") + esc(backLabel) + "</a>" : "") +
      '<div class="page-head"><h1>' + esc(title) + "</h1>" + (sub ? "<p>" + sub + "</p>" : "") + "</div>";
  }

  /* ---------- Home ---------- */
  function ringSVG(frac, value) {
    var r = 30, c = 2 * Math.PI * r, off = c * (1 - frac);
    return '<svg viewBox="0 0 76 76" aria-hidden="true"><circle class="track" cx="38" cy="38" r="' + r + '" fill="none" stroke-width="7"/>' +
      '<circle class="fill" cx="38" cy="38" r="' + r + '" fill="none" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '" transform="rotate(-90 38 38)"/>' +
      '<text class="rv" x="38" y="43" text-anchor="middle">' + esc(value) + "</text></svg>";
  }
  var RING_LINK = { water: "#/plan/water", food: "#/plan/food", power: "#/plan/power", meds: "#/meds" };
  function vHome() {
    var d = derive(), g = goal(), pic = d.pic, covered = pic.coveredWholeDays;
    var rings = L.RINGS.map(function (r) {
      var days = pic.ringDays[r.id], has = days != null, whole = has ? L.wholeDays(days) : null;
      var sub = !has ? "Not tracked" : whole >= g ? "Goal met" : (g - whole) + " to go";
      return '<a class="ring' + (r.id === d.shortest && has && whole < g ? " short" : "") + '" href="' + RING_LINK[r.id] + '" aria-label="' + r.label + ": " + (has ? dayText(days) : "not tracked") + '">' +
        ringSVG(L.ringFraction(days, g), has ? String(whole) : "-") + '<span class="rl">' + r.label + '</span><span class="rs">' + sub + "</span></a>";
    }).join("");
    var heroText = pic.limitingDays == null ? "Add stock in Plan to start counting days." :
      covered >= g ? "Your supplies cover the whole plan." : ringLabel(d.shortest) + " is your shortest supply. It sets this number.";
    var hero = '<section class="hero" aria-labelledby="days-h"><h2 id="days-h" class="label">Days covered</h2>' +
      '<div class="hero-figure"><span class="big num" data-testid="covered">' + covered + '</span><span class="of">of ' + g + " days</span></div>" +
      '<div class="goal-bar" aria-hidden="true"><i style="width:' + Math.round(100 * Math.min(1, covered / g)) + '%"></i></div>' +
      "<p>" + esc(heroText) + "</p>" + '<div class="rings">' + rings + "</div></section>";
    var next;
    if (d.step) {
      var s = d.step, it = itemById(s.lineID);
      next = '<section class="panel next" aria-labelledby="next-h"><h2 id="next-h" class="label">Your next step</h2>' +
        '<p class="what">' + esc(s.title) + "</p>" +
        '<div class="facts">' + (s.daysGain > 0 ? '<span class="chip ok">+' + dayText(s.daysGain) + "</span>" : '<span class="chip">Fills a gap in ' + esc(ringLabel(s.ring)) + "</span>") +
        (s.costCents != null ? '<span class="chip gold">About ' + money(s.costCents) + "</span>" : "") +
        '<span class="chip">Ready ' + Math.round(s.readinessBefore * 100) + "% to " + Math.round(s.readinessAfter * 100) + "%</span></div>" +
        '<div class="btn-row">' + (it ? '<button class="btn primary" data-act="have" data-id="' + esc(it.id) + '">I got it</button><a class="btn" href="#/item/' + encodeURIComponent(it.id) + '">Details</a>' : "") + "</div></section>";
    } else {
      next = '<section class="panel next" aria-labelledby="next-h"><h2 id="next-h" class="label">Your next step</h2><p class="what">Nothing left to buy.</p><p class="muted">Keep dates fresh. Pantry shows what to use first.</p></section>';
    }
    var r = d.ready;
    var ready = '<section class="panel" aria-labelledby="rd-h"><div class="panel-head"><h2 id="rd-h">Plan readiness</h2><a href="#/tobuy">To buy</a></div>' +
      '<div class="meter"><div class="panel-head"><span><b class="num" data-testid="ready-have">' + r.have + "</b> of " + r.applicable + ' items fully stocked</span><span class="muted num">' + Math.round(r.fraction * 100) + "%</span></div>" +
      '<div class="bar' + (r.fraction >= 1 ? " ok" : "") + '"><i style="width:' + Math.round(r.fraction * 100) + '%"></i></div></div>' +
      '<p class="muted small">Days count partial stock. Readiness waits until an item is full.</p></section>';
    var facts = L.finishFacts(S.contacts, S.points, S.meds.length, S.walletCardShared, S.backupOn), finish = "";
    if (L.finishShowsOnHome(facts, S.finishHidden)) {
      var fl = L.finishLines(facts);
      var href = { people: "#/people", meetingPoints: "#/people", walletCard: "#/more", medications: "#/meds", backup: "#/more" };
      finish = '<section class="panel" aria-labelledby="fin-h"><div class="panel-head"><h2 id="fin-h">Finish your plan</h2><span class="muted small">' + L.finishProgress(fl) + "</span></div>" +
        '<ul class="rows">' + fl.map(function (l) {
          return '<li><span class="check' + (l.isDone ? " done" : "") + '">' + (l.isDone ? icon("check") : "") + '</span><a class="row-link" href="' + href[l.step] + '"><span class="grow"><span class="title">' + esc(l.title) + "</span>" +
            '<span class="meta">' + (l.isDone ? "Done" : "Not done") + (l.detail ? " · " + esc(l.detail) : "") + "</span></span>" + icon("chev", "chev") + "</a></li>";
        }).join("") + '</ul><div><button class="btn quiet sm" data-act="finish-hide">Hide this list</button></div></section>';
    }
    var soon = L.expiring(S.items, 60, d.now).slice(0, 3);
    var useFirst = '<section class="panel" aria-labelledby="uf-h"><div class="panel-head"><h2 id="uf-h">Use these first</h2><a href="#/pantry">Pantry</a></div>' +
      (soon.length ? '<ul class="rows">' + soon.map(lotRow).join("") + "</ul>" : '<p class="empty">Nothing expires in the next 60 days.</p>') + "</section>";
    var due = L.medsDueSoon(S.meds, 14, d.now);
    var meds = '<section class="panel" aria-labelledby="md-h"><div class="panel-head"><h2 id="md-h">Medications</h2><a href="#/meds">All</a></div>' +
      (due.length ? '<ul class="rows">' + due.map(function (m) {
        var days = L.medicationDays(m.refillDate, d.now);
        return '<li><span class="grow"><span class="title">' + esc(m.name) + '</span><span class="meta">' + (m.forWhom ? esc(m.forWhom) + " · " : "") + "Refill " + relDays(m.refillDate) + '</span></span><span class="chip ' + (days < 7 ? "orange" : "") + ' num">' + dayText(days) + "</span></li>";
      }).join("") + "</ul>" : '<p class="empty">No refills due in the next 14 days.</p>') + "</section>";
    var prog = L.maintenanceProgress(S.tasks, d.now), streak = L.weekStreak(S.marks, d.now);
    var check = '<section class="panel" aria-labelledby="cu-h"><div class="panel-head"><h2 id="cu-h">Monthly check-up</h2><a href="#/checkup">Open</a></div>' +
      '<div class="stat-grid"><div class="stat"><b class="num">' + prog.done + "/" + prog.total + '</b><span>Done this month</span></div><div class="stat"><b class="num">' + streak + '</b><span>Week streak</span></div><div class="stat"><b class="num">' + S.meds.length + "</b><span>Medications</span></div></div></section>";
    var install = S.installDismissed ? "" : installCard({ dismissible: true });
    var pets = L.petsSummary(S.draft.petCounts);
    return '<div class="view">' + head("Your plan", esc(L.peopleSummary(S.draft.memberCounts)) + (pets ? ", " + esc(pets) : "") + " · " + esc(L.durationLabel(g)) + " goal") +
      install + '<div class="home-grid"><div class="col">' + hero + next + ready + useFirst + '</div><div class="col">' + finish + meds + check + "</div></div></div>";
  }
  function lotRow(e) {
    var late = e.expiry < Date.now(), dd = md(e.expiry);
    return '<li><span class="date-badge' + (late ? " late" : "") + '"><span>' + dd.m + "</span><b>" + dd.d + '</b></span><a class="row-link" href="#/item/' + encodeURIComponent(e.item.id) + '"><span class="grow"><span class="title">' + esc(e.item.name) + "</span>" +
      '<span class="meta">' + esc(L.quantityText(e.lot.quantity, e.item.unit)) + " · " + (late ? "Expired " : "Expires ") + relDays(e.expiry) + "</span></span>" + icon("chev", "chev") + "</a></li>";
  }

  /* ---------- Plan ---------- */
  function vPlan() {
    var r = L.readinessCount(S.items), sum = L.budgetSummary(S.items, S.budgetCents);
    var cats = L.CATEGORIES.filter(function (c) { return S.items.some(function (i) { return i.category === c.id; }); }).map(function (c) {
      var its = S.items.filter(function (i) { return i.category === c.id; }), rc = L.readinessCount(its);
      var pct = rc.applicable ? Math.round(100 * rc.fraction) : 0;
      return '<li><a class="cat-card" href="#/plan/' + c.id + '"><span class="glyph">' + icon(c.id) + '</span><span><b class="title">' + esc(c.label) + "</b>" +
        '<span class="bar' + (pct === 100 ? " full" : "") + '" aria-hidden="true" style="display:block"><i style="width:' + pct + '%"></i></span></span><span class="count num">' + rc.have + " of " + rc.applicable + "</span></a></li>";
    }).join("");
    return '<div class="view">' + head("Plan", "Quantities follow your household and a " + esc(L.durationLabel(goal())) + " goal.") +
      '<div class="split"><div class="col"><section class="panel" aria-labelledby="pr-h"><h2 id="pr-h">Summary</h2><div class="stat-grid">' +
      '<div class="stat"><b class="num">' + r.have + '</b><span>Fully stocked</span></div><div class="stat"><b class="num">' + (r.applicable - r.have) + '</b><span>To buy</span></div><div class="stat"><b class="num">' + money(sum.totalCents).replace(".00", "") + "</b><span>Est. to finish</span></div></div>" +
      '<div class="btn-row"><a class="btn primary" href="#/tobuy">Open To Buy</a><a class="btn" href="#/setup">Change household</a></div></section></div>' +
      '<div class="col"><ul class="cat-list" aria-label="Categories">' + cats + "</ul></div></div></div>";
  }
  function statusSeg(it) {
    var st = L.itemStatus(it), id = esc(it.id);
    return '<div class="seg" role="group" aria-label="Status for ' + esc(it.name) + '">' +
      '<button class="s-have" data-act="have" data-id="' + id + '" aria-pressed="' + (st === "have") + '">Have it</button>' +
      '<button data-act="tobuy" data-id="' + id + '" aria-pressed="' + (st === "toBuy") + '">To buy</button>' +
      '<button data-act="na" data-id="' + id + '" aria-pressed="' + (st === "notApplicable") + '">N/A</button></div>';
  }
  function askRemove(it) {
    if (!(undoState && undoState.ask === it.id)) return "";
    return '<div class="ask" role="group" aria-label="Stock for ' + esc(it.name) + '"><p class="small">You have ' + esc(L.quantityText(L.onHand(it), it.unit)) + " recorded. Keep it, or remove it?</p>" +
      '<div class="btn-row"><button class="btn sm" data-act="tobuy-keep" data-id="' + esc(it.id) + '">Keep stock</button><button class="btn sm danger" data-act="tobuy-remove" data-id="' + esc(it.id) + '">Remove stock</button></div></div>';
  }
  function itemCard(it) {
    var st = L.itemStatus(it), h = L.onHand(it);
    var tag = st === "have" ? '<span class="chip ok">Have it</span>' : st === "notApplicable" ? '<span class="chip">N/A</span>' : h > 0 ? '<span class="chip orange">Partial</span>' : '<span class="chip red">To buy</span>';
    return '<article class="item" id="it-' + esc(it.id) + '"><div class="item-top"><div><a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + "</a>" +
      '<p class="qty num">' + L.formatNumber(h) + " of " + esc(L.quantityText(it.neededQuantity, it.unit)) + (it.isExtrapolated ? " · estimate past 14 days" : "") + "</p></div>" + tag + "</div>" + statusSeg(it) + askRemove(it) + "</article>";
  }
  function vCategory(id) {
    if (!L.CATEGORIES.some(function (c) { return c.id === id; })) return vNotFound();
    var its = S.items.filter(function (i) { return i.category === id; }), rc = L.readinessCount(its);
    return '<div class="view">' + head(catLabel(id), rc.have + " of " + rc.applicable + " fully stocked.", "#/plan", "Plan") +
      (its.length ? '<div class="items-grid">' + its.map(itemCard).join("") + "</div>" : '<p class="empty">Nothing in this category for your household.</p>') + "</div>";
  }
  function vItem(id) {
    var it = itemById(id); if (!it) return vNotFound();
    var lots = (it.lots || []).slice().sort(function (a, b) { return (a.expiry == null ? Infinity : a.expiry) - (b.expiry == null ? Infinity : b.expiry); });
    var cost = L.shortfallCostCents(it), src = L.SOURCE_LABELS[it.source] || "Prep4Me estimate", e = formErr;
    return '<div class="view">' + head(it.name, esc(catLabel(it.category)) + " · " + esc(L.tierLabel(it.priorityTier)), "#/plan/" + it.category, catLabel(it.category)) +
      '<div class="split"><div class="col"><section class="panel" aria-labelledby="st-h"><h2 id="st-h">Status</h2>' +
      '<div class="stat-grid"><div class="stat"><b class="num">' + L.formatNumber(L.onHand(it)) + "</b><span>On hand (" + esc(it.unit) + ')</span></div><div class="stat"><b class="num">' + L.formatNumber(it.neededQuantity) + '</b><span>Needed</span></div><div class="stat"><b class="num">' + L.formatNumber(L.itemShortfall(it)) + "</b><span>Short</span></div></div>" +
      statusSeg(it) + askRemove(it) +
      '<p class="muted small">Quantity source: ' + esc(src) + (it.isExtrapolated ? ". Scaled past the 14 days that published guidance covers, so it is an estimate." : ".") + "</p></section>" +
      '<section class="panel" aria-labelledby="pp-h"><h2 id="pp-h">Price</h2><p>' + (it.estimatedUnitPriceCents == null ? "No price set." : money(it.estimatedUnitPriceCents) + " each " + (it.priceSetByUser ? "(your price)" : "(estimate)")) +
      (cost ? ". Closing the gap costs about " + money(cost) + "." : ".") + "</p>" +
      '<form class="inline" data-form="price" data-id="' + esc(it.id) + '" novalidate><div class="field"><label for="price-in">Your price per ' + esc(it.unit) + '</label><input id="price-in" name="price" inputmode="decimal" placeholder="e.g. 12.50" autocomplete="off">' +
      (e.price ? '<span class="err" role="alert">' + esc(e.price) + "</span>" : "") + '</div><div class="btn-row"><button class="btn sm primary" type="submit">Save price</button>' +
      (it.priceSetByUser ? '<button class="btn sm quiet" type="button" data-act="price-clear" data-id="' + esc(it.id) + '">Use the estimate</button>' : "") + "</div></form></section></div>" +
      '<div class="col"><section class="panel" aria-labelledby="lots-h"><h2 id="lots-h">Batches on the shelf</h2>' +
      (lots.length ? '<ul class="rows">' + lots.map(function (l) {
        return '<li><span class="grow"><span class="title num">' + esc(L.quantityText(l.quantity, it.unit)) + '</span><span class="meta">' + (l.expiry ? "Expires " + L.shortDate(l.expiry) + " (" + relDays(l.expiry) + ")" : "No expiry date") + "</span></span>" +
          '<button class="btn sm quiet danger" data-act="lot-del" data-id="' + esc(it.id) + '" data-lot="' + esc(l.id) + '">Remove</button></li>';
      }).join("") + "</ul>" : '<p class="empty">No stock recorded yet.</p>') +
      '<form class="inline" data-form="lot" data-id="' + esc(it.id) + '" novalidate><h3>Add a batch</h3><div class="two"><div class="field"><label for="lot-q">Quantity (' + esc(it.unit) + ')</label><input id="lot-q" name="q" inputmode="decimal" autocomplete="off"></div>' +
      '<div class="field"><label for="lot-e">Expiry date</label><input id="lot-e" name="e" type="date"><span class="hint">Optional</span></div></div>' +
      (e.lot ? '<span class="err" role="alert">' + esc(e.lot) + "</span>" : "") + '<div><button class="btn primary" type="submit">Add batch</button></div></form></section></div></div></div>';
  }

  /* ---------- To Buy ---------- */
  function vToBuy() {
    var sum = L.budgetSummary(S.items, S.budgetCents);
    var html = '<div class="view">' + head("To buy", "Most important first, then cheapest. Prices are estimates.", "#/plan", "Plan") +
      '<section class="panel" aria-labelledby="bud-h"><h2 id="bud-h">Budget</h2><div class="sum"><div class="stat"><b class="num" data-testid="total">' + money(sum.totalCents) + "</b><span>Estimated total" + (sum.unpricedCount ? ", " + sum.unpricedCount + " without a price" : "") + "</span></div>" +
      '<div class="stat"><b class="num">' + (sum.budgetCents == null ? "None" : money(sum.withinBudgetCents)) + "</b><span>" + (sum.budgetCents == null ? "No budget set" : sum.withinBudgetCount + " items fit " + money(sum.budgetCents)) + "</span></div></div>" +
      '<form class="inline" data-form="budget" novalidate><div class="field"><label for="bud-in">Budget in whole dollars</label><input id="bud-in" name="b" inputmode="numeric" autocomplete="off" value="' + (S.budgetCents == null ? "" : S.budgetCents / 100) + '" placeholder="Leave empty for no budget">' +
      (formErr.budget ? '<span class="err" role="alert">' + esc(formErr.budget) + "</span>" : '<span class="hint">The budget is spent down the list. Anything too dear is skipped, so cheaper items can still fit.</span>') + '</div><div><button class="btn sm primary" type="submit">Save budget</button></div></form></section>';
    if (!sum.lines.length) return html + '<p class="empty">Everything on the plan is stocked.</p></div>';
    [1, 2, 3].forEach(function (t) {
      var g = sum.inTier(t); if (!g.length) return;
      html += '<section class="panel" aria-labelledby="t' + t + '"><div class="panel-head"><h2 id="t' + t + '">' + L.tierLabel(t) + '</h2><span class="muted small">' + g.length + (g.length === 1 ? " item" : " items") + '</span></div><ul class="rows">' + g.map(function (l) {
        var it = l.item, fit = l.withinBudget === true ? '<span class="chip ok">Fits budget</span>' : l.withinBudget === false ? '<span class="chip">Over budget</span>' : "";
        return '<li><span class="grow"><a class="title" href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + '</a><span class="meta num">' + esc(L.quantityText(L.itemShortfall(it), it.unit)) + " · " + money(l.costCents) + "</span>" + (fit ? "<span>" + fit + "</span>" : "") + "</span>" +
          '<button class="btn sm" data-act="have" data-id="' + esc(it.id) + '">Got it</button></li>';
      }).join("") + "</ul></section>";
    });
    return html + "</div>";
  }

  /* ---------- People ---------- */
  function vPeople() {
    var now = new Date(), t = S.timer && S.timer.running ? S.timer : null;
    var timer = '<section class="panel" aria-labelledby="com-h"><div class="panel-head"><h2 id="com-h">Check on me</h2>' + (t ? '<span class="chip gold">Running</span>' : "") + "</div>" +
      (t ? "<p>Ends at <b>" + new Date(t.endsAt).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }) + '</b> · <span class="num" id="com-left">' + dur(t.endsAt - now) + "</span> left.</p>" +
        '<div class="btn-row"><button class="btn primary" data-act="com-ok">I\'m OK, stop</button><button class="btn" data-act="com-extend">Add 30 min</button></div>' :
        '<p class="muted">If you do not tap I\'m OK in time, Prep4Me reminds you to send a message. Pick a length:</p><div class="btn-row">' +
        L.TIMER_PRESETS_MINUTES.map(function (m) { return '<button class="btn sm" data-act="com-start" data-min="' + m + '">' + L.presetLabel(m) + "</button>"; }).join("") + "</div>") +
      '<p class="muted small">' + esc(L.CHECKIN_COPY.nothingSent) + "</p></section>";
    var sched = '<section class="panel" aria-labelledby="ci-h"><h2 id="ci-h">Check-in times</h2><ul class="rows">' + S.schedules.map(function (s, i) {
      return '<li><span class="grow"><span class="title">' + timeOf(s.hour, s.minute) + '</span><span class="meta">Daily reminder' + (s.enabled ? ", next " + L.nextDaily(s.hour, s.minute, now).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }) : ", off") + "</span></span>" +
        '<button class="btn sm" data-act="sched-toggle" data-idx="' + i + '" aria-pressed="' + !!s.enabled + '">' + (s.enabled ? "On" : "Off") + "</button></li>";
    }).join("") + '</ul><div class="btn-row"><button class="btn sm primary" data-act="log-ok">Log household I\'m OK</button></div></section>';
    var contacts = '<section class="panel" aria-labelledby="ct-h"><h2 id="ct-h">Your people</h2>' + (S.contacts.length ? L.CONTACT_TIERS.map(function (tier) {
      var cs = S.contacts.filter(function (c) { return c.tier === tier.id; }); if (!cs.length) return "";
      return '<h3 class="label">' + tier.label + '</h3><ul class="rows">' + cs.map(function (c) {
        var url = (c.phones || []).map(L.dialURL).filter(Boolean)[0], status = L.checkInStatus(c.name, S.logs, now);
        return '<li><span class="grow"><span class="title">' + esc(c.name) + '</span><span class="meta">' + esc((c.phones || [])[0] || "No number") + " · " + esc(status) + "</span></span>" +
          (url ? '<a class="btn sm" href="' + url.replace("tel:", "sms:") + '">Text</a>' : '<span class="muted small">No usable number</span>') +
          '<button class="btn sm quiet" data-act="draft" data-id="' + esc(c.id) + '">Draft</button></li>';
      }).join("") + "</ul>";
    }).join("") : '<p class="empty">No contacts yet.</p>') + '<div id="draft-box" aria-live="polite"></div></section>';
    var pts = L.meetingPoints(S.points);
    var meet = '<section class="panel" aria-labelledby="mp-h"><h2 id="mp-h">Meeting points</h2>' + ["primary", "backup"].map(function (k) {
      var p = pts.filter(function (x) { return x.kind === k; })[0];
      return '<div class="field"><label for="mp-' + k + '">' + (k === "primary" ? "Primary" : "Backup") + '</label><input id="mp-' + k + '" data-point="' + k + '" value="' + esc(p ? p.placeName : "") + '" placeholder="A place everyone knows" maxlength="80"></div>';
    }).join("") + '<p class="muted small">' + esc(pts.length < 2 ? "Set both, so everyone has a second place if the first is blocked." : "Both are set.") + "</p></section>";
    var nums = '<section class="panel" aria-labelledby="num-h"><h2 id="num-h">Important numbers</h2><ul class="rows">' + L.stormNumbers(C.importantNumbers).map(function (n) {
      return '<li><span class="grow"><span class="title">' + esc(n.label) + '</span><span class="meta num">' + esc(n.number) + "</span></span>" + (n.callURL ? '<a class="btn sm" href="' + n.callURL + '">Call</a>' : "") + "</li>";
    }).join("") + "</ul></section>";
    return '<div class="view">' + head("People", "Who you check on, and who checks on you.") + '<div class="split"><div class="col">' + timer + sched + meet + '</div><div class="col">' + contacts + nums + "</div></div></div>";
  }

  /* ---------- Pantry ---------- */
  function vPantry() {
    var keep = ["food", "water", "pets"];
    var soon = L.expiring(S.items, 60, new Date()).filter(function (e) { return keep.indexOf(e.item.category) >= 0; });
    var rec = '<section class="panel" aria-labelledby="rec-h"><h2 id="rec-h">Recipes</h2>' + (S.recipes.length ? '<ul class="rows">' + S.recipes.map(function (r) {
      var cov = L.coverageOf(r, S.items);
      var chip = cov.kind === "ready" ? '<span class="chip ok">' + cov.label + "</span>" : cov.kind === "missing" ? '<span class="chip orange">' + cov.label + "</span>" : '<span class="chip">Not linked to stock</span>';
      return '<li style="align-items:flex-start"><span class="grow"><span class="title">' + esc(r.name) + '</span><span class="meta">Serves ' + r.servings + " · No cooking</span><span>" + chip + "</span>" +
        '<details class="steps-list"><summary>Steps and ingredients</summary><p class="small muted">' + r.ingredients.map(function (g) { return esc(L.formatNumber(g.quantity) + " " + g.unit + " " + g.name); }).join(", ") + "</p><ol>" + r.steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ol></details></span>" +
        '<button class="btn sm" data-act="make" data-id="' + esc(r.id) + '"' + (cov.kind === "missing" ? " disabled" : "") + ">I made this</button></li>";
    }).join("") + "</ul>" : '<p class="empty">No recipes yet.</p>') + '<p class="muted small">I made this takes linked stock off the shelf, oldest dated batch first. Unlinked ingredients are notes only.</p></section>';
    var uf = '<section class="panel" aria-labelledby="uf2-h"><h2 id="uf2-h">Use these first</h2>' + (soon.length ? '<ul class="rows">' + soon.map(lotRow).join("") + "</ul>" : '<p class="empty">No food, water or pet supplies expire in the next 60 days.</p>') + "</section>";
    return '<div class="view">' + head("Pantry", "Eat what expires first, and keep the shelf turning over.") + '<div class="split"><div class="col">' + uf + '</div><div class="col">' + rec + "</div></div></div>";
  }

  /* ---------- Medications, check-up, reminders, more, about ---------- */
  function vMeds() {
    var now = new Date(), list = L.medsOrdered(S.meds);
    return '<div class="view">' + head("Medications", "Refill dates count toward the Meds ring.", "#/more", "More") +
      '<section class="panel" aria-labelledby="ml-h"><h2 id="ml-h">Refills</h2>' + (list.length ? '<ul class="rows">' + list.map(function (m) {
        var days = L.medicationDays(m.refillDate, now);
        return '<li><span class="grow"><span class="title">' + esc(m.name) + '</span><span class="meta">' + (m.forWhom ? esc(m.forWhom) + " · " : "") +
          (m.refillDate ? "Refill " + L.shortDate(m.refillDate) + " · " + dayText(days) + " left" : "No refill date") + " · Repeats: " + L.intervalLabel(L.validInterval(m.refillEveryDays)) + "</span></span>" +
          (m.refillDate ? '<button class="btn sm" data-act="refilled" data-id="' + esc(m.id) + '">Refilled</button>' : "") + "</li>";
      }).join("") + "</ul>" : '<p class="empty">No medications yet.</p>') +
      '<p class="muted small">Refilled moves the date on by the repeat interval, counted from today. With no repeat, the date is cleared.</p></section></div>';
  }
  function vCheckup() {
    var now = new Date(), month = now.getMonth() + 1, prog = L.maintenanceProgress(S.tasks, now);
    var vis = S.tasks.filter(function (t) { return L.inSeason(t.season, month); });
    return '<div class="view">' + head("Monthly check-up", prog.done + " of " + prog.total + " done. Week streak: " + L.weekStreak(S.marks, now) + ".", "#/more", "More") +
      '<section class="panel" aria-labelledby="ck-h"><h2 id="ck-h">This month</h2><ul class="rows">' + vis.map(function (t) {
        var due = L.isDue(t.lastDone, t.intervalDays, t.season, now);
        return '<li><span class="check' + (due ? "" : " done") + '">' + (due ? "" : icon("check")) + '</span><span class="grow"><span class="title">' + esc(t.title) + '</span><span class="meta">Every ' + t.intervalDays + " days" + (t.lastDone ? " · last " + L.shortDate(t.lastDone) : "") + "</span></span>" +
          (due ? '<button class="btn sm" data-act="task-done" data-id="' + esc(t.id) + '">Done</button>' : '<span class="chip ok">Done</span>') + "</li>";
      }).join("") + "</ul></section></div>";
  }
  function vReminders() {
    var supported = "Notification" in window, perm = supported ? Notification.permission : "unsupported", iosNeeds = isIOS() && !isStandalone(), now = new Date(), body;
    if (iosNeeds) body = '<p class="notice" role="note">On iPhone, reminders only work after you add Prep4Me to your Home Screen, on iOS 16.4 or newer. Open More, then follow the Add to Home Screen steps.</p><div><a class="btn primary" href="#/more">Show me how</a></div>';
    else if (S.notif === "allowed") body = '<p class="notice ok" role="status">Reminders are on for this demo. Real reminders would need a push service, which this test does not use.</p><div class="btn-row"><button class="btn primary" data-act="notif-test">Send a test reminder in 5 seconds</button><button class="btn" data-act="notif-off">Turn off</button></div><p id="notif-msg" role="status" aria-live="polite" class="muted"></p>';
    else if (perm === "denied") body = '<p class="notice">Notifications are blocked for this site in your browser settings. Turn them on there to try the demo.</p>';
    else body = '<div class="btn-row"><button class="btn primary" data-act="notif-yes"' + (supported ? "" : " disabled") + '>Turn on reminders</button><button class="btn" data-act="notif-later">Not now</button></div>' + (supported ? "" : '<p class="muted">This browser does not support web notifications.</p>') + '<p id="notif-msg" role="status" aria-live="polite" class="muted"></p>';
    var t = S.timer && S.timer.running ? S.timer.endsAt : null;
    var plan = L.planExpiryReminders(L.reminderEntries(S.items), now).concat(L.planRefillReminders(S.meds, now))
      .concat(L.planCheckIns({ schedules: S.schedules, timerEnd: t, requests: S.requests, task: L.nextDueTask(S.tasks, now) }, now))
      .sort(function (a, b) { return a.fireDate - b.fireDate; });
    var preview = '<section class="panel" aria-labelledby="rp-h"><div class="panel-head"><h2 id="rp-h">What would be scheduled</h2><span class="muted small" data-testid="slots">' + plan.length + " of " + L.NOTIFICATION_BUDGET.iosLimit + " slots</span></div>" +
      '<p class="muted small">The same rules as the iPhone app: 9 am, the lead time before a date. Up to 36 expiry, 14 refill and 10 check-in reminders.</p>' +
      (plan.length ? '<ul class="rows">' + plan.slice(0, 8).map(function (r) {
        return '<li><span class="grow"><span class="title">' + esc(r.title) + '</span><span class="meta">' + esc(r.body) + '</span></span><span class="muted small num" style="white-space:nowrap">' + new Date(r.fireDate).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + "</span></li>";
      }).join("") + "</ul>" : '<p class="empty">Nothing to remind you about yet.</p>') + "</section>";
    return '<div class="view">' + head("Reminders", "Reminders never send a message to anyone.", "#/more", "More") + '<div class="split"><div class="col"><section class="panel" aria-labelledby="rn-h"><h2 id="rn-h">Notifications</h2>' + body + '</section></div><div class="col">' + preview + "</div></div></div>";
  }
  function vMore() {
    var ic = installCard({}), inst = ic || '<section class="panel" aria-labelledby="mi-h"><h2 id="mi-h">Install</h2><p class="muted">' + esc(installStatusLine()) + "</p></section>";
    var notif = { none: "Not set up", allowed: "On (demo)", later: "Not now" }[S.notif];
    var facts = L.finishFacts(S.contacts, S.points, S.meds.length, S.walletCardShared, S.backupOn);
    var link = function (href, title, meta) { return '<li><a class="row-link" href="' + href + '"><span class="grow"><span class="title">' + title + "</span>" + (meta ? '<span class="meta">' + meta + "</span>" : "") + "</span>" + icon("chev", "chev") + "</a></li>"; };
    return '<div class="view">' + head("More") + '<div class="split"><div class="col">' + inst +
      '<section class="panel" aria-labelledby="mm-h"><h2 id="mm-h">Your plan</h2><ul class="rows">' + link("#/meds", "Medications", S.meds.length + " listed") + link("#/checkup", "Monthly check-up", "") + link("#/reminders", "Reminders", notif) + link("#/setup", "Edit household and time frame", L.durationLabel(goal()) + " goal") + "</ul></section></div>" +
      '<div class="col"><section class="panel" aria-labelledby="mf-h"><h2 id="mf-h">Finish your plan</h2><p class="muted small">' + L.finishProgress(L.finishLines(facts)) + ". The wallet card and backup are not in this test, so you can mark them here.</p>" +
      '<div class="btn-row"><button class="btn sm" data-act="wallet" aria-pressed="' + S.walletCardShared + '">' + (S.walletCardShared ? "Wallet card: done" : "Mark wallet card done") + '</button><button class="btn sm" data-act="backup" aria-pressed="' + S.backupOn + '">' + (S.backupOn ? "Backup: on" : "Mark backup on") + "</button>" +
      (S.finishHidden ? '<button class="btn sm quiet" data-act="finish-show">Show this list on Home</button>' : "") + "</div></section>" +
      '<section class="panel" aria-labelledby="ma-h"><h2 id="ma-h">This test</h2><ul class="rows">' + link("#/about", "About this test", "") + '</ul><div><button class="btn sm danger" data-act="reset">Erase sample data and start over</button></div></section></div></div></div>';
  }
  function vAbout() {
    return '<div class="view">' + head("About this test", "", "#/more", "More") + '<section class="panel"><h2>What this is</h2><p>This is a private test of Prep4Me as an installable web app. The planning rules are ported from the iPhone app (version 1.3.5): quantities, days of supply, the next step, readiness, To Buy and the budget, recipes, reminders, check-ins, the check-up, Storm mode and Finish your plan.</p>' +
      "<p>Everything here is sample data. It is stored only in this browser. Nothing is sent to a server, and there are no accounts.</p>" +
      '<p class="muted">Not in this test: store search, iCloud sync, printing, the wallet card, encrypted backup and real push reminders.</p></section></div>';
  }
  function vNotFound() { return '<div class="view">' + head("Page not found", "That page is not part of this test.") + '<div><a class="btn primary" href="#/home">Go to Home</a></div></div>'; }

  /* ---------- Setup ---------- */
  function stepper(label, kind, isPet) {
    var v = isPet ? L.petCount(S.draft, kind) : L.memberCount(S.draft, kind), max = isPet ? L.MAX_PETS_PER_SPECIES : L.MAX_PER_KIND, id = "st-" + kind;
    return '<div class="stepper"><span id="' + id + '">' + label + '</span><span class="ctl"><button data-act="step" data-k="' + kind + '" data-pet="' + (isPet ? 1 : 0) + '" data-d="-1" aria-label="Fewer ' + label.toLowerCase() + '"' + (v <= 0 ? " disabled" : "") + ">&minus;</button>" +
      '<output aria-labelledby="' + id + '" aria-live="polite">' + v + '</output><button data-act="step" data-k="' + kind + '" data-pet="' + (isPet ? 1 : 0) + '" data-d="1" aria-label="More ' + label.toLowerCase() + '"' + (v >= max ? " disabled" : "") + ">+</button></span></div>";
  }
  function choiceGroup(key, title) {
    return '<fieldset class="field" style="border:0;padding:0;margin:0"><legend class="flabel" style="margin-bottom:.4rem">' + title + '</legend><div class="choices">' + L.SETUP_OPTIONS[key].map(function (o) {
      return '<button class="choice" data-act="opt" data-k="' + key + '" data-v="' + o[0] + '" aria-pressed="' + (S.draft[key] === o[0]) + '">' + esc(o[1]) + "</button>";
    }).join("") + "</div></fieldset>";
  }
  function vSetup() {
    var bar = '<div class="steps" aria-hidden="true">' + [1, 2, 3, 4].map(function (i) { return '<i class="' + (i <= setupStep ? "on" : "") + '"></i>'; }).join("") + "</div>";
    var body, n = L.totalPeople(S.draft), nav = '<div class="btn-row"><button class="btn" data-act="setup-back">Back</button><button class="btn primary" data-act="setup-next">Next</button></div>';
    if (setupStep === 0) {
      body = '<img class="welcome-mark" src="icons/icon-192.png" alt="" width="64" height="64"><h1>Plan for the days the power is out.</h1>' +
        '<p class="muted">Answer a few questions. Prep4Me works out how much water, food and gear your household needs, and how many days you are covered today.</p>' +
        '<p class="notice">Private test. Sample answers are filled in. Change anything you like. Nothing leaves this browser.</p>' +
        '<div class="btn-row"><button class="btn primary" data-act="setup-next">Get started</button></div>';
    } else if (setupStep === 1) {
      body = bar + '<p class="label">Step 1 of 4</p><h1>Who is in your household?</h1><section class="panel" aria-labelledby="sp-h"><h2 id="sp-h">People</h2>' +
        L.MEMBER_KINDS.map(function (k) { return stepper(L.MEMBER_LABELS[k], k, false); }).join("") + '</section><section class="panel" aria-labelledby="sx-h"><h2 id="sx-h">Pets</h2>' +
        L.PET_SPECIES.map(function (s) { return stepper(L.PET_LABELS[s], s, true); }).join("") + "</section>" +
        (n === 0 ? '<p class="notice">With nobody listed, the plan only has one-per-household gear.</p>' : "") + nav;
    } else if (setupStep === 2) {
      body = bar + '<p class="label">Step 2 of 4</p><h1>About your home</h1><p class="muted">Some items only apply to some homes. A generator needs fuel. A well needs a way to treat water.</p><section class="panel" aria-labelledby="sh-h"><h2 id="sh-h" class="sr">Home answers</h2>' +
        choiceGroup("backupPower", "Backup power") + choiceGroup("heatSource", "Heat") + choiceGroup("waterSource", "Water") + choiceGroup("cookingMethod", "Cooking") + choiceGroup("homeType", "Home") + "</section>" + nav;
    } else if (setupStep === 3) {
      var b = L.parseBudget(S.draft.budgetText);
      body = bar + '<p class="label">Step 3 of 4</p><h1>How long should you plan for?</h1><p class="muted">Two weeks is the usual advice. Past 14 days, amounts are estimates.</p>' +
        '<section class="panel" aria-labelledby="sd-h"><h2 id="sd-h" class="sr">Time frame and budget</h2><div class="choices">' + L.DURATION_OPTIONS.map(function (o) { return '<button class="choice" data-act="days" data-d="' + o[0] + '" aria-pressed="' + (S.draft.durationDays === o[0]) + '">' + o[1] + "</button>"; }).join("") + "</div>" +
        '<div class="field"><label for="setup-budget">Budget (optional, whole dollars)</label><input id="setup-budget" data-draft="budgetText" inputmode="numeric" autocomplete="off" value="' + esc(S.draft.budgetText) + '" placeholder="e.g. 200">' +
        '<span class="hint" id="budget-hint">' + (b.kind === "invalid" ? "Use whole dollars, up to $1,000,000." : "Leave empty to skip.") + "</span></div></section>" +
        '<div class="btn-row"><button class="btn" data-act="setup-back">Back</button><button class="btn primary" data-act="setup-next"' + (b.kind === "invalid" ? " disabled" : "") + ">Next</button></div>";
    } else {
      var p = L.profileOf(S.draft), lines = L.planLines(C, p), cats = {};
      var total = lines.reduce(function (a, l) { return a + (l.estimatedPriceCents || 0) * l.quantity; }, 0);
      lines.forEach(function (l) { cats[l.category] = 1; });
      var water = lines.filter(function (l) { return l.catalogID === "water-drinking"; })[0], meals = lines.filter(function (l) { return l.catalogID === "food-shelf-stable"; })[0];
      var pets = L.petsSummary(p.petCounts);
      body = bar + '<p class="label">Step 4 of 4</p><h1>Your plan is ready</h1><section class="panel" aria-labelledby="sr-h"><h2 id="sr-h" class="sr">Plan summary</h2><div class="stat-grid"><div class="stat"><b class="num" data-testid="setup-items">' + lines.length + '</b><span>Items</span></div><div class="stat"><b class="num">' + Object.keys(cats).length + '</b><span>Categories</span></div><div class="stat"><b class="num">' + L.money(total).replace(".00", "") + "</b><span>If bought new</span></div></div>" +
        "<p>" + esc(L.peopleSummary(p.memberCounts)) + (pets ? ", " + esc(pets) : "") + " for " + esc(L.durationLabel(p.durationDays)) + ".</p>" +
        (water ? '<p>Drinking water: <b data-testid="setup-water">' + esc(L.quantityText(water.quantity, water.unit)) + "</b>. One gallon per person per day, from Ready.gov.</p>" : "") +
        (meals ? "<p>Shelf-stable meals: <b>" + esc(L.quantityText(meals.quantity, meals.unit)) + "</b>.</p>" : "") +
        (p.durationDays > 14 ? '<p class="notice">Amounts past 14 days are estimates. Published guidance covers about two weeks.</p>' : "") + "</section>" +
        '<div class="btn-row"><button class="btn" data-act="setup-back">Back</button><button class="btn primary" data-act="setup-done">Open my plan</button></div>';
    }
    return '<main id="main" class="setup" tabindex="-1"><div class="view">' + body + "</div></main>";
  }

  /* ---------- Storm (StormLayout.swift order) ---------- */
  function vStorm() {
    var now = new Date(), out = S.outage.powerOutAt, pts = L.meetingPoints(S.points);
    var rows = L.stormRows(askPower, !!(window.matchMedia && matchMedia("(max-width: 380px)").matches));
    var T = {
      call911: function () { return '<a class="s-tile call" href="tel:911">Call 911<small>Life-threatening emergency</small></a>'; },
      powerQuestion: function () {
        return '<section class="s-power" aria-labelledby="pq-h"><h2 id="pq-h">Is the power out?</h2><div class="btn-row">' +
          '<button class="btn primary" data-act="power-out">Yes, it just went out</button>' + (out ? '<button class="btn" data-act="power-keep">Still out since ' + esc(L.sinceText(out, now)) + "</button>" : "") +
          '<button class="btn" data-act="power-on">No, it is on</button></div></section>';
      },
      imOK: function () { return '<button class="s-tile ok" data-act="storm-ok">I\'m OK<small>Draft a text to your people</small></button>'; },
      needHelp: function () { return '<button class="s-tile help" data-act="storm-help">Need help<small>Draft a text</small></button>'; },
      people: function () { return '<button class="s-tile" data-act="storm-sheet" data-id="people">People<small>' + S.contacts.length + " contacts</small></button>"; },
      light: function () { return '<button class="s-tile" data-act="torch">Light<small>White screen</small></button>'; },
      meetAt: function () { return '<button class="s-tile" data-act="storm-sheet" data-id="meet">Meet at<small>' + esc(L.meetingSummary(pts)) + "</small></button>"; },
      howTo: function () { return '<button class="s-tile" data-act="storm-sheet" data-id="howto">How to<small>Generators, food, phones</small></button>'; },
      fridge: function () {
        if (!out) return '<div class="s-clock"><span>Fridge clock</span><b>Not running</b><span>It starts when you say the power is out.</span><div style="margin-top:.6rem"><button class="btn sm" data-act="power-out">Power is out</button></div></div>';
        return '<div class="s-fridge"><div class="s-clock"><span>Fridge safe for</span><b id="fridge">' + dur(L.outageRemaining(out, L.FRIDGE_SAFE_MS, now)) + "</b><span>4 hours, door closed</span></div>" +
          '<div class="s-clock"><span>Full freezer</span><b id="freezer">' + dur(L.outageRemaining(out, L.FREEZER_SAFE_MS, now)) + "</b><span>48 hours, door closed</span></div></div>" +
          '<button class="s-leave" data-act="power-on">Power is back</button>';
      },
      leave: function () { return '<button class="s-leave" data-act="storm-exit">Leave Storm mode</button>'; }
    };
    var sheet = "";
    if (stormSheet === "people") {
      var ordered = L.STORM_TIER_ORDER.map(function (t) { return S.contacts.filter(function (c) { return c.tier === t; }); }).reduce(function (a, b) { return a.concat(b); }, []);
      sheet = '<section class="s-sheet" aria-labelledby="spp-h"><h2 id="spp-h">' + L.STORM_PEOPLE.title + "</h2><p>" + L.STORM_PEOPLE.advice + "</p><ul>" +
        (ordered.length ? ordered.map(function (c) { var u = (c.phones || []).map(L.dialURL).filter(Boolean)[0]; return "<li>" + esc(c.name) + (u ? ' · <a href="' + u.replace("tel:", "sms:") + '">Text</a> · <a href="' + u + '">Call</a>' : "") + "</li>"; }).join("") : "<li>" + L.STORM_PEOPLE.empty + "</li>") +
        "</ul><h3>Numbers</h3><ul>" + L.stormNumbers(C.importantNumbers).map(function (n) { return "<li>" + esc(n.label) + ": " + (n.callURL ? '<a href="' + n.callURL + '">' + esc(n.number) + "</a>" : esc(n.number)) + "</li>"; }).join("") + "</ul></section>";
    } else if (stormSheet === "meet") {
      sheet = '<section class="s-sheet" aria-labelledby="sm-h"><h2 id="sm-h">Meeting points</h2>' + (pts.length ? "<ul>" + pts.map(function (p) { return "<li><b>" + (p.kind === "primary" ? "Primary" : "Backup") + ":</b> " + esc(p.placeName) + (p.note ? ". " + esc(p.note) : "") + "</li>"; }).join("") + "</ul>" : "<p>No meeting point is set yet. Set them in People, under Meeting points.</p>") + "</section>";
    } else if (stormSheet === "howto") {
      sheet = '<section class="s-sheet" aria-labelledby="sg-h"><h2 id="sg-h">Quick guide</h2><ul><li>Run a generator outside only, far from doors and windows. Never in a garage.</li><li>Keep the fridge and freezer closed. Eat fridge food first.</li><li>Text instead of calling. Turn screen brightness down to save battery.</li><li>Check on neighbors who live alone.</li></ul><p><a href="https://www.ready.gov/power-outages" rel="noopener" target="_blank">Ready.gov: power outages</a></p></section>';
    }
    return '<main id="main" class="storm-wrap" tabindex="-1"><h1>Storm mode</h1>' + rows.map(function (r) {
      return '<div class="s-row' + (r.length > 1 ? " pair" : "") + '">' + r.map(function (c) { return T[c](); }).join("") + "</div>";
    }).join("") + '<div id="storm-msg" aria-live="polite"></div>' + sheet + "</main>";
  }

  /* ---------- router ---------- */
  function route() { return (location.hash || "#/home").slice(1) || "/home"; }
  var tick = null;
  function render(focus) {
    var r = route();
    if (!S.setupDone && r !== "/setup") { location.replace("#/setup"); return; }
    clearInterval(tick);
    document.body.classList.toggle("storm", r === "/storm");
    var html, m, title = "Prep4Me";
    if (r === "/setup") { html = vSetup(); title = "Set up · Prep4Me"; }
    else if (r === "/storm") { html = vStorm(); title = "Storm mode · Prep4Me"; }
    else {
      if (r === "/home") html = vHome();
      else if (r === "/plan") html = vPlan();
      else if ((m = r.match(/^\/plan\/([a-z]+)$/))) html = vCategory(m[1]);
      else if ((m = r.match(/^\/item\/(.+)$/))) html = vItem(decodeURIComponent(m[1]));
      else if (r === "/tobuy") html = vToBuy();
      else if (r === "/people") html = vPeople();
      else if (r === "/pantry") html = vPantry();
      else if (r === "/meds") html = vMeds();
      else if (r === "/checkup") html = vCheckup();
      else if (r === "/reminders") html = vReminders();
      else if (r === "/more") html = vMore();
      else if (r === "/about") html = vAbout();
      else html = vNotFound();
      var h = html.match(/<h1>([^<]*)<\/h1>/); if (h) title = h[1].replace(/&amp;/g, "&") + " · Prep4Me";
      html = shell(r, html);
    }
    document.getElementById("app").innerHTML = html;
    document.title = title;
    if (focus) { var main = document.getElementById("main"); if (main) main.focus({ preventScroll: true }); window.scrollTo(0, 0); }
    if (r === "/storm" && S.outage.powerOutAt) tick = setInterval(function () {
      var f = document.getElementById("fridge"), z = document.getElementById("freezer"), n = new Date();
      if (f) f.textContent = dur(L.outageRemaining(S.outage.powerOutAt, L.FRIDGE_SAFE_MS, n));
      if (z) z.textContent = dur(L.outageRemaining(S.outage.powerOutAt, L.FREEZER_SAFE_MS, n));
    }, 1000);
    if (r === "/people" && S.timer && S.timer.running) tick = setInterval(function () { var el = document.getElementById("com-left"); if (el && S.timer) el.textContent = dur(S.timer.endsAt - Date.now()); }, 1000);
  }
  window.addEventListener("hashchange", function () { formErr = {}; if (undoState && undoState.ask) undoState = null; if (route() !== "/storm") stormSheet = null; render(true); });

  /* ---------- toast and undo (StockUndo.swift) ---------- */
  var toastTimer = null;
  function toast(msg, undo) {
    var old = document.querySelector(".toast"); if (old) old.remove();
    clearTimeout(toastTimer);
    var t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status");
    t.innerHTML = "<span>" + esc(msg) + "</span>" + (undo ? '<button type="button" data-act="undo">Undo</button>' : "");
    document.body.appendChild(t);
    toastTimer = setTimeout(function () { t.remove(); if (undoState && !undoState.ask) undoState = null; }, undo ? 7000 : 2800);
  }
  function hasMarkToday() { return S.marks.some(function (d) { return L.sameDay(d, new Date()); }); }
  function withUndo(items, text, fn) {
    undoState = { snaps: items.map(L.snapshot), hadMark: hasMarkToday() };
    fn();
    toast(text, true);
  }
  function mark() { S.marks = L.recordToday(S.marks, new Date()); }
  function showReminder() {
    var title = "Prep4Me", opts = { body: "Test reminder: check your water dates.", icon: "icons/icon-192.png", tag: "p4m-test" };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification(title, opts); }).catch(function () { new Notification(title, opts); });
    else new Notification(title, opts);
  }
  function logOk() { S.logs.push({ name: "", outcome: "ok", date: Date.now() }); mark(); }

  /* ---------- actions ---------- */
  var actions = {
    have: function (id) { var it = itemById(id); if (!it) return "keep"; withUndo([it], L.UNDO_TEXT.markedHave(it.name), function () { L.markHave(it); mark(); }); },
    tobuy: function (id) {
      var it = itemById(id); if (!it) return "keep";
      if (L.onHand(it) > 0) { undoState = { ask: id }; return; }
      withUndo([it], L.UNDO_TEXT.markedToBuy(it.name), function () { L.markToBuy(it, false); });
    },
    "tobuy-keep": function (id) { var it = itemById(id); withUndo([it], L.UNDO_TEXT.markedToBuy(it.name), function () { L.markToBuy(it, false); }); },
    "tobuy-remove": function (id) { var it = itemById(id); withUndo([it], L.UNDO_TEXT.stockRemoved(it.name), function () { L.markToBuy(it, true); }); },
    na: function (id) { var it = itemById(id); if (!it) return "keep"; var on = !it.isNotApplicable; withUndo([it], on ? L.UNDO_TEXT.markedNotApplicable(it.name) : L.UNDO_TEXT.markedToBuy(it.name), function () { L.setNotApplicable(it, on); }); },
    "lot-del": function (id, el) { var it = itemById(id); withUndo([it], L.UNDO_TEXT.batchRemoved(it.name), function () { L.deleteLot(it, el.dataset.lot); }); },
    make: function (id) { var r = S.recipes.filter(function (x) { return x.id === id; })[0]; withUndo(S.items, "Made " + r.name + ". Stock updated.", function () { L.madeRecipe(r, S.items); mark(); }); },
    undo: function () {
      if (!undoState || !undoState.snaps) return "keep";
      undoState.snaps.forEach(function (s) { var it = itemById(s.itemId); if (it) L.restore(it, s); });
      if (!undoState.hadMark) S.marks = L.removeMarkToday(S.marks, new Date());
      undoState = null; var t = document.querySelector(".toast"); if (t) t.remove();
    },
    "price-clear": function (id) { L.clearUserPrice(itemById(id), C); toast("Back to the estimated price"); },
    refilled: function (id) { var m = S.meds.filter(function (x) { return x.id === id; })[0]; L.markRefilled(m, new Date()); mark(); toast(m.refillDate ? "Next refill " + L.shortDate(m.refillDate) : "Refill date cleared"); },
    "task-done": function (id) { var t = S.tasks.filter(function (x) { return x.id === id; })[0]; t.lastDone = Date.now(); mark(); toast("Done. This week counts toward your streak."); },
    step: function (_, el) { var k = el.dataset.k, d = +el.dataset.d; if (el.dataset.pet === "1") L.setPetCount(S.draft, k, L.petCount(S.draft, k) + d); else L.setMemberCount(S.draft, k, L.memberCount(S.draft, k) + d); },
    opt: function (_, el) { S.draft[el.dataset.k] = el.dataset.v; },
    days: function (_, el) { S.draft.durationDays = L.clampedDays(+el.dataset.d); },
    "setup-next": function () { setupStep = Math.min(4, setupStep + 1); save(); render(true); return "keep"; },
    "setup-back": function () { setupStep = Math.max(0, setupStep - 1); save(); render(true); return "keep"; },
    "setup-done": function () { commitSetup(); setupStep = 0; save(); location.hash = "#/home"; return "keep"; },
    "com-start": function (_, el) { var t = L.startTimer(+el.dataset.min, new Date()); if (t) S.timer = t; },
    "com-extend": function () { L.extendTimer(S.timer, 30, new Date()); },
    "com-ok": function () { S.timer = null; logOk(); toast("Checked in. Timer stopped."); },
    "log-ok": function () { logOk(); toast("Logged I'm OK for the household. Nothing was sent."); },
    "sched-toggle": function (_, el) { var s = S.schedules[+el.dataset.idx]; s.enabled = !s.enabled; },
    draft: function (id) {
      var c = S.contacts.filter(function (x) { return x.id === id; })[0], box = document.getElementById("draft-box");
      if (box) box.innerHTML = '<div class="ask"><p class="small"><b>Draft for ' + esc(c.name) + "</b>. Copy it into your messages app. Nothing is sent from here.</p>" +
        '<pre class="draft" id="draft-text">' + esc(L.requestBody(c.name.split(" ").slice(-1)[0], new Date(Date.now() + 2 * 3600000))) + '</pre><div><button class="btn sm" data-act="copy">Copy text</button></div></div>';
      return "keep";
    },
    copy: function () {
      var t = (document.getElementById("draft-text") || {}).textContent || "";
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast("Copied"); }, function () { toast("Could not copy. Select the text instead."); });
      else toast("Select the text to copy it.");
      return "keep";
    },
    "finish-hide": function () { S.finishHidden = true; toast("Hidden. You can show it again from More."); },
    "finish-show": function () { S.finishHidden = false; },
    wallet: function () { S.walletCardShared = !S.walletCardShared; },
    backup: function () { S.backupOn = !S.backupOn; },
    install: function () { var p = deferredPrompt; if (!p) return "keep"; p.prompt(); deferredPrompt = null; p.userChoice.then(function (c) { toast(c.outcome === "accepted" ? "Installing" : "No problem. You can install later from More."); render(false); }); return "keep"; },
    "dismiss-install": function () { S.installDismissed = true; },
    "enter-storm": function () { askPower = true; stormSheet = null; L.setStorm(S.outage, true); save(); return "keep"; },
    "power-out": function () { L.setPowerOut(S.outage, Date.now(), new Date()); askPower = false; },
    "power-keep": function () { askPower = false; },
    "power-on": function () { L.setPowerOut(S.outage, null, new Date()); askPower = false; },
    "storm-ok": function () { logOk(); save(); document.getElementById("storm-msg").innerHTML = '<p class="s-sheet">Draft ready: "' + esc(L.CHECKIN_COPY.okBody) + '" The app would open Messages. Nothing was sent.</p>'; return "keep"; },
    "storm-help": function () { S.logs.push({ name: "", outcome: "needHelp", date: Date.now() }); save(); document.getElementById("storm-msg").innerHTML = '<p class="s-sheet">Draft ready: "' + esc(L.CHECKIN_COPY.helpBody) + '" Nothing was sent. In a real emergency, call 911.</p>'; return "keep"; },
    "storm-sheet": function (id) { stormSheet = stormSheet === id ? null : id; render(false); var s = document.querySelector(".s-sheet"); if (s && s.scrollIntoView) s.scrollIntoView({ block: "nearest" }); return "keep"; },
    torch: function () { var d = document.createElement("div"); d.className = "torch"; d.id = "torch"; d.innerHTML = '<button data-act="torch-off">Turn off light</button>'; document.body.appendChild(d); d.querySelector("button").focus(); return "keep"; },
    "torch-off": function () { var t = document.getElementById("torch"); if (t) t.remove(); return "keep"; },
    "storm-exit": function () { L.setStorm(S.outage, false); askPower = false; save(); location.hash = "#/home"; return "keep"; },
    reset: function () { if (confirm("Erase the sample data on this device and start over?")) { S = fresh(); setupStep = 0; undoState = null; save(); location.hash = "#/setup"; render(true); } return "keep"; },
    "notif-yes": function () {
      var msg = document.getElementById("notif-msg");
      Notification.requestPermission().then(function (p) {
        if (p === "granted") { S.notif = "allowed"; save(); render(false); toast("Reminders on (demo)"); }
        else if (p === "denied") render(false);
        else if (msg) msg.textContent = "No choice made. You can try again.";
      });
      return "keep";
    },
    "notif-later": function () { S.notif = "later"; },
    "notif-off": function () { S.notif = "none"; },
    "notif-test": function () { var m = document.getElementById("notif-msg"); if (m) m.textContent = "A test reminder will appear in 5 seconds."; setTimeout(function () { if ("Notification" in window && Notification.permission === "granted") showReminder(); }, 5000); return "keep"; }
  };
  document.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]"); if (!el || el.disabled) return;
    var fn = actions[el.dataset.act]; if (!fn) return;
    var r = fn(el.dataset.id, el);
    if (r !== "keep") { save(); render(false); }
  });
  document.addEventListener("submit", function (e) {
    var f = e.target, kind = f.dataset.form; if (!kind) return;
    e.preventDefault(); formErr = {};
    if (kind === "lot") {
      var it = itemById(f.dataset.id), q = L.parseQuantity(f.q.value), ev = f.e.value;
      if (q == null) formErr.lot = "Enter a number greater than zero.";
      else { L.addLot(it, q, ev ? new Date(ev + "T12:00:00") : null); mark(); toast("Added " + L.quantityText(q, it.unit)); }
    } else if (kind === "price") {
      var c = L.parsePriceCents(f.price.value);
      if (c == null) formErr.price = "Enter a price between $0 and $10,000.";
      else { L.setUserPrice(itemById(f.dataset.id), c); toast("Price saved"); }
    } else if (kind === "budget") {
      var b = L.parseBudget(f.b.value);
      if (b.kind === "invalid") formErr.budget = "Use whole dollars, up to $1,000,000. Leave empty for no budget.";
      else { S.budgetCents = b.kind === "amount" ? b.cents : null; S.draft.budgetText = b.kind === "amount" ? String(b.cents / 100) : ""; toast(b.kind === "amount" ? "Budget saved" : "Budget cleared"); }
    }
    save(); render(false);
    var err = document.querySelector('[role="alert"]'); if (err) { var inp = err.parentNode.querySelector("input"); if (inp) inp.focus(); }
  });
  document.addEventListener("input", function (e) {
    var el = e.target; if (!el.dataset.draft) return;
    S.draft[el.dataset.draft] = el.value; save();
    var bad = L.parseBudget(el.value).kind === "invalid", nx = document.querySelector('.setup [data-act="setup-next"]'), hint = document.getElementById("budget-hint");
    if (nx) nx.disabled = bad;
    if (hint) { hint.textContent = bad ? "Use whole dollars, up to $1,000,000." : "Leave empty to skip."; hint.className = bad ? "err" : "hint"; }
  });
  document.addEventListener("change", function (e) {
    var el = e.target; if (!el.dataset.point) return;
    var k = el.dataset.point, v = el.value.trim().slice(0, 80);
    S.points = S.points.filter(function (p) { return p.kind !== k; });
    if (v) S.points.push({ kind: k, placeName: v, address: "", note: "" });
    save(); toast(v ? "Meeting point saved" : "Meeting point cleared"); render(false);
  });

  /* ---------- boot ---------- */
  // ?sample=1 opens a ready plan with the sample household (for reviewers and design scans).
  if (/[?&]sample=1\b/.test(location.search) && !S.setupDone) { commitSetup(); save(); }
  render(true);
  if ("serviceWorker" in navigator) window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function () {}); });
})();
