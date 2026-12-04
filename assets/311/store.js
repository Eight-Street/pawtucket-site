/* 311 prototype: the request store.

   - Sample requests are generated here from a fixed seed, relative to today, so the demo always
     looks current: "launch" is CITY311.sample.launchDaysAgo days ago and today is day 100.
     None of it is real. Names, notes and addresses are made up.
   - Anything a visitor does (a new report, a status change, a reply) is saved only in this
     browser's localStorage. Nothing is sent anywhere. Store.reset() clears it.
   - Geo helpers: point-in-boundary (city limits) and distance, for intake and duplicates. */
(function () {
  "use strict";
  var C = window.CITY311, BND = (window.CITY311_BOUNDARY || {}).ring || [];
  var KEY = "city311." + C.refPrefix.toLowerCase();
  var HOUR = 3600000, DAY = 24 * HOUR;

  // ---- Geo -------------------------------------------------------------------------------
  function inside(lat, lng) {
    var hit = false;
    for (var i = 0, j = BND.length - 1; i < BND.length; j = i++) {
      var xi = BND[i][0], yi = BND[i][1], xj = BND[j][0], yj = BND[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) hit = !hit;
    }
    return hit;
  }
  function meters(a, b) {
    var R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  }

  // ---- Seeded random ---------------------------------------------------------------------
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // Made-up sample locations: real Pawtucket streets with rough coordinates, jittered.
  var STREETS = [
    ["Broadway", 41.8735, -71.3885], ["Newport Avenue", 41.8560, -71.3700], ["Armistice Boulevard", 41.8665, -71.3720],
    ["Smithfield Avenue", 41.8890, -71.3960], ["Main Street", 41.8780, -71.3830], ["East Avenue", 41.8745, -71.3660],
    ["Central Avenue", 41.8830, -71.3700], ["Lonsdale Avenue", 41.8950, -71.4040], ["Mineral Spring Avenue", 41.8925, -71.3900],
    ["Cottage Street", 41.8850, -71.3840], ["Prospect Street", 41.8710, -71.3800], ["Weeden Street", 41.8960, -71.3930],
    ["Columbus Avenue", 41.8850, -71.3920], ["Daggett Avenue", 41.8600, -71.3700], ["Benefit Street", 41.8740, -71.3740],
    ["Dexter Street", 41.8860, -71.3950], ["Pawtucket Avenue", 41.8620, -71.3650], ["York Avenue", 41.8640, -71.3770],
    ["Division Street", 41.8720, -71.3780], ["Walcott Street", 41.8690, -71.3850], ["Power Road", 41.8620, -71.3560],
    ["Cobb Street", 41.8880, -71.3780], ["Grand Avenue", 41.8800, -71.3600], ["Glenwood Avenue", 41.8655, -71.3815]
  ];
  var DESC = {
    "pothole": ["Big pothole in the right lane, cars are swerving around it.", "Pothole near the crosswalk, about a foot wide.",
      "Several potholes in a row after the last rain.", "Road is sinking near the storm drain.", "Deep pothole by my driveway, hit it twice this week."],
    "missed-trash": ["Our trash wasn't picked up today. Barrel was out by 6:30.", "Recycling was skipped on the whole side of the street.",
      "Yard waste bags still at the curb from Monday.", "Trash truck passed our house but didn't stop.", "Missed pickup again this week."],
    "streetlight": ["Streetlight out in front of my house for a week.", "Light keeps flickering on and off all night.",
      "Two lights out on this block, it's very dark walking home.", "Streetlight is on during the day.", "Light out at the corner by the bus stop."],
    "other": ["Graffiti on the side of the bridge.", "Fallen tree branch blocking part of the sidewalk.", "Abandoned shopping carts on the corner.",
      "Storm drain is clogged and the street floods.", "Missing stop sign at the intersection.", "Question about a parking ticket."]
  };
  var STAFF = { "dpw-highway": ["Highway crew 1", "Highway crew 2"], "dpw-sanitation": ["Sanitation supervisor"],
    "dpw-electrical": ["Electrical crew"], "311": ["311 agent A", "311 agent B"] };
  var REPLY = {
    "pothole": "A Highway crew has been scheduled to patch this.", "missed-trash": "Sanitation will send a truck back for your street.",
    "streetlight": "The Electrical crew has this on their list.", "other": "We've passed this to the office that handles it."
  };
  var CLOSE = {
    "pothole": "The pothole has been patched. Thanks for reporting it.", "missed-trash": "Your pickup has been collected. Sorry for the miss.",
    "streetlight": "The light has been repaired.", "other": "This has been handled by the responsible office."
  };

  function type(id) { return C.requestTypes.filter(function (t) { return t.id === id; })[0] || C.requestTypes[C.requestTypes.length - 1]; }
  function dept(id) { return C.departments.filter(function (d) { return d.id === id; })[0] || { id: id, name: id }; }

  function launchAt() {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    return d.getTime() - C.sample.launchDaysAgo * DAY;
  }

  function generate() {
    var R = rng(C.sample.seed), now = Date.now(), start = launchAt(), out = [], n = 1000;
    var total = C.sample.launchDaysAgo + 1;
    function pick(a) { return a[Math.floor(R() * a.length)]; }
    function logn(median, spread) { // lognormal-ish around a median
      var u = Math.max(1e-6, R()), v = R();
      return median * Math.exp(spread * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
    }
    var weights = [["pothole", 0.34], ["missed-trash", 0.33], ["streetlight", 0.18], ["other", 0.15]];
    for (var day = 0; day < total; day++) {
      var p = day / (total - 1);                     // 0 at launch, 1 today
      var dow = new Date(start + day * DAY).getDay();
      var base = 4 + 9 * p;                           // more people use 311 as word gets out
      var count = Math.round((dow === 0 || dow === 6 ? 0.45 : 1) * base * (0.7 + 0.6 * R()));
      for (var k = 0; k < count; k++) {
        var x = R(), tid = "other", acc = 0;
        for (var w = 0; w < weights.length; w++) { acc += weights[w][1]; if (x < acc) { tid = weights[w][0]; break; } }
        var t = type(tid), st = pick(STREETS), lat, lng, tries = 0;
        do { lat = st[1] + (R() - 0.5) * 0.004; lng = st[2] + (R() - 0.5) * 0.005; } while (!inside(lat, lng) && ++tries < 8);
        if (!inside(lat, lng)) { lat = C.map.center[0]; lng = C.map.center[1]; }
        var sub = start + day * DAY + (7 + R() * 13) * HOUR;
        if (sub > now - 10 * 60000) continue;
        var chan = R() < 0.48 ? "Phone" : R() < 0.8 ? "Web" : "Ask";
        // The desk gets faster as it settles in: first response and close times shrink over 100 days.
        var respH = logn(30 - 26 * p, 0.6), closeH = Math.max(respH + 1, logn(t.targetHours * (1.5 - 1.0 * p), 0.5));
        var r = { id: C.refPrefix + "-" + (n++), type: tid, dept: t.dept, channel: chan, submitted: new Date(sub).toISOString(),
          address: (10 + Math.floor(R() * 90) * 10) + " block of " + st[0], lat: +lat.toFixed(5), lng: +lng.toFixed(5),
          desc: pick(DESC[tid]), name: "Sample resident", contact: chan === "Phone" ? "Phone" : "Email", assignee: "",
          status: "Open", notes: [], sample: true };
        if (sub + respH * HOUR < now) {
          r.responded = new Date(sub + respH * HOUR).toISOString();
          r.assignee = pick(STAFF[t.dept] || STAFF["311"]);
          r.status = "In progress";
          r.notes.push({ at: r.responded, by: "311", text: REPLY[tid], public: true });
          if (sub + closeH * HOUR < now) {
            r.closed = new Date(sub + closeH * HOUR).toISOString();
            r.status = "Closed";
            r.notes.push({ at: r.closed, by: r.assignee, text: CLOSE[tid], public: true });
            if (R() < 0.42) {
              var q = 3.4 + 1.1 * p + (R() - 0.5) * 1.8 - (closeH > t.targetHours * 1.5 ? 0.8 : 0);
              r.rating = Math.max(1, Math.min(5, Math.round(q)));
            }
          }
        }
        if (R() < 0.05 && out.length) { // a few residents report something already reported
          var prev = out[out.length - 1];
          if (prev.type === tid && prev.status !== "Closed") { r.lat = prev.lat; r.lng = prev.lng; r.address = prev.address; r.duplicateOf = prev.id; r.status = "Closed"; r.closed = r.responded || r.submitted; r.notes.push({ at: r.closed, by: "311", text: "Merged with " + prev.id + ", which was already reported. We'll update you there.", public: true }); }
        }
        out.push(r);
      }
    }
    return out;
  }

  // ---- Local overlay ---------------------------------------------------------------------
  function readLocal() { try { return JSON.parse(localStorage.getItem(KEY) || "") || {}; } catch (e) { return {}; } }
  function writeLocal(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} }

  var cache = null;
  function all() {
    if (cache) return cache;
    var loc = readLocal(), list = generate();
    var byId = {};
    list.forEach(function (r) { byId[r.id] = r; });
    (loc.added || []).forEach(function (r) { list.push(r); byId[r.id] = r; });
    Object.keys(loc.patch || {}).forEach(function (id) { if (byId[id]) Object.assign(byId[id], loc.patch[id]); });
    list.sort(function (a, b) { return a.submitted < b.submitted ? 1 : -1; });
    cache = list;
    return list;
  }
  function get(id) {
    id = String(id || "").trim().toUpperCase();
    return all().filter(function (r) { return r.id === id; })[0] || null;
  }
  function nextId() {
    var max = 0;
    all().forEach(function (r) { var m = +String(r.id).split("-")[1]; if (m > max) max = m; });
    return C.refPrefix + "-" + (max + 1);
  }
  function add(r) {
    var loc = readLocal();
    r.id = nextId(); r.submitted = new Date().toISOString(); r.status = r.status || "Open"; r.notes = r.notes || []; r.mine = true;
    loc.added = (loc.added || []).concat([r]);
    writeLocal(loc); cache = null;
    return r;
  }
  function update(id, patch) {
    var loc = readLocal(), r = get(id);
    if (!r) return null;
    var added = (loc.added || []).filter(function (x) { return x.id === r.id; })[0];
    if (added) Object.assign(added, patch);
    else { loc.patch = loc.patch || {}; loc.patch[r.id] = Object.assign(loc.patch[r.id] || {}, patch); }
    writeLocal(loc); cache = null;
    return get(id);
  }
  function addNote(id, note) {
    var r = get(id); if (!r) return null;
    var notes = (r.notes || []).concat([Object.assign({ at: new Date().toISOString() }, note)]);
    var patch = { notes: notes };
    if (note.public && !r.responded) patch.responded = new Date().toISOString();
    return update(id, patch);
  }
  function setStatus(id, status, by) {
    var r = get(id); if (!r) return null;
    var patch = { status: status };
    if (status !== "Open" && !r.responded) patch.responded = new Date().toISOString();
    if (status === "Closed") patch.closed = new Date().toISOString(); else patch.closed = null;
    return update(id, patch);
  }
  function nearbyOpen(tid, lat, lng, exceptId) {
    if (lat == null) return [];
    return all().filter(function (r) {
      return r.type === tid && r.status !== "Closed" && r.id !== exceptId && r.lat != null &&
        meters({ lat: lat, lng: lng }, r) <= C.duplicateMeters;
    }).map(function (r) { return { r: r, m: Math.round(meters({ lat: lat, lng: lng }, r)) }; })
      .sort(function (a, b) { return a.m - b.m; });
  }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} cache = null; }

  window.Store311 = {
    all: all, get: get, add: add, update: update, addNote: addNote, setStatus: setStatus, nearbyOpen: nearbyOpen, reset: reset,
    inside: inside, meters: meters, type: type, dept: dept, launchAt: launchAt, DAY: DAY, HOUR: HOUR,
    esc: function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); },
    // Root-relative prefix for this page, from the stylesheet link (works at any depth, on any host).
    pre: function () { var l = document.querySelector('link[rel="stylesheet"][href*="assets/style.css"]'); return l ? l.getAttribute("href").replace(/assets\/style\.css.*$/, "") : ""; },
    isOpenNow: function () {
      var o = {};
      try { new Intl.DateTimeFormat("en-US", { timeZone: C.hours.tz, weekday: "short", hour: "numeric", hour12: false }).formatToParts(new Date()).forEach(function (x) { o[x.type] = x.value; }); }
      catch (e) { return true; }
      var d = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday), h = parseInt(o.hour, 10) % 24;
      return C.hours.days.indexOf(d) >= 0 && h >= C.hours.open && h < C.hours.close;
    }
  };
})();
