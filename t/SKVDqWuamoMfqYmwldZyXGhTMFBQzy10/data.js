// Sample data only. No real people, addresses or phone numbers. Contact numbers use the
// 555-0100 to 555-0199 range, which is reserved for fiction. Dates are set relative to today.
(function (root) {
  var DAY = 86400000;
  function sample(now) {
    now = now || new Date();
    var t = +now;
    var at = function (days) { var d = new Date(t + days * DAY); d.setHours(12, 0, 0, 0); return +d; };
    return {
      draft: { memberCounts: { adult: 2, child: 1 }, memberNames: {}, petCounts: { dog: 1 }, homeType: "house", storage: ["pantry", "basement"],
        heatSource: "naturalGas", waterSource: "municipal", cookingMethod: "electric", backupPower: "none", durationDays: 14, budgetText: "150" },
      // Stock batches by catalog id: [quantity, expiry in days from today or null]
      stock: {
        "water-drinking": [[12, 40], [9, null]],
        "water-pets": [[5, null]],
        "food-shelf-stable": [[30, 25], [54, null]],
        "food-pets": [[20, 75]],
        "can-opener": [[1, null]],
        "camp-stove": [[1, null]],
        "flashlight": [[2, null]],
        "batteries": [[1, 200]],
        "power-bank": [[1, null]],
        "blankets": [[2, null]],
        "first-aid-kit": [[1, 50]],
        "dust-masks": [[4, null]],
        "plastic-sheeting": [[1, null]],
        "sanitation": [[1, -3]],
        "wrench": [[1, null]],
        "co-alarm": [[1, null]],
        "whistle": [[1, null]],
        "games-books": [[1, null]],
        "comfort-food": [[10, 35]]
      },
      meds: [
        { id: "m1", name: "Sample tablet A", forWhom: "Adult 1", refillDate: at(21), refillEveryDays: 30, refillLeadDays: 7, sortOrder: 0 },
        { id: "m2", name: "Sample eye drops", forWhom: "Child", refillDate: at(9), refillEveryDays: 0, refillLeadDays: 3, sortOrder: 1 }
      ],
      contacts: [
        { id: "c1", name: "Sample Housemate", tier: "household", phones: ["555-0101"] },
        { id: "c2", name: "Sample Neighbor", tier: "local", phones: ["555-0142"] },
        { id: "c3", name: "Sample Cousin", tier: "outOfArea", phones: ["555-0188"] }
      ],
      points: [{ kind: "primary", placeName: "Corner park pavilion (sample)", address: "Sample address, not real", note: "Wait 30 minutes, then try the backup." }],
      markWeeksAgo: [0, 1, 2],
      tasksDoneDaysAgo: { "task-0": 10, "task-1": 10, "task-2": 40 },
      logs: [{ name: "", outcome: "ok", date: t - 3 * 3600000 }]
    };
  }
  root.P4M_SAMPLE = sample;
})(this);
