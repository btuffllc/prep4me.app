// Prep4Me rules, ported line for line from the iOS app (plinymiller/prep4me, main @ af6cfe4,
// release 1.3.5). Each block names its Swift source. Pure functions only: no DOM, no storage,
// no network. Loaded by the page as window.P4M_LOGIC and by Node unit tests via require().
(function (root) {
  "use strict";
  var DAY_MS = 86400000;

  /* ---------- Models/Enums.swift ---------- */
  var MEMBER_KINDS = ["adult", "child", "infant", "olderAdult"];
  var MEMBER_LABELS = { adult: "Adults", child: "Children", infant: "Infants", olderAdult: "Older adults" };
  var PET_SPECIES = ["dog", "cat", "other"];
  var PET_LABELS = { dog: "Dogs", cat: "Cats", other: "Other pets" };
  var PET_SINGULAR = { dog: "dog", cat: "cat", other: "other pet" };
  var CATEGORIES = [
    { id: "power", label: "Power" }, { id: "heat", label: "Heat" }, { id: "water", label: "Water" },
    { id: "food", label: "Food" }, { id: "medical", label: "Medical & Safety" },
    { id: "comms", label: "Communications" }, { id: "morale", label: "Morale" }, { id: "pets", label: "Pets" }
  ];
  var CATEGORY_IDS = CATEGORIES.map(function (c) { return c.id; });
  var STATUS_LABELS = { have: "Have it", toBuy: "To buy", notApplicable: "N/A" };
  var CONTACT_TIERS = [
    { id: "household", label: "Household" }, { id: "local", label: "Local" }, { id: "outOfArea", label: "Out of area" }
  ];
  var SOURCE_LABELS = { readyGov: "Ready.gov", redCross: "American Red Cross", none: "Prep4Me estimate" };
  // ExpiryReminders.swift AppTab: five tabs in this order.
  var TABS = [
    { id: "home", title: "Home" }, { id: "plan", title: "Plan" }, { id: "people", title: "People" },
    { id: "pantry", title: "Pantry" }, { id: "more", title: "More" }
  ];

  /* ---------- Models/SetupOptions.swift ---------- */
  var SETUP_OPTIONS = {
    homeType: [["house", "House"], ["apartment", "Apartment or condo"], ["other", "Other"]],
    heatSource: [["electric", "Electric"], ["naturalGas", "Natural gas"], ["propane", "Propane"], ["oil", "Heating oil"], ["wood", "Wood or pellet stove"], ["other", "Other"]],
    waterSource: [["municipal", "City or town water"], ["well", "Private well"], ["other", "Other"]],
    cookingMethod: [["electric", "Electric stove"], ["gas", "Natural gas stove"], ["propane", "Propane stove"], ["other", "Other"]],
    backupPower: [["none", "None"], ["generator", "Fuel generator"], ["powerStation", "Battery power station"], ["solar", "Solar with battery"]]
  };
  var DURATION_OPTIONS = [[3, "3 days"], [14, "2 weeks"], [30, "1 month"], [90, "3 months"], [180, "6 months"]];
  function durationLabel(days) {
    for (var i = 0; i < DURATION_OPTIONS.length; i++) if (DURATION_OPTIONS[i][0] === days) return DURATION_OPTIONS[i][1];
    return days + " days";
  }

  /* ---------- Planning/SetupDraft.swift ---------- */
  var MAX_PER_KIND = 12, MAX_PETS_PER_SPECIES = 10, MAX_NAME_LENGTH = 40, MAX_BUDGET_DOLLARS = 1000000;
  function newDraft() {
    return {
      memberCounts: { adult: 1 }, memberNames: {}, petCounts: {},
      homeType: "house", storage: [], heatSource: "electric", waterSource: "municipal",
      cookingMethod: "electric", backupPower: "none", durationDays: 14, budgetText: ""
    };
  }
  function clampInt(v, lo, hi) { v = Math.trunc(Number(v)) || 0; return Math.min(Math.max(v, lo), hi); }
  function memberCount(draft, kind) { return clampInt(draft.memberCounts[kind] || 0, 0, MAX_PER_KIND); }
  function petCount(draft, species) { return clampInt(draft.petCounts[species] || 0, 0, MAX_PETS_PER_SPECIES); }
  function setMemberCount(draft, kind, value) { draft.memberCounts[kind] = clampInt(value, 0, MAX_PER_KIND); return draft; }
  function setPetCount(draft, species, value) { draft.petCounts[species] = clampInt(value, 0, MAX_PETS_PER_SPECIES); return draft; }
  function totalPeople(draft) { return MEMBER_KINDS.reduce(function (a, k) { return a + memberCount(draft, k); }, 0); }
  function totalPets(draft) { return PET_SPECIES.reduce(function (a, s) { return a + petCount(draft, s); }, 0); }
  function namesFor(draft, kind) {
    var stored = draft.memberNames[kind] || [], out = [];
    for (var i = 0; i < memberCount(draft, kind); i++) out.push(i < stored.length ? stored[i] : "");
    return out;
  }
  function setName(draft, kind, index, name) {
    if (index < 0 || index >= memberCount(draft, kind)) return draft;
    var list = namesFor(draft, kind); list[index] = String(name).slice(0, MAX_NAME_LENGTH);
    draft.memberNames[kind] = list; return draft;
  }
  function cleanName(name) { return String(name).trim().slice(0, MAX_NAME_LENGTH); }
  // Accepts whole dollars only, with an optional $ sign and commas.
  function parseBudget(text) {
    var t = String(text == null ? "" : text).trim().replace(/\$/g, "").replace(/,/g, "");
    if (t === "") return { kind: "skipped" };
    if (t.length > 7 || !/^[0-9]+$/.test(t)) return { kind: "invalid" };
    var dollars = parseInt(t, 10);
    if (dollars > MAX_BUDGET_DOLLARS) return { kind: "invalid" };
    return { kind: "amount", cents: dollars * 100 };
  }
  function profileOf(draft) {
    var members = {}, pets = {};
    MEMBER_KINDS.forEach(function (k) { if (memberCount(draft, k) > 0) members[k] = memberCount(draft, k); });
    PET_SPECIES.forEach(function (s) { if (petCount(draft, s) > 0) pets[s] = petCount(draft, s); });
    return {
      memberCounts: members, petCounts: pets, durationDays: clampedDays(draft.durationDays),
      attributes: { homeType: draft.homeType, heatSource: draft.heatSource, waterSource: draft.waterSource, cookingMethod: draft.cookingMethod, backupPower: draft.backupPower }
    };
  }
  // HouseholdSummary
  var NOUNS = { adult: ["adult", "adults"], child: ["child", "children"], infant: ["infant", "infants"], olderAdult: ["older adult", "older adults"] };
  function peopleSummary(counts) {
    var parts = MEMBER_KINDS.filter(function (k) { return (counts[k] || 0) > 0; })
      .map(function (k) { var n = counts[k]; return n + " " + NOUNS[k][n === 1 ? 0 : 1]; });
    return parts.length ? parts.join(", ") : "No people yet";
  }
  function petsSummary(counts) {
    var parts = PET_SPECIES.filter(function (s) { return (counts[s] || 0) > 0; })
      .map(function (s) { var n = counts[s]; return n + " " + PET_SINGULAR[s] + (n === 1 ? "" : "s"); });
    return parts.length ? parts.join(", ") : null;
  }

  /* ---------- Planning/PlanCalculator.swift ---------- */
  var SOURCED_DAY_LIMIT = 14, MAX_DURATION_DAYS = 180;
  function clampedDays(days) { return Math.min(Math.max(Math.trunc(Number(days)) || 0, 1), MAX_DURATION_DAYS); }
  function dailyRate(item, profile) {
    var d = 0;
    if (item.perPersonPerDay) Object.keys(profile.memberCounts).forEach(function (k) { var c = profile.memberCounts[k]; if (c > 0) d += (item.perPersonPerDay[k] || 0) * c; });
    if (item.perPetPerDay) Object.keys(profile.petCounts).forEach(function (s) { var c = profile.petCounts[s]; if (c > 0) d += (item.perPetPerDay[s] || 0) * c; });
    return d;
  }
  // needed = (people rates + pet rates) x days + fixed, rounded up with a 1e-9 tolerance.
  function quantityFor(item, profile) {
    var raw = dailyRate(item, profile) * clampedDays(profile.durationDays) + (item.fixedQuantity || 0);
    if (!isFinite(raw) || raw <= 0) return 0;
    return Math.ceil(raw - 1e-9);
  }
  function applies(item, profile) {
    if (!item.appliesWhen) return true;
    return Object.keys(item.appliesWhen).every(function (a) { var ans = profile.attributes[a]; return !!ans && item.appliesWhen[a].indexOf(ans) >= 0; });
  }
  function isExtrapolated(item, profile) { return clampedDays(profile.durationDays) > SOURCED_DAY_LIMIT && dailyRate(item, profile) > 0; }
  function planLines(catalog, profile) {
    var out = [];
    catalog.items.forEach(function (item, index) {
      if (CATEGORY_IDS.indexOf(item.category) < 0 || !applies(item, profile)) return;
      var q = quantityFor(item, profile);
      if (!(q > 0)) return;
      out.push({ catalogID: item.id, name: item.name, category: item.category, unit: item.unit, quantity: q,
        isExtrapolated: isExtrapolated(item, profile), priorityTier: item.priorityTier,
        estimatedPriceCents: item.estimatedPriceCents == null ? null : item.estimatedPriceCents, sortOrder: index,
        source: item.source || "none", sourceURL: item.sourceURL || null, shelfLifeDays: item.shelfLifeDays == null ? null : item.shelfLifeDays });
    });
    return out;
  }
  // QuantityFormat.number: 0 to 1 fraction digits.
  function formatNumber(v) { return (Math.round(v * 10) / 10).toLocaleString("en-US", { maximumFractionDigits: 1 }); }
  function quantityText(v, unit) { return formatNumber(v) + " " + unit; }

  /* ---------- Planning/PlanGenerator.swift regenerate ---------- */
  // Items keep their stock, N/A and user price. Items no longer needed are kept at 0 needed if the
  // user put work into them (lots, N/A, own price, notes); otherwise they are removed.
  function regenerate(items, catalog, profile, now) {
    now = now || new Date();
    var lines = planLines(catalog, profile), existing = {}, result = [], seq = 0;
    items.forEach(function (it) { if (!it.isCustom && it.catalogID) existing[it.catalogID] = it; });
    lines.forEach(function (line) {
      var it = existing[line.catalogID];
      if (it) delete existing[line.catalogID];
      else it = { id: "item-" + line.catalogID, catalogID: line.catalogID, lots: [], isNotApplicable: false, priceSetByUser: false, notes: "", isCustom: false };
      it.name = line.name; it.category = line.category; it.unit = line.unit; it.neededQuantity = line.quantity;
      it.isExtrapolated = line.isExtrapolated; it.priorityTier = line.priorityTier; it.sortOrder = line.sortOrder;
      it.source = line.source; it.sourceURL = line.sourceURL; it.shelfLifeDays = line.shelfLifeDays;
      if (!it.priceSetByUser) it.estimatedUnitPriceCents = line.estimatedPriceCents;
      it.updatedAt = now.getTime();
      result.push(it); seq++;
    });
    Object.keys(existing).forEach(function (k) {
      var it = existing[k];
      var hasUserData = (it.lots || []).length > 0 || it.isNotApplicable || it.priceSetByUser || (it.notes || "") !== "";
      if (hasUserData) { it.neededQuantity = 0; it.isExtrapolated = false; it.updatedAt = now.getTime(); result.push(it); }
    });
    items.forEach(function (it) { if (it.isCustom) result.push(it); });
    return result;
  }

  /* ---------- Models/PlanModels.swift PlanItem ---------- */
  function onHand(item) { return (item.lots || []).reduce(function (a, l) { return a + Math.max(0, l.quantity); }, 0); }
  function itemStatus(item) {
    if (item.isNotApplicable) return "notApplicable";
    var h = onHand(item);
    return h >= item.neededQuantity && item.neededQuantity > 0 ? "have" : "toBuy";
  }
  function itemShortfall(item) { return item.isNotApplicable ? 0 : Math.max(0, item.neededQuantity - onHand(item)); }

  /* ---------- Planning/PlanActions.swift ---------- */
  var MAX_QUANTITY = 100000, MAX_ITEM_NAME = 80, MAX_UNIT = 20, MAX_NOTES = 500, MAX_PRICE_CENTS = 1000000;
  var lotSeq = 0;
  function addLot(item, quantity, expiry, now) {
    if (!isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) throw new Error("Enter a quantity greater than zero.");
    now = now || new Date();
    var lot = { id: "lot-" + now.getTime() + "-" + (lotSeq++), quantity: quantity, expiry: expiry ? +expiry : null, addedAt: now.getTime(), reminderLeadDays: 30 };
    item.lots = (item.lots || []).concat([lot]); item.updatedAt = now.getTime();
    return lot;
  }
  function deleteLot(item, lotId) { item.lots = (item.lots || []).filter(function (l) { return l.id !== lotId; }); }
  // "Have it": records whatever is missing as one undated lot. Clears N/A.
  function markHave(item, now) {
    item.isNotApplicable = false;
    var missing = Math.max(0, item.neededQuantity - onHand(item));
    if (missing > 0) addLot(item, missing, null, now);
  }
  // "To buy": clears N/A. Stock is removed only when asked.
  function markToBuy(item, removingStock) { item.isNotApplicable = false; if (removingStock) item.lots = []; }
  // N/A is only ever set by the user. Stock is kept.
  function setNotApplicable(item, value) { item.isNotApplicable = !!value; }
  function setUserPrice(item, cents) {
    if (!(cents >= 0 && cents <= MAX_PRICE_CENTS)) throw new Error("Enter a price between $0 and $10,000.");
    item.estimatedUnitPriceCents = cents; item.priceSetByUser = true;
  }
  function clearUserPrice(item, catalog) {
    var c = catalog && catalog.items.filter(function (x) { return x.id === item.catalogID; })[0];
    item.estimatedUnitPriceCents = c ? c.estimatedPriceCents : null; item.priceSetByUser = false;
  }
  function cleanNotes(text) { return String(text).trim().slice(0, MAX_NOTES); }
  // StockSnapshot (StockUndo.swift): take before a change, restore on Undo.
  function snapshot(item) { return { itemId: item.id, isNotApplicable: item.isNotApplicable, lots: JSON.parse(JSON.stringify(item.lots || [])) }; }
  function restore(item, snap) { item.isNotApplicable = snap.isNotApplicable; item.lots = JSON.parse(JSON.stringify(snap.lots)); }
  var UNDO_TEXT = {
    markedHave: function (n) { return n + ": Have it"; }, markedToBuy: function (n) { return n + ": To buy"; },
    stockRemoved: function (n) { return n + ": stock removed"; }, markedNotApplicable: function (n) { return n + ": N/A"; },
    batchRemoved: function (n) { return "Removed a batch of " + n; }
  };

  // PlanMath
  function readinessCount(items) {
    var applicable = items.filter(function (i) { return !i.isNotApplicable && i.neededQuantity > 0; });
    var have = applicable.filter(function (i) { return itemStatus(i) === "have"; }).length;
    return { have: have, applicable: applicable.length, fraction: applicable.length ? have / applicable.length : 0 };
  }
  function shortfallCostCents(item) {
    if (item.estimatedUnitPriceCents == null) return null;
    return Math.round(itemShortfall(item) * item.estimatedUnitPriceCents);
  }
  // Swift sorts on the raw tier here; BudgetPlan's sections use the clamped tier.
  function toBuyOrder(items) {
    return items.filter(function (i) { return itemStatus(i) === "toBuy" && itemShortfall(i) > 0; })
      .map(function (i, idx) { return [i, idx]; })
      .sort(function (a, b) {
        var x = a[0], y = b[0];
        if (x.priorityTier !== y.priorityTier) return x.priorityTier - y.priorityTier;
        var cx = shortfallCostCents(x), cy = shortfallCostCents(y);
        cx = cx == null ? Number.MAX_SAFE_INTEGER : cx; cy = cy == null ? Number.MAX_SAFE_INTEGER : cy;
        if (cx !== cy) return cx - cy;
        if (x.sortOrder !== y.sortOrder) return x.sortOrder - y.sortOrder;
        return a[1] - b[1];
      }).map(function (p) { return p[0]; });
  }
  function datedLots(items) {
    var out = [];
    items.forEach(function (it) { (it.lots || []).forEach(function (l) { if (l.expiry != null && l.quantity > 0) out.push({ item: it, lot: l, expiry: l.expiry }); }); });
    return out.sort(function (a, b) { return a.expiry - b.expiry; });
  }
  // Lots expiring within the window (already expired included), soonest first. Home and Pantry use 60 days.
  function expiring(items, withinDays, now) {
    var cutoff = addDays(now || new Date(), withinDays).getTime(), out = [];
    items.forEach(function (it) {
      if (it.isNotApplicable) return;
      (it.lots || []).forEach(function (l) { if (l.expiry != null && l.expiry <= cutoff && l.quantity > 0) out.push({ item: it, lot: l, expiry: l.expiry }); });
    });
    return out.sort(function (a, b) { return a.expiry - b.expiry; });
  }
  function reminderEntries(items) {
    var out = [];
    items.forEach(function (it) {
      if (it.isNotApplicable) return;
      (it.lots || []).forEach(function (l) { if (l.expiry != null && l.quantity > 0) out.push({ itemName: it.name, quantityText: quantityText(l.quantity, it.unit), expiry: new Date(l.expiry), leadDays: l.reminderLeadDays == null ? 30 : l.reminderLeadDays }); });
    });
    return out;
  }
  // InputParser
  function parseQuantity(text) {
    var t = String(text).trim().replace(/,/g, "");
    if (!t || t.length > 9 || !/^[0-9.]+$/.test(t) || (t.match(/\./g) || []).length > 1) return null;
    var v = Number(t);
    if (!isFinite(v) || !(v > 0) || v > MAX_QUANTITY) return null;
    return Math.round(v * 10) / 10;
  }
  function parsePriceCents(text) {
    var t = String(text).trim().replace(/\$/g, "").replace(/,/g, "");
    var parts = t.split(".");
    if (parts.length !== 1 && parts.length !== 2) return null;
    if (!parts[0] || parts[0].length > 5 || !/^[0-9]+$/.test(parts[0])) return null;
    var cents = 0;
    if (parts.length === 2) {
      if (parts[1].length < 1 || parts[1].length > 2 || !/^[0-9]+$/.test(parts[1])) return null;
      cents = parts[1].length === 1 ? parseInt(parts[1], 10) * 10 : parseInt(parts[1], 10);
    }
    var total = parseInt(parts[0], 10) * 100 + cents;
    return total <= MAX_PRICE_CENTS ? total : null;
  }
  function money(cents) {
    return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  }

  /* ---------- Planning/BudgetPlan.swift ---------- */
  function clampTier(t) { return Math.min(Math.max(t, 1), 3); }
  function tierLabel(t) { var c = clampTier(t); return c === 1 ? "Essential" : c === 2 ? "Important" : "Comfort"; }
  // Spend the budget down the buying order; an item too dear for what is left is skipped.
  function budgetSummary(items, budgetCents) {
    var ordered = toBuyOrder(items), remaining = Math.max(budgetCents || 0, 0);
    var total = 0, unpriced = 0, spent = 0, fit = 0, lines = [];
    ordered.forEach(function (it) {
      var cost = shortfallCostCents(it);
      if (cost == null) { unpriced++; lines.push({ item: it, costCents: null, withinBudget: null }); return; }
      total += cost;
      var fits = null;
      if (budgetCents != null) { if (cost <= remaining) { remaining -= cost; spent += cost; fit++; fits = true; } else fits = false; }
      lines.push({ item: it, costCents: cost, withinBudget: fits });
    });
    return { lines: lines, totalCents: total, unpricedCount: unpriced, budgetCents: budgetCents == null ? null : budgetCents, withinBudgetCents: spent, withinBudgetCount: fit,
      inTier: function (t) { return lines.filter(function (l) { return clampTier(l.item.priorityTier) === t; }); } };
  }
  function validBudget(cents) { return cents == null || (cents >= 0 && cents <= MAX_BUDGET_DOLLARS * 100); }

  /* ---------- Planning/SupplyMath.swift ---------- */
  var RINGS = [
    { id: "water", label: "Water" }, { id: "food", label: "Food" }, { id: "power", label: "Power" }, { id: "meds", label: "Meds" }
  ];
  function ringFor(category, catalogID) {
    if (category === "water" || catalogID === "water-pets") return "water";
    if (category === "food" || catalogID === "food-pets") return "food";
    if (category === "power") return "power";
    if (category === "medical") return "meds";
    return null;
  }
  function wholeDays(d) { return !isFinite(d) || d <= 0 ? 0 : Math.floor(d); }
  function ringFraction(days, goalDays) {
    if (days == null || !isFinite(days) || days <= 0) return 0;
    return Math.min(1, days / Math.max(goalDays, 1));
  }
  function lineShortfall(l) { return !l.counts || l.explicitDays != null || !(l.needed > l.onHand) ? 0 : l.needed - l.onHand; }
  function lineCost(l) { if (l.unitPriceCents == null) return null; var s = lineShortfall(l); return s > 0 ? Math.round(s * l.unitPriceCents) : null; }
  function itemDays(l, goalDays) {
    if (!l.counts) return null;
    if (l.explicitDays != null) return isFinite(l.explicitDays) ? Math.max(0, l.explicitDays) : null;
    if (l.dailyRate > 0) return Math.max(0, l.onHand) / l.dailyRate;
    if (!(l.needed > 0)) return null;
    return Math.max(goalDays, 1) * Math.min(1, Math.max(0, l.onHand) / l.needed);
  }
  function picture(lines, goalDays) {
    var goal = Math.max(goalDays, 1), ringDays = {};
    lines.forEach(function (l) { var d = itemDays(l, goal); if (d == null) return; ringDays[l.ring] = l.ring in ringDays ? Math.min(ringDays[l.ring], d) : d; });
    var vals = Object.keys(ringDays).map(function (k) { return ringDays[k]; });
    var limiting = vals.length ? Math.min.apply(null, vals) : null;
    return { goalDays: goal, ringDays: ringDays, limitingDays: limiting, coveredWholeDays: limiting == null ? 0 : Math.min(goal, wholeDays(limiting)) };
  }
  // Ties go to the ring whose first counting line comes first in the plan (1.3 rule, same as Android).
  function shortestRing(lines, goalDays) {
    var goal = Math.max(goalDays, 1), order = [], days = {};
    lines.forEach(function (l) {
      var v = itemDays(l, goal); if (v == null) return;
      if (l.ring in days) days[l.ring] = Math.min(days[l.ring], v); else { order.push(l.ring); days[l.ring] = v; }
    });
    var best = null;
    order.forEach(function (r) { if (best && days[r] >= best.days) return; best = { ring: r, days: days[r] }; });
    return best ? best.ring : null;
  }
  function supplyReadiness(lines) {
    var a = lines.filter(function (l) { return l.counts && l.explicitDays == null && l.needed > 0; });
    if (!a.length) return 0;
    return a.filter(function (l) { return l.onHand + 1e-9 >= l.needed; }).length / a.length;
  }
  function outranks(a, b) { for (var i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; }
  function nextStep(lines, goalDays) {
    var goal = Math.max(goalDays, 1), before = picture(lines, goal);
    var open = lines.filter(function (l) { return lineShortfall(l) > 0; });
    if (!open.length) return null;
    var bottleneck = shortestRing(lines, goal);
    var pool = open.filter(function (l) { return l.ring === bottleneck; });
    var candidates = pool.length ? pool : open, best = null, bestRank = null;
    candidates.forEach(function (c) {
      var gap = lineShortfall(c);
      var filled = lines.map(function (l) { return l.id === c.id ? Object.assign({}, l, { onHand: l.onHand + gap }) : l; });
      var after = picture(filled, goal);
      var gain = wholeDays(after.limitingDays || 0) - wholeDays(before.limitingDays || 0);
      var cost = lineCost(c);
      var choice = { lineID: c.id, title: c.unit ? "Get " + formatNumber(gap) + " " + c.unit + " of " + c.name : "Get " + c.name,
        name: c.name, amount: gap, unit: c.unit, ring: c.ring, daysGain: Math.max(0, gain), costCents: cost,
        readinessBefore: supplyReadiness(lines), readinessAfter: supplyReadiness(filled) };
      var rank = [choice.daysGain, -c.priorityTier, -(cost == null ? Number.MAX_SAFE_INTEGER : cost), -c.sortOrder];
      if (bestRank && !outranks(rank, bestRank)) return;
      best = choice; bestRank = rank;
    });
    return best;
  }
  function medicationDays(refillDate, now) {
    if (refillDate == null) return null;
    return Math.max(0, (+refillDate - +(now || new Date())) / DAY_MS);
  }
  // SupplyBuilder.lines
  function supplyLines(items, medications, catalog, profile, now) {
    var out = [];
    items.forEach(function (it) {
      var ring = ringFor(it.category, it.catalogID); if (!ring) return;
      var c = catalog && catalog.items.filter(function (x) { return x.id === it.catalogID; })[0];
      out.push({ id: it.id, name: it.name, unit: it.unit, ring: ring, onHand: onHand(it), needed: it.neededQuantity,
        dailyRate: c ? dailyRate(c, profile) : 0, counts: !it.isNotApplicable, explicitDays: null,
        unitPriceCents: it.estimatedUnitPriceCents == null ? null : it.estimatedUnitPriceCents, priorityTier: it.priorityTier, sortOrder: it.sortOrder });
    });
    (medications || []).forEach(function (m) {
      var d = medicationDays(m.refillDate, now); if (d == null) return;
      out.push({ id: "med-" + m.id, name: m.name, unit: "", ring: "meds", onHand: 0, needed: 0, dailyRate: 0, counts: true,
        explicitDays: d, unitPriceCents: null, priorityTier: 1, sortOrder: m.sortOrder || 0 });
    });
    return out;
  }

  /* ---------- Planning/RecipeMath.swift and HouseholdExtras.swift RecipeActions ---------- */
  function recipeCoverage(ingredients, onHandMap) {
    var need = {};
    ingredients.forEach(function (g) { if (g.catalogID && g.quantity > 0) need[g.catalogID] = (need[g.catalogID] || 0) + g.quantity; });
    var ids = Object.keys(need);
    if (!ids.length) return { kind: "unlinked", label: "" };
    var missing = ids.filter(function (id) { return (onHandMap[id] || 0) + 1e-9 < need[id]; }).length;
    return missing === 0 ? { kind: "ready", label: "You can make now" } : { kind: "missing", count: missing, label: "Missing " + missing };
  }
  function coverageOf(recipe, items) {
    var map = {};
    items.forEach(function (it) { if (it.catalogID && !it.isNotApplicable) map[it.catalogID] = (map[it.catalogID] || 0) + onHand(it); });
    return recipeCoverage(recipe.ingredients || [], map);
  }
  // Oldest dated batch first; undated lots last; never below zero.
  function consumeOldestFirst(lots, amount) {
    if (!isFinite(amount) || amount <= 0) return lots;
    var remaining = amount;
    var order = lots.map(function (_, i) { return i; }).sort(function (a, b) {
      var ea = lots[a].expiry == null ? Infinity : +lots[a].expiry, eb = lots[b].expiry == null ? Infinity : +lots[b].expiry;
      if (ea !== eb) return ea < eb ? -1 : 1;
      if (+lots[a].addedAt !== +lots[b].addedAt) return +lots[a].addedAt - +lots[b].addedAt;
      return a - b;
    });
    var result = lots.map(function (l) { return Object.assign({}, l); });
    for (var k = 0; k < order.length; k++) {
      if (remaining <= 1e-9) break;
      var i = order[k], take = Math.min(Math.max(0, result[i].quantity), remaining);
      result[i].quantity = Math.max(0, result[i].quantity - take); remaining -= take;
    }
    return result;
  }
  // "I made this": linked ingredients come off the shelf, oldest first. Empty lots are removed.
  function madeRecipe(recipe, items) {
    var need = {};
    (recipe.ingredients || []).forEach(function (g) { if (g.catalogID && g.quantity > 0) need[g.catalogID] = (need[g.catalogID] || 0) + g.quantity; });
    Object.keys(need).forEach(function (cid) {
      var left = need[cid];
      items.filter(function (it) { return it.catalogID === cid && !it.isNotApplicable; }).forEach(function (it) {
        if (left <= 1e-9) return;
        var before = onHand(it);
        it.lots = consumeOldestFirst(it.lots || [], left).filter(function (l) { return l.quantity > 1e-9; });
        left -= before - onHand(it);
      });
    });
  }
  var RECIPE_LIMITS = { maxNameLength: 80, maxStepLength: 240, maxSteps: 12, maxIngredients: 20 };
  function sampleRecipes() {
    return [
      { id: "r-tacos", name: "Cold bean tacos", servings: 2, cookingNeed: "noCook", notes: "No cooking. Uses food you already have.",
        steps: ["Open a can of beans and a pack of tortillas.", "Spoon the beans onto the tortillas.", "Add any salsa, cheese, or greens you have. Eat them cold."],
        ingredients: [{ name: "Canned beans", quantity: 1, unit: "can", catalogID: "" }, { name: "Tortillas", quantity: 4, unit: "each", catalogID: "" }] },
      { id: "r-meal", name: "One shelf-stable meal", servings: 1, cookingNeed: "noCook", notes: "Eat dated food before something that keeps longer.",
        steps: ["Take one shelf-stable meal off the shelf.", "Open it and eat it. No stove and no water."],
        ingredients: [{ name: "Shelf-stable meal", quantity: 1, unit: "meals", catalogID: "food-shelf-stable" }] }
    ];
  }

  /* ---------- Planning/ReminderPlanner.swift and MedicationActions.swift RefillPlanner ---------- */
  var NOTIFICATION_BUDGET = { iosLimit: 64, expiry: 36, refill: 14, checkInAndTasks: 10 };
  var REMINDER_HOUR = 9;
  function addDays(d, n) { var x = new Date(+d); x.setDate(x.getDate() + n); return x; }
  function atHour(d, h, m) { var x = new Date(+d); x.setHours(h, m || 0, 0, 0); return x; }
  function startOfDay(d) { return atHour(d, 0, 0); }
  function sameDay(a, b) { a = new Date(+a); b = new Date(+b); return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function fireDate(expiry, leadDays, now) {
    expiry = new Date(+expiry); now = new Date(+now);
    if (!(expiry > now)) return null;
    var lead = Math.min(Math.max(leadDays, 0), 365);
    var target = atHour(addDays(expiry, -lead), REMINDER_HOUR);
    if (target > now) return target;
    var next = atHour(now, REMINDER_HOUR);
    if (next <= now) next = addDays(next, 1);
    return next < expiry ? next : new Date(+now + 60000);
  }
  function shortDate(d) { return new Date(+d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
  function planExpiryReminders(entries, now) {
    var dated = [];
    entries.forEach(function (e) { var f = fireDate(e.expiry, e.leadDays, now); if (f) dated.push([f, e]); });
    dated.sort(function (a, b) { return +a[0] !== +b[0] ? a[0] - b[0] : e(a) - e(b); function e(p) { return +p[1].expiry; } });
    return dated.slice(0, NOTIFICATION_BUDGET.expiry).map(function (p, i) {
      return { id: "prep4me.expiry." + i, title: "Expiring soon", body: p[1].itemName + " (" + p[1].quantityText + ") expires " + shortDate(p[1].expiry) + ".", fireDate: p[0] };
    });
  }
  var REFILL_INTERVALS = [0, 30, 60, 90], REFILL_LEADS = [3, 7, 14], REFILL_LEAD_DEFAULT = 7;
  function validInterval(d) { return REFILL_INTERVALS.indexOf(d) >= 0 ? d : 0; }
  function validLead(d) { return REFILL_LEADS.indexOf(d) >= 0 ? d : REFILL_LEAD_DEFAULT; }
  function intervalLabel(d) { return d === 0 ? "Once" : d + " days"; }
  function suggestedRefillDate(now) { return addDays(now || new Date(), 30); }
  // "Refilled": moves on by the interval from today; with no interval the date is cleared.
  function markRefilled(med, now) { var every = validInterval(med.refillEveryDays || 0); med.refillDate = every > 0 ? +addDays(now || new Date(), every) : null; }
  function medsOrdered(meds) {
    return meds.slice().sort(function (a, b) {
      var x = (a.forWhom || "").toLowerCase(), y = (b.forWhom || "").toLowerCase();
      if (x !== y) return x < y ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }
  function medsDueSoon(meds, withinDays, now) {
    var cutoff = +addDays(now || new Date(), withinDays), far = 8.64e15;
    return meds.filter(function (m) { return (m.refillDate == null ? far : m.refillDate) <= cutoff; })
      .sort(function (a, b) { return (a.refillDate == null ? far : a.refillDate) - (b.refillDate == null ? far : b.refillDate); });
  }
  function planRefillReminders(meds, now) {
    var dated = [];
    meds.forEach(function (m) { if (m.refillDate == null) return; var f = fireDate(m.refillDate, validLead(m.refillLeadDays), now); if (f) dated.push([f, m]); });
    dated.sort(function (a, b) { return +a[0] !== +b[0] ? a[0] - b[0] : a[1].refillDate - b[1].refillDate; });
    return dated.slice(0, NOTIFICATION_BUDGET.refill).map(function (p, i) {
      var who = p[1].forWhom ? " for " + p[1].forWhom : "";
      return { id: "prep4me.refill." + i, title: "Refill reminder", body: "Order " + p[1].name + who + " by " + shortDate(p[1].refillDate) + ".", fireDate: p[0] };
    });
  }

  /* ---------- Planning/CheckInPlanner.swift ---------- */
  var CHECKIN_COPY = {
    nothingSent: "Nobody is alerted unless you tap Send. Prep4Me does not send texts, WhatsApp messages, or anything else on its own.",
    okBody: "I'm OK.", helpBody: "I need help. Please contact me."
  };
  var MAX_TIMER_MS = 7 * 24 * 3600 * 1000, TIMER_PRESETS_MINUTES = [30, 60, 120, 480, 1440], ESCALATION_DELAYS_MS = [0, 600000, 1800000];
  function presetLabel(min) { return min < 60 ? min + " min" : min === 1440 ? "24 hours" : (min / 60) + (min === 60 ? " hour" : " hours"); }
  function clampedTimerEnd(proposed, now) {
    now = +(now || new Date());
    if (+proposed - now < 60000) return null;
    return new Date(Math.min(+proposed, now + MAX_TIMER_MS));
  }
  function startTimer(minutes, now) { now = now || new Date(); var end = clampedTimerEnd(+now + minutes * 60000, now); return end ? { endsAt: +end, startedAt: +now, running: true } : null; }
  function extendTimer(timer, minutes, now) {
    if (!timer || !timer.running) return timer;
    var end = clampedTimerEnd(timer.endsAt + minutes * 60000, now) || clampedTimerEnd(+(now || new Date()) + minutes * 60000, now);
    if (end) timer.endsAt = +end;
    return timer;
  }
  function nextDaily(hour, minute, now) {
    var today = atHour(now, clampInt(hour, 0, 23), clampInt(minute, 0, 59));
    return today > now ? today : addDays(today, 1);
  }
  function escalations(endsAt, now) {
    return ESCALATION_DELAYS_MS.map(function (d) { return new Date(+endsAt + d); }).filter(function (d) { return d > now; });
  }
  function nextNine(day, now) { var m = atHour(day, REMINDER_HOUR); return m > now ? m : nextDaily(REMINDER_HOUR, 0, now); }
  function fmtDateTime(d) { return new Date(+d).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }
  // CheckInCopy.requestBody
  function requestBody(name, deadline) {
    var time = fmtDateTime(deadline);
    if (!name) return "Please check in by " + time + ". Reply to let me know you're OK.";
    return "Please check in by " + time + ", " + name + ". Reply to let me know you're OK.";
  }
  // CheckInPlanner.plan: rank 0 timer escalations, 1 open requests, 2 one check-up, 3 daily times;
  // then by fire time; capped at 10. No names in the banner text.
  var TIMER_BODIES = [
    "Your check-on-me timer is up. Open Prep4Me and tap Send. Nothing is sent until you do.",
    "Your check-on-me timer is 10 minutes overdue. Open Prep4Me and tap Send.",
    "Your check-on-me timer is 30 minutes overdue. Open Prep4Me and tap Send."
  ];
  function planCheckIns(input, now) {
    now = new Date(+now); var ranked = [];
    if (input.timerEnd != null) escalations(input.timerEnd, now).forEach(function (fire, i) {
      ranked.push([0, fire, { id: "prep4me.checkin.timer." + i, title: "Check on me", body: TIMER_BODIES[Math.min(i, 2)], fireDate: fire }]);
    });
    (input.requests || []).filter(function (r) { return !r.resolved && +r.deadline > +now; })
      .sort(function (a, b) { return a.deadline - b.deadline; }).forEach(function (r) {
        var fire = new Date(+r.deadline);
        ranked.push([1, fire, { id: "prep4me.checkin.request." + r.token, title: "Check-in due", body: "Someone you asked to check in is due. Yes, Text, or Call. Nothing is sent until you tap Send.", fireDate: fire, categoryID: "prep4me.checkin.request" }]);
      });
    if (input.task && +input.task.due > +now - DAY_MS) {
      var f = nextNine(input.task.due, now);
      ranked.push([2, f, { id: "prep4me.task.0", title: "Monthly check-up", body: input.task.title, fireDate: f }]);
    }
    (input.schedules || []).filter(function (s) { return s.enabled; }).forEach(function (s, i) {
      var f2 = nextDaily(s.hour, s.minute, now);
      ranked.push([3, f2, { id: "prep4me.checkin.schedule." + i, title: "Time to check in", body: "Open Prep4Me and tap Send. Nothing is sent until you do.", fireDate: f2, repeatsDaily: true }]);
    });
    ranked.sort(function (a, b) { return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]; });
    return ranked.slice(0, NOTIFICATION_BUDGET.checkInAndTasks).map(function (r) { return r[2]; });
  }
  // CheckInStatus.label: a household-wide mark (no name) counts for everyone; today only.
  function checkInStatus(contactName, logs, now) {
    var mine = logs.filter(function (m) { return sameDay(m.date, now) && (!m.name || m.name.toLowerCase() === String(contactName).toLowerCase()); });
    if (mine.some(function (m) { return m.outcome === "needHelp"; })) return "Needs help";
    var oks = mine.filter(function (m) { return m.outcome === "ok"; }).sort(function (a, b) { return b.date - a.date; });
    if (oks.length) return "OK · " + new Date(oks[0].date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return "Not yet today";
  }
  // MaintenanceMath
  var SEASON_MONTHS = { winter: [12, 1, 2], spring: [3, 4, 5], summer: [6, 7, 8], fall: [9, 10, 11] };
  function inSeason(season, month) { var s = SEASON_MONTHS[season]; return !s || s.indexOf(month) >= 0; }
  function isDue(lastDone, intervalDays, season, now) {
    if (!inSeason(season, new Date(+now).getMonth() + 1)) return false;
    if (lastDone == null) return true;
    return addDays(lastDone, Math.max(intervalDays, 1)) <= now;
  }
  function maintenanceProgress(tasks, now) {
    var m = new Date(+now).getMonth() + 1;
    var visible = tasks.filter(function (t) { return inSeason(t.season, m); });
    return { done: visible.filter(function (t) { return !isDue(t.lastDone, t.intervalDays, t.season, now); }).length, total: visible.length };
  }
  function nextDueTask(tasks, now) {
    var due = tasks.filter(function (t) { return isDue(t.lastDone, t.intervalDays, t.season, now); });
    return due.length ? { title: due[0].title, due: new Date(+now + 60000) } : null;
  }
  function maintenanceSeeds() {
    return [["Test smoke and CO alarms", 30, ""], ["Test the weather radio", 30, ""], ["Check flashlight batteries", 30, ""],
      ["Look over medication dates", 30, ""], ["Walk to the meeting point", 90, ""],
      ["Confirm the heat source still works", 90, "winter"], ["Confirm cooling still works", 90, "summer"]]
      .map(function (s, i) { return { id: "task-" + i, title: s[0], intervalDays: s[1], season: s[2], lastDone: null, sortOrder: i }; });
  }
  var STARTER_CHECKIN_HOURS = [9, 18];
  // WeekStreak (US calendar: weeks start Sunday)
  function weekStart(d) { var x = startOfDay(d); x.setDate(x.getDate() - x.getDay()); return x; }
  function weekStreak(days, now) {
    var weeks = {}; days.forEach(function (d) { weeks[+weekStart(d)] = true; });
    var cursor = weekStart(now);
    if (!weeks[+cursor]) cursor = addDays(cursor, -7);
    var n = 0;
    while (weeks[+cursor] && n < 520) { n++; cursor = addDays(cursor, -7); }
    return n;
  }
  function recordToday(marks, now) { return marks.some(function (d) { return sameDay(d, now); }) ? marks : marks.concat([+startOfDay(now)]); }
  function removeMarkToday(marks, now) { return marks.filter(function (d) { return !sameDay(d, now); }); }
  // OutageMath
  var FRIDGE_SAFE_MS = 4 * 3600000, FREEZER_SAFE_MS = 48 * 3600000;
  function outageRemaining(start, windowMs, now) { return Math.max(0, +start + windowMs - +now); }
  function outageAge(start, now) {
    if (sameDay(start, now)) return "today";
    var days = Math.round((+startOfDay(now) - +startOfDay(start)) / DAY_MS);
    return days < 7 ? "thisWeek" : "older";
  }
  function sinceText(start, now) {
    var d = new Date(+start), a = outageAge(start, now);
    if (a === "today") return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (a === "thisWeek") return d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
    return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  }
  // HouseholdExtras CheckInActions.setStorm / setPowerOut (1.3 rules)
  function setStorm(outage, on) { outage.isStorm = !!on; return outage; }
  function setPowerOut(outage, date, now) { outage.powerOutAt = date == null ? null : Math.min(+date, +(now || new Date())); return outage; }

  /* ---------- Planning/StormLayout.swift ---------- */
  var STORM_PAIRS = [["needHelp", "people"], ["light", "meetAt"]];
  function stormRows(askingPower, oneColumn) {
    var rows = [["call911"]];
    if (askingPower) rows.push(["powerQuestion"]);
    rows.push(["imOK"]);
    STORM_PAIRS.forEach(function (p) { if (oneColumn) p.forEach(function (c) { rows.push([c]); }); else rows.push(p.slice()); });
    rows.push(["howTo"]);
    if (!askingPower) rows.push(["fridge"]);
    rows.push(["leave"]);
    return rows;
  }
  var STORM_TIER_ORDER = ["outOfArea", "household", "local"];
  var STORM_PEOPLE = { title: "People and numbers", advice: "Text first. A text can get through when a call can't.", empty: "No contacts yet." };
  function meetingPoints(all) {
    return ["primary", "backup"].map(function (k) { return all.filter(function (p) { return p.kind === k && p.placeName; })[0]; }).filter(Boolean);
  }
  function meetingSummary(points) { var p = points.filter(function (x) { return x.kind === "primary"; })[0]; return p ? p.placeName : "Set a meeting point in People"; }

  /* ---------- Planning/CommsActions.swift PhoneText ---------- */
  function phoneClean(raw) {
    var t = String(raw == null ? "" : raw).trim();
    if (!t || t.length > 25 || !/^[0-9+\-(). xX]+$/.test(t) || (t.match(/[0-9]/g) || []).length < 3) return null;
    return t;
  }
  function dialURL(raw) {
    var c = phoneClean(raw); if (!c) return null;
    var main = c.split(/[xX]/).filter(function (s) { return s.length; })[0] || "";
    var digits = main.replace(/[^0-9]/g, "");
    if (digits.length < 3) return null;
    return "tel:" + (main.trim().charAt(0) === "+" ? "+" : "") + digits;
  }
  function stormNumbers(entries) {
    return entries.map(function (e, i) { var n = String(e.number || "").trim(); return n ? { id: i, label: e.label, number: n, callURL: dialURL(n) } : null; }).filter(Boolean);
  }

  /* ---------- Planning/FinishPlan.swift ---------- */
  var FINISH_STEPS = [["people", "Add your people"], ["meetingPoints", "Set two meeting points"], ["walletCard", "Print a wallet card"], ["medications", "Add medications"], ["backup", "Back up the plan"]];
  function finishFacts(contacts, points, medCount, walletCardShared, backupOn) {
    var withNumber = contacts.filter(function (c) { return (c.phones || []).some(function (p) { return dialURL(p) != null; }); }).length;
    var named = {}; points.forEach(function (p) { if (String(p.placeName || "").trim()) named[p.kind] = true; });
    return { contactsWithNumber: withNumber, meetingPointsNamed: Math.min(Object.keys(named).length, 2), walletCardShared: !!walletCardShared, medications: Math.max(medCount, 0), backupOn: !!backupOn };
  }
  function finishLines(f) {
    return FINISH_STEPS.map(function (s) {
      var id = s[0], done, detail = "";
      if (id === "people") { done = f.contactsWithNumber > 0; detail = done ? f.contactsWithNumber + " added" : ""; }
      else if (id === "meetingPoints") { done = f.meetingPointsNamed >= 2; detail = f.meetingPointsNamed === 1 ? "1 of 2" : ""; }
      else if (id === "walletCard") done = f.walletCardShared;
      else if (id === "medications") { done = f.medications > 0; detail = done ? f.medications + " added" : ""; }
      else done = f.backupOn;
      return { step: id, title: s[1], isDone: done, detail: detail };
    });
  }
  function finishShowsOnHome(f, hidden) { return !hidden && !finishLines(f).every(function (l) { return l.isDone; }); }
  function finishProgress(lines) { return lines.filter(function (l) { return l.isDone; }).length + " of " + lines.length + " done"; }

  var API = {
    MEMBER_KINDS: MEMBER_KINDS, MEMBER_LABELS: MEMBER_LABELS, PET_SPECIES: PET_SPECIES, PET_LABELS: PET_LABELS, CATEGORIES: CATEGORIES,
    STATUS_LABELS: STATUS_LABELS, CONTACT_TIERS: CONTACT_TIERS, SOURCE_LABELS: SOURCE_LABELS, TABS: TABS, SETUP_OPTIONS: SETUP_OPTIONS,
    DURATION_OPTIONS: DURATION_OPTIONS, durationLabel: durationLabel,
    MAX_PER_KIND: MAX_PER_KIND, MAX_PETS_PER_SPECIES: MAX_PETS_PER_SPECIES, MAX_NAME_LENGTH: MAX_NAME_LENGTH, MAX_BUDGET_DOLLARS: MAX_BUDGET_DOLLARS,
    newDraft: newDraft, memberCount: memberCount, petCount: petCount, setMemberCount: setMemberCount, setPetCount: setPetCount,
    totalPeople: totalPeople, totalPets: totalPets, namesFor: namesFor, setName: setName, cleanName: cleanName, parseBudget: parseBudget,
    profileOf: profileOf, peopleSummary: peopleSummary, petsSummary: petsSummary,
    SOURCED_DAY_LIMIT: SOURCED_DAY_LIMIT, MAX_DURATION_DAYS: MAX_DURATION_DAYS, clampedDays: clampedDays, dailyRate: dailyRate,
    quantityFor: quantityFor, applies: applies, isExtrapolated: isExtrapolated, planLines: planLines, formatNumber: formatNumber,
    quantityText: quantityText, regenerate: regenerate,
    onHand: onHand, itemStatus: itemStatus, itemShortfall: itemShortfall,
    MAX_QUANTITY: MAX_QUANTITY, MAX_PRICE_CENTS: MAX_PRICE_CENTS, addLot: addLot, deleteLot: deleteLot, markHave: markHave, markToBuy: markToBuy,
    setNotApplicable: setNotApplicable, setUserPrice: setUserPrice, clearUserPrice: clearUserPrice, cleanNotes: cleanNotes,
    snapshot: snapshot, restore: restore, UNDO_TEXT: UNDO_TEXT,
    readinessCount: readinessCount, shortfallCostCents: shortfallCostCents, toBuyOrder: toBuyOrder, datedLots: datedLots, expiring: expiring,
    reminderEntries: reminderEntries, parseQuantity: parseQuantity, parsePriceCents: parsePriceCents, money: money,
    clampTier: clampTier, tierLabel: tierLabel, budgetSummary: budgetSummary, validBudget: validBudget,
    RINGS: RINGS, ringFor: ringFor, wholeDays: wholeDays, ringFraction: ringFraction, itemDays: itemDays, picture: picture,
    shortestRing: shortestRing, supplyReadiness: supplyReadiness, nextStep: nextStep, medicationDays: medicationDays, supplyLines: supplyLines,
    lineShortfall: lineShortfall, lineCost: lineCost,
    recipeCoverage: recipeCoverage, coverageOf: coverageOf, consumeOldestFirst: consumeOldestFirst, madeRecipe: madeRecipe,
    RECIPE_LIMITS: RECIPE_LIMITS, sampleRecipes: sampleRecipes,
    NOTIFICATION_BUDGET: NOTIFICATION_BUDGET, REMINDER_HOUR: REMINDER_HOUR, fireDate: fireDate, planExpiryReminders: planExpiryReminders,
    REFILL_INTERVALS: REFILL_INTERVALS, REFILL_LEADS: REFILL_LEADS, validInterval: validInterval, validLead: validLead, intervalLabel: intervalLabel,
    suggestedRefillDate: suggestedRefillDate, markRefilled: markRefilled, medsOrdered: medsOrdered, medsDueSoon: medsDueSoon,
    planRefillReminders: planRefillReminders,
    CHECKIN_COPY: CHECKIN_COPY, MAX_TIMER_MS: MAX_TIMER_MS, TIMER_PRESETS_MINUTES: TIMER_PRESETS_MINUTES, presetLabel: presetLabel,
    clampedTimerEnd: clampedTimerEnd, startTimer: startTimer, extendTimer: extendTimer, nextDaily: nextDaily, escalations: escalations,
    nextNine: nextNine, requestBody: requestBody, planCheckIns: planCheckIns, checkInStatus: checkInStatus,
    inSeason: inSeason, isDue: isDue, maintenanceProgress: maintenanceProgress, nextDueTask: nextDueTask, maintenanceSeeds: maintenanceSeeds,
    STARTER_CHECKIN_HOURS: STARTER_CHECKIN_HOURS, weekStart: weekStart, weekStreak: weekStreak, recordToday: recordToday, removeMarkToday: removeMarkToday,
    FRIDGE_SAFE_MS: FRIDGE_SAFE_MS, FREEZER_SAFE_MS: FREEZER_SAFE_MS, outageRemaining: outageRemaining, outageAge: outageAge, sinceText: sinceText,
    setStorm: setStorm, setPowerOut: setPowerOut,
    stormRows: stormRows, STORM_TIER_ORDER: STORM_TIER_ORDER, STORM_PEOPLE: STORM_PEOPLE, meetingPoints: meetingPoints, meetingSummary: meetingSummary,
    phoneClean: phoneClean, dialURL: dialURL, stormNumbers: stormNumbers,
    FINISH_STEPS: FINISH_STEPS, finishFacts: finishFacts, finishLines: finishLines, finishShowsOnHome: finishShowsOnHome, finishProgress: finishProgress,
    addDays: addDays, startOfDay: startOfDay, sameDay: sameDay, shortDate: shortDate
  };
  if (typeof module === "object" && module.exports) module.exports = API; else root.P4M_LOGIC = API;
})(this);
