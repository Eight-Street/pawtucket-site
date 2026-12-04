/* 311 prototype: the service desk (staff view) and the Day 100 metrics.

   Ported from the governor-site /desk/ (Service desk + Insights) and rebuilt for a city 311:
   - The queue reads requests from Store311 (sample data + this browser's changes), not a Worker
     and Notion. There is no passcode in the prototype, and no real resident data.
   - The brain helps staff: it checks the type and department, lists likely duplicates nearby,
     and drafts the update to the resident.
   - Day 100: volume, time to first response, time to close and satisfaction, from the same rows. */
(function () {
  "use strict";
  var C = window.CITY311, S = window.Store311, B = window.Brain, L = window.L;
  var $ = function (id) { return document.getElementById(id); };
  if (!$("d-list")) return;
  var esc = S.esc, pre = S.pre(), current = null, shown = 60, miniMap = null;
  var STAFF = ["311 agent A", "311 agent B", "Highway crew 1", "Highway crew 2", "Sanitation supervisor", "Electrical crew"];
  if (B) B.load(pre).catch(function () {});

  // ---- Helpers ---------------------------------------------------------------------------
  function ago(iso) {
    var m = (Date.now() - new Date(iso)) / 60000;
    if (m < 1) return "just now"; if (m < 60) return Math.round(m) + " min ago";
    if (m < 1440) return Math.round(m / 60) + " hr ago";
    return Math.round(m / 1440) + " d ago";
  }
  function full(iso) { return iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  function dur(h) {
    if (h == null || isNaN(h)) return "–";
    if (h < 1) return Math.round(h * 60) + " min";
    if (h < 48) return (Math.round(h * 10) / 10).toString().replace(/\.0$/, "") + " hrs";
    return (Math.round(h / 24 * 10) / 10).toString().replace(/\.0$/, "") + " days";
  }
  function hrs(a, b) { return (new Date(b) - new Date(a)) / S.HOUR; }
  function median(a) { if (!a.length) return null; a = a.slice().sort(function (x, y) { return x - y; }); var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function slug(s) { return String(s || "").toLowerCase().replace(/[^a-z]/g, ""); }
  function pill(s) { return '<span class="pill pill-' + slug(s) + '">' + esc(s) + "</span>"; }
  function late(r) { var t = S.type(r.type); return r.status !== "Closed" && hrs(r.submitted, new Date().toISOString()) > t.targetHours; }

  // ---- Filters ---------------------------------------------------------------------------
  $("f-type").insertAdjacentHTML("beforeend", C.requestTypes.map(function (t) { return '<option value="' + t.id + '">' + esc(t.label) + "</option>"; }).join(""));
  $("f-dept").insertAdjacentHTML("beforeend", C.departments.map(function (d) { return '<option value="' + d.id + '">' + esc(d.name) + "</option>"; }).join(""));
  ["f-status", "f-type", "f-dept"].forEach(function (id) { $(id).addEventListener("change", function () { shown = 60; renderList(); }); });
  $("f-q").addEventListener("input", function () { shown = 60; renderList(); });

  function filtered() {
    var st = $("f-status").value, ty = $("f-type").value, de = $("f-dept").value, q = $("f-q").value.trim().toLowerCase();
    return S.all().filter(function (r) {
      if (st === "active" && r.status === "Closed") return false;
      if (st !== "active" && st !== "all" && r.status !== st) return false;
      if (ty && r.type !== ty) return false;
      if (de && r.dept !== de) return false;
      if (q && (r.id + " " + r.address + " " + r.desc + " " + r.name).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }

  function renderList() {
    var rows = filtered(), list = $("d-list");
    var lateN = rows.filter(late).length;
    $("d-count").innerHTML = rows.length + " request" + (rows.length === 1 ? "" : "s") + (lateN ? ' · <span class="late">' + lateN + " past target</span>" : "");
    list.innerHTML = rows.slice(0, shown).map(function (r) {
      var t = S.type(r.type);
      return '<li><button type="button" class="d-row' + (r.id === current ? " sel" : "") + (r.mine ? " mine" : "") + '" data-id="' + esc(r.id) + '">' +
        '<span class="d-ico" aria-hidden="true">' + t.icon + '</span><span class="d-main"><span class="d-t">' + esc(t.short) + " · " + esc(r.address || "No location (" + r.channel + ")") + "</span>" +
        '<span class="d-m">' + esc(r.id) + " · " + esc(r.channel) + " · " + ago(r.submitted) + (r.mine ? ' · <b class="new">Yours</b>' : "") + (late(r) ? ' · <b class="late">Past target</b>' : "") + "</span></span>" + pill(r.status) + "</button></li>";
    }).join("") || '<li class="d-empty">Nothing matches.</li>';
    $("d-more").hidden = rows.length <= shown;
  }
  $("d-more").addEventListener("click", function () { shown += 60; renderList(); });
  $("d-list").addEventListener("click", function (e) {
    var b = e.target.closest(".d-row"); if (!b) return;
    open(b.getAttribute("data-id"), true);
  });

  // ---- Detail ----------------------------------------------------------------------------
  function draft(r) {
    var t = S.type(r.type), d = S.dept(r.dept).name, first = (r.name && !/^(Sample resident|Anonymous)$/.test(r.name)) ? r.name.split(" ")[0] : "";
    var hi = first ? "Hi " + first + ", " : "Hi, ";
    if (r.status === "Closed") return hi + "this is fixed. Thanks for letting us know. If anything's still wrong, reply here or call " + C.phone + ". (" + r.id + ")";
    if (r.status === "In progress") return hi + "a quick update on your " + t.short.toLowerCase() + " report: " + d + " has it and a crew is scheduled. We'll let you know when it's done. (" + r.id + ")";
    return hi + "thanks for reporting this. It's with " + d + ", and most " + t.short.toLowerCase() + " requests are handled within " + Math.round(t.targetHours / 24 || 1) + " business day" + (t.targetHours > 24 ? "s" : "") + ". We'll keep you posted. (" + r.id + ")";
  }
  function brainBox(r) {
    var h = '<div class="d-brain"><p class="d-brain-h"><span class="r-tag">Brain</span> What the brain sees</p><ul>';
    var c = B && B.ready ? B.classify(r.desc || "") : null;
    if (c && c.type.id !== r.type) h += "<li>The words sound like <strong>" + esc(c.type.label.toLowerCase()) + '</strong>. <button type="button" class="linkish" data-retype="' + c.type.id + '">Change type and route to ' + esc(S.dept(c.type.dept).name) + "</button></li>";
    else h += "<li>Type and routing look right: " + esc(S.type(r.type).label) + " → " + esc(S.dept(r.dept).name) + ".</li>";
    var near = r.lat != null && r.status !== "Closed" ? S.nearbyOpen(r.type, r.lat, r.lng, r.id).filter(function (x) { return x.r.submitted < r.submitted; }) : [];
    if (near.length) h += "<li>Likely duplicate of " + near.slice(0, 2).map(function (x) { return "<strong>" + esc(x.r.id) + "</strong> (" + x.m + " m away, " + ago(x.r.submitted) + ')</li><li class="d-merge"><button type="button" class="btn ghost" data-merge="' + esc(x.r.id) + '">Merge into ' + esc(x.r.id) + "</button>"; }).join("</li><li>") + "</li>";
    else if (r.lat != null) h += "<li>No other open " + esc(S.type(r.type).short.toLowerCase()) + " requests within " + C.duplicateMeters + " m.</li>";
    if (r.duplicateOf) h += "<li>Merged into <a href=\"#" + esc(r.duplicateOf) + '">' + esc(r.duplicateOf) + "</a>.</li>";
    var t = S.type(r.type), age = hrs(r.submitted, r.closed || new Date().toISOString());
    h += "<li>Target: " + dur(t.targetHours) + ". " + (r.status === "Closed" ? "Closed in " + dur(age) + (age > t.targetHours ? ", past target." : ", on target.") : "Open " + dur(age) + (age > t.targetHours ? ', <b class="late">past target</b>.' : " so far.")) + "</li>";
    return h + "</ul></div>";
  }
  function open(id, push) {
    var r = S.get(id), box = $("d-detail");
    if (!r) return;
    current = r.id;
    if (push) history.replaceState(null, "", "#" + r.id);
    document.querySelectorAll(".d-row.sel").forEach(function (x) { x.classList.remove("sel"); });
    var row = document.querySelector('.d-row[data-id="' + r.id + '"]'); if (row) row.classList.add("sel");
    var t = S.type(r.type);
    box.innerHTML =
      '<div class="d-dh"><div><p class="d-ref">' + esc(r.id) + (r.sample ? ' <span class="tag-sample">Sample</span>' : ' <span class="tag-mine">From this browser</span>') + '</p><h2>' + t.icon + " " + esc(t.label) + "</h2>" +
      '<p class="small">' + esc(r.channel) + " · " + full(r.submitted) + " · " + esc(r.name || "") + (r.contact ? " · " + esc(r.contact) : "") + "</p></div>" + pill(r.status) + "</div>" +
      '<div class="d-fields"><label>Status<select id="x-status">' + ["Open", "In progress", "Closed"].map(function (s) { return "<option" + (s === r.status ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></label>" +
      '<label>Department<select id="x-dept">' + C.departments.map(function (d) { return '<option value="' + d.id + '"' + (d.id === r.dept ? " selected" : "") + ">" + esc(d.name) + "</option>"; }).join("") + "</select></label>" +
      '<label>Assigned to<select id="x-who"><option value="">Unassigned</option>' + STAFF.map(function (s) { return "<option" + (s === r.assignee ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select></label></div>" +
      '<div class="d-body"><p class="d-addr">📍 ' + esc(r.address || "No location given") + "</p>" + (r.lat != null ? '<div class="d-map" id="d-map"></div>' : "") +
      '<p class="d-desc">' + esc(r.desc || "(No description)").replace(/\n/g, "<br>") + "</p>" + (r.photo ? '<p class="small">Photo attached: ' + esc(r.photo) + " (kept on the resident's device in the prototype)</p>" : "") + "</div>" +
      brainBox(r) +
      '<div class="d-reply"><label>Update to the resident <span class="small">(drafted by the brain; edit before sending)</span><textarea id="x-reply" rows="3">' + esc(draft(r)) + '</textarea></label>' +
      '<div class="d-reply-go"><button type="button" class="btn" id="x-send">Send update</button><button type="button" class="btn ghost" id="x-note">Save as internal note</button></div></div>' +
      '<h3 class="d-h3">History</h3><ul class="d-hist">' +
      [{ at: r.submitted, by: r.channel, text: "Request received" + (r.brain ? " (" + r.brain.toLowerCase() + ")" : "") + ".", public: true }].concat(r.notes || []).map(function (n) {
        return '<li class="' + (n.public ? "pub" : "int") + '"><span class="small">' + full(n.at) + " · " + esc(n.by || "") + " · " + (n.public ? "Resident sees this" : "Internal") + "</span><p>" + esc(n.text) + "</p></li>";
      }).join("") + "</ul>" +
      (r.rating ? '<p class="small">Resident rating: ' + "★".repeat(r.rating) + "☆".repeat(5 - r.rating) + "</p>" : "") +
      '<p class="small"><a href="' + pre + "city/report-a-problem/?ref=" + encodeURIComponent(r.id) + '#check">See what the resident sees</a></p>';

    if (miniMap) { miniMap.remove(); miniMap = null; }
    if (L && r.lat != null) {
      miniMap = L.map("d-map", { zoomControl: false, attributionControl: true, scrollWheelZoom: false }).setView([r.lat, r.lng], 16);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(miniMap);
      L.marker([r.lat, r.lng]).addTo(miniMap);
      S.nearbyOpen(r.type, r.lat, r.lng, r.id).forEach(function (x) { L.circleMarker([x.r.lat, x.r.lng], { radius: 7, color: "#d98b0f" }).bindTooltip(x.r.id).addTo(miniMap); });
    }
    if (window.innerWidth < 900) box.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  $("d-detail").addEventListener("change", function (e) {
    if (!current) return;
    var me = "311 agent A", r = S.get(current);
    if (e.target.id === "x-status") { S.setStatus(current, e.target.value); S.addNote(current, { by: me, text: "Status changed to " + e.target.value + ".", public: false }); }
    if (e.target.id === "x-dept") { S.update(current, { dept: e.target.value }); S.addNote(current, { by: me, text: "Routed to " + S.dept(e.target.value).name + ".", public: false }); }
    if (e.target.id === "x-who") { S.update(current, { assignee: e.target.value, status: r.status === "Open" && e.target.value ? "In progress" : r.status, responded: r.responded || new Date().toISOString() }); S.addNote(current, { by: me, text: e.target.value ? "Assigned to " + e.target.value + "." : "Unassigned.", public: false }); }
    open(current); renderList();
  });
  $("d-detail").addEventListener("click", function (e) {
    if (!current) return;
    var me = "311 agent A";
    if (e.target.id === "x-send" || e.target.id === "x-note") {
      var txt = $("x-reply").value.trim(); if (!txt) return;
      S.addNote(current, { by: me, text: txt, public: e.target.id === "x-send" });
      if (e.target.id === "x-send" && S.get(current).status === "Open") S.setStatus(current, "In progress");
      open(current); renderList();
    }
    var m = e.target.closest("[data-merge]");
    if (m) {
      var into = m.getAttribute("data-merge");
      S.update(current, { duplicateOf: into }); S.setStatus(current, "Closed");
      S.addNote(current, { by: me, text: "Merged with " + into + ", which was already reported. We'll update you there.", public: true });
      S.addNote(into, { by: me, text: current + " (another report of this) was merged in.", public: false });
      open(current); renderList();
    }
    var rt = e.target.closest("[data-retype]");
    if (rt) {
      var t = S.type(rt.getAttribute("data-retype"));
      S.update(current, { type: t.id, dept: t.dept });
      S.addNote(current, { by: me, text: "Type changed to " + t.label + " and routed to " + S.dept(t.dept).name + ".", public: false });
      open(current); renderList();
    }
  });

  $("d-reset").addEventListener("click", function () { S.reset(); current = null; $("d-detail").innerHTML = '<p class="d-empty">Demo reset. Pick a request to see it here.</p>'; renderList(); renderDay(); });

  // ---- Day 100 ---------------------------------------------------------------------------
  function weekly(rows, fn) {
    var start = S.launchAt(), weeks = Math.ceil((C.sample.launchDaysAgo + 1) / 7), out = [];
    for (var w = 0; w < weeks; w++) out.push([]);
    rows.forEach(function (r) { var w = Math.floor((new Date(r.submitted) - start) / (7 * S.DAY)); if (w >= 0 && w < weeks) out[w].push(r); });
    return out.map(function (g, i) { return { label: "Week " + (i + 1), v: fn(g) }; });
  }
  // Single-series column chart: thin bars, recessive axis, value labels only on the first and last bar, hover title on each bar.
  function bars(title, sub, data, fmtV, note) {
    var W = 520, H = 180, pad = { l: 8, r: 8, t: 22, b: 26 }, vals = data.map(function (d) { return d.v || 0; });
    var max = Math.max.apply(0, vals) || 1, n = data.length, bw = (W - pad.l - pad.r) / n;
    var svg = '<svg viewBox="0 0 ' + W + " " + H + '" class="m-svg" role="img" aria-label="' + esc(title) + ', by week">';
    svg += '<line x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + (H - pad.b) + '" y2="' + (H - pad.b) + '" class="m-axis"/>';
    data.forEach(function (d, i) {
      var v = d.v || 0, h = (H - pad.t - pad.b) * v / max, x = pad.l + i * bw + 1, y = H - pad.b - h, w = Math.max(2, bw - 3);
      var r = Math.min(4, w / 2, h);
      svg += '<g class="m-bar"><rect x="' + (pad.l + i * bw) + '" y="' + pad.t + '" width="' + bw + '" height="' + (H - pad.t - pad.b) + '" fill="transparent"/>' +
        (h > 0 ? '<path d="M' + x + "," + (H - pad.b) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (H - pad.b) + 'Z" class="m-fill"/>' : "") +
        "<title>" + esc(d.label + ": " + (d.v == null ? "no data" : fmtV(d.v))) + "</title></g>";
      if (i === 0 || i === n - 1) svg += '<text x="' + (x + w / 2) + '" y="' + (y - 6) + '" text-anchor="middle" class="m-val">' + esc(d.v == null ? "" : fmtV(d.v)) + "</text>";
    });
    svg += '<text x="' + pad.l + '" y="' + (H - 6) + '" class="m-tick">Week 1</text><text x="' + (W - pad.r) + '" y="' + (H - 6) + '" text-anchor="end" class="m-tick">Week ' + n + " (now)</text></svg>";
    var table = '<details class="m-tbl"><summary>Show as a table</summary><table class="dir"><tr><th>Week</th><th>' + esc(title) + "</th></tr>" + data.map(function (d) { return "<tr><td>" + esc(d.label) + "</td><td>" + esc(d.v == null ? "–" : fmtV(d.v)) + "</td></tr>"; }).join("") + "</table></details>";
    return '<figure class="m-chart"><figcaption><strong>' + esc(title) + "</strong><span>" + esc(sub) + "</span></figcaption>" + svg + (note ? '<p class="small">' + note + "</p>" : "") + table + "</figure>";
  }
  function renderDay() {
    var all = S.all().filter(function (r) { return !r.duplicateOf; }), now = new Date().toISOString();
    var resp = all.filter(function (r) { return r.responded; }).map(function (r) { return hrs(r.submitted, r.responded); });
    var closed = all.filter(function (r) { return r.closed; });
    var close = closed.map(function (r) { return hrs(r.submitted, r.closed); });
    var rated = all.filter(function (r) { return r.rating; });
    var avg = rated.length ? rated.reduce(function (s, r) { return s + r.rating; }, 0) / rated.length : null;
    var happy = rated.length ? Math.round(100 * rated.filter(function (r) { return r.rating >= 4; }).length / rated.length) : null;
    var wk = function (fn) { return weekly(all, fn); };
    var last4 = all.filter(function (r) { return hrs(r.submitted, now) < 28 * 24; }).length;
    var respW = wk(function (g) { return median(g.filter(function (r) { return r.responded; }).map(function (r) { return hrs(r.submitted, r.responded); })); });
    var closeW = wk(function (g) { return median(g.filter(function (r) { return r.closed; }).map(function (r) { return hrs(r.submitted, r.closed); })); });
    var csatW = wk(function (g) { var x = g.filter(function (r) { return r.rating; }); return x.length >= 3 ? Math.round(100 * x.filter(function (r) { return r.rating >= 4; }).length / x.length) : null; });
    function tile(k, v, d) { return '<div class="m-tile"><p class="m-k">' + k + '</p><p class="m-v">' + v + '</p><p class="m-d">' + d + "</p></div>"; }
    $("m-tiles").innerHTML =
      tile("Requests", all.length.toLocaleString(), last4 + " in the last 4 weeks") +
      tile("Time to first response", dur(median(resp)), "median · now " + dur(respW[respW.length - 1].v) + " (week 1: " + dur(respW[0].v) + ")") +
      tile("Time to close", dur(median(close)), "median · " + Math.round(100 * closed.filter(function (r) { return hrs(r.submitted, r.closed) <= S.type(r.type).targetHours; }).length / Math.max(1, closed.length)) + "% within target") +
      tile("Resident satisfaction", happy == null ? "–" : happy + "%", "rated 4 or 5 of 5 · average " + (avg ? avg.toFixed(1) : "–") + " from " + rated.length + " ratings");
    $("m-charts").innerHTML =
      bars("Requests per week", "Volume, all channels", wk(function (g) { return g.length; }), function (v) { return String(v); }) +
      bars("Time to first response", "Median hours, by week reported", respW, dur) +
      bars("Time to close", "Median, by week reported", closeW, dur, "Recent weeks only count requests already closed.") +
      bars("Satisfaction", "% of ratings that were 4 or 5", csatW, function (v) { return v + "%"; });
    function groupTable(el, keyFn, labelFn, keys) {
      var h = "<tr><th>" + (el === "m-types" ? "Type" : "Channel") + "</th><th>Requests</th><th>Open now</th><th>Median response</th><th>Median close</th><th>Within target</th><th>Satisfied</th></tr>";
      keys.forEach(function (k) {
        var g = all.filter(function (r) { return keyFn(r) === k; }); if (!g.length) return;
        var c = g.filter(function (r) { return r.closed; }), rt = g.filter(function (r) { return r.rating; });
        h += "<tr><td>" + esc(labelFn(k)) + "</td><td>" + g.length + "</td><td>" + g.filter(function (r) { return r.status !== "Closed"; }).length + "</td><td>" +
          dur(median(g.filter(function (r) { return r.responded; }).map(function (r) { return hrs(r.submitted, r.responded); }))) + "</td><td>" +
          dur(median(c.map(function (r) { return hrs(r.submitted, r.closed); }))) + "</td><td>" +
          (c.length ? Math.round(100 * c.filter(function (r) { return hrs(r.submitted, r.closed) <= S.type(r.type).targetHours; }).length / c.length) + "%" : "–") + "</td><td>" +
          (rt.length ? Math.round(100 * rt.filter(function (r) { return r.rating >= 4; }).length / rt.length) + "%" : "–") + "</td></tr>";
      });
      $(el).innerHTML = h;
    }
    groupTable("m-types", function (r) { return r.type; }, function (k) { return S.type(k).label; }, C.requestTypes.map(function (t) { return t.id; }));
    groupTable("m-depts", function (r) { return r.channel; }, function (k) { return k === "Ask" ? "Ask (chat)" : k; }, ["Phone", "Web", "Ask"]);
  }

  // ---- Tabs and hash ---------------------------------------------------------------------
  function tab(day) {
    $("tab-desk").setAttribute("aria-selected", !day); $("tab-day").setAttribute("aria-selected", !!day);
    $("d-desk").hidden = !!day; $("d-day").hidden = !day;
    if (day) renderDay();
  }
  $("tab-desk").addEventListener("click", function () { tab(false); history.replaceState(null, "", current ? "#" + current : location.pathname); });
  $("tab-day").addEventListener("click", function () { tab(true); history.replaceState(null, "", "#day-100"); });
  function route() {
    var h = decodeURIComponent(location.hash.slice(1));
    if (h === "day-100") { tab(true); return; }
    tab(false);
    if (h && S.get(h)) {
      var r = S.get(h);
      if (r.status === "Closed") $("f-status").value = "all";
      renderList(); open(h);
    }
  }
  window.addEventListener("hashchange", route);
  renderList();
  route();
  if (!current && !/day-100/.test(location.hash)) { var f = filtered()[0]; if (f && window.innerWidth >= 900) open(f.id); }
})();
