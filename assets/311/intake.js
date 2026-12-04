/* 311 prototype: web intake (Report a problem) and "Check on a request".

   1. The resident picks a request type, or describes it in their own words and the brain picks one.
      A question the brain can answer (When is my trash day?) gets the answer before any ticket exists.
   2. They place the problem on the map (address search, their location, or a tap). The pin is
      checked against the city limits, and open requests of the same type nearby are offered as
      likely duplicates.
   3. The request is saved (in this browser only) with a reference number, routed to the
      department in CITY311.departments, and shows up in the service desk. */
(function () {
  "use strict";
  var C = window.CITY311, S = window.Store311, B = window.Brain, L = window.L;
  var form = document.getElementById("r-form");
  var pre = S.pre(), esc = S.esc;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var state = { type: null, lat: null, lng: null, inside: false, address: "", follow: null, brainType: null };

  if (B) B.load(pre).catch(function () {});

  // ---- Check on a request (aside) ------------------------------------------------------------
  function fmt(iso) { return iso ? new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }
  function statusHtml(r) {
    if (!r) return '<p class="r-miss">We couldn\'t find that reference number. Check the number, or call ' + esc(C.phone) + ".</p>";
    if (r.duplicateOf) { var o = S.get(r.duplicateOf); if (o) return '<p class="small">' + esc(r.id) + " was merged with " + esc(o.id) + ", which was reported first.</p>" + statusHtml(o); }
    var t = S.type(r.type), steps = ["Received", "In progress", "Closed"], at = r.status === "Closed" ? 2 : r.status === "In progress" ? 1 : 0;
    var notes = (r.notes || []).filter(function (n) { return n.public; });
    var h = '<div class="r-card"><p class="r-card-h">' + t.icon + " " + esc(t.label) + '</p><p class="small">' + esc(r.address || "") + "<br>Reported " + fmt(r.submitted) + " · " + esc(r.id) + "</p>" +
      '<ol class="r-steps">' + steps.map(function (s, i) { return '<li class="' + (i < at ? "done" : i === at ? "now" : "") + '">' + (s === "Closed" ? "Fixed" : s) + "</li>"; }).join("") + "</ol>" +
      '<p class="small">Handled by ' + esc(S.dept(r.dept).name) + "</p>";
    if (notes.length) h += '<ul class="r-notes">' + notes.map(function (n) { return "<li><span>" + fmt(n.at) + "</span>" + esc(n.text) + "</li>"; }).join("") + "</ul>";
    if (r.status === "Closed" && !r.rating) h += '<div class="r-rate" data-id="' + esc(r.id) + '"><p>How did we do?</p>' + [1, 2, 3, 4, 5].map(function (n) { return '<button type="button" data-r="' + n + '" aria-label="' + n + ' out of 5">' + n + "</button>"; }).join("") + "</div>";
    else if (r.rating) h += '<p class="small">You rated this ' + r.rating + " out of 5. Thank you.</p>";
    return h + "</div>";
  }
  var check = $("r-check");
  if (check) {
    check.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = $("r-ref").value.trim().toUpperCase();
      if (/^\d+$/.test(v)) v = C.refPrefix + "-" + v;
      $("r-status").innerHTML = v ? statusHtml(S.get(v)) : "";
    });
    $("r-status").addEventListener("click", function (e) {
      var b = e.target.closest(".r-rate button"); if (!b) return;
      var id = b.closest(".r-rate").getAttribute("data-id");
      S.update(id, { rating: +b.getAttribute("data-r") });
      $("r-status").innerHTML = statusHtml(S.get(id));
    });
    if (params.get("ref")) { $("r-ref").value = params.get("ref"); check.dispatchEvent(new Event("submit")); }
  }
  if (!form) return;

  // ---- Step 1: what ----------------------------------------------------------------------
  var types = $("r-types");
  types.innerHTML = C.requestTypes.map(function (t) {
    return '<label class="r-type"><input type="radio" name="r-type" value="' + t.id + '"><span class="r-ico" aria-hidden="true">' + t.icon + "</span><span>" + esc(t.label) + "</span></label>";
  }).join("");
  function setType(id, fromBrain) {
    var t = S.type(id);
    state.type = t;
    var el = form.querySelector('input[name="r-type"][value="' + id + '"]'); if (el) el.checked = true;
    $("r-hint").textContent = t.hint || "";
    if (!fromBrain) state.brainType = null;
    dupCheck();
  }
  types.addEventListener("change", function (e) { if (e.target.name === "r-type") setType(e.target.value); });

  var words = $("r-words"), brainBox = $("r-brain"), timer = null;
  function think() {
    var text = words.value.trim();
    if (!$("r-desc").value || $("r-desc")._auto) { $("r-desc").value = text; $("r-desc")._auto = true; }
    if (text.length < 6 || !B) { brainBox.hidden = true; return; }
    B.load(pre).then(function () {
      var r = B.ask(text, { max: 3 }), h = "";
      if (r.safety === "911") h = '<p class="r-safety"><strong>If this is an emergency, call 911 now.</strong> For a gas leak or downed wires, call 911 and stay away.</p>';
      else if (r.safety === "988") h = '<p class="r-safety"><strong>You\'re not alone. Call or text 988</strong>, any time, day or night.</p>';
      else {
        var c = r.request;
        if (c && c.type.id !== "other") {
          if (!state.type || state.brainType) { setType(c.type.id, true); state.brainType = c.type.id; }
          h += '<p><span class="r-tag">Brain</span> Sounds like <strong>' + esc(c.type.label.toLowerCase()) + "</strong>. " +
            (state.type && state.type.id === c.type.id ? "We picked it above. Change it if that's not right." : "") + " It goes to " + esc(S.dept(c.type.dept).name) + ".</p>";
        }
        var top = r.results[0];
        if (top && r.confident && top.passage.answer && !(c && c.report)) {
          h += '<div class="r-answer"><p class="r-answer-h">This might answer it right away</p><p>' + B.html(B.text(top.passage)) + '</p><p class="small"><a href="' + esc(top.url) + '">' + esc(top.passage.title) + "</a> · " + esc(top.source.name) + "</p></div>";
        }
      }
      brainBox.innerHTML = h; brainBox.hidden = !h;
    });
  }
  words.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(think, 350); });
  $("r-desc").addEventListener("input", function () { this._auto = false; });

  // ---- Step 2: where ---------------------------------------------------------------------
  var map = null, pin = null, where = $("r-where");
  if (L) {
    map = L.map("r-map", { scrollWheelZoom: false }).setView(C.map.center, C.map.zoom);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
    var ring = (window.CITY311_BOUNDARY || {}).ring || [];
    if (ring.length) {
      var poly = L.polygon(ring.map(function (p) { return [p[1], p[0]]; }), { color: "#16283e", weight: 2, fillColor: "#38b656", fillOpacity: 0.08 }).addTo(map);
      map.fitBounds(poly.getBounds(), { padding: [8, 8] });
    }
    map.on("click", function (e) { place(e.latlng.lat, e.latlng.lng, ""); reverse(e.latlng.lat, e.latlng.lng); });
  } else {
    $("r-map").innerHTML = '<p class="r-nomap">The map couldn\'t load. Type an address above.</p>';
  }
  function place(lat, lng, label) {
    state.lat = lat; state.lng = lng; state.inside = S.inside(lat, lng); state.follow = null;
    if (label) { state.address = label; $("r-addr").value = label; }
    else if (!$("r-addr").value) state.address = "Pin at " + lat.toFixed(5) + ", " + lng.toFixed(5);
    else state.address = $("r-addr").value;
    if (map) {
      if (!pin) pin = L.marker([lat, lng], { draggable: true }).addTo(map).on("dragend", function () { var p = pin.getLatLng(); place(p.lat, p.lng, ""); reverse(p.lat, p.lng); });
      else pin.setLatLng([lat, lng]);
      if (map.getZoom() < 16) map.setView([lat, lng], 16);
    }
    where.className = "r-where " + (state.inside ? "ok" : "bad");
    where.innerHTML = state.inside ? "✓ Inside " + esc(C.city) + " city limits." :
      "That spot is outside " + esc(C.city) + ". " + esc(C.city) + " 311 can only send crews inside the city. For somewhere else, contact that city or town.";
    dupCheck();
  }
  // Address lookup through OpenStreetMap's Nominatim, limited to the city's area. Best effort: the map always works.
  function bbox() {
    var r = (window.CITY311_BOUNDARY || {}).ring || [], xs = r.map(function (p) { return p[0]; }), ys = r.map(function (p) { return p[1]; });
    return [Math.min.apply(0, xs), Math.max.apply(0, ys), Math.max.apply(0, xs), Math.min.apply(0, ys)].join(",");
  }
  function find() {
    var q = $("r-addr").value.trim(); if (!q) return;
    where.className = "r-where"; where.textContent = "Looking that up…";
    fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&bounded=1&viewbox=" + bbox() + "&q=" + encodeURIComponent(q + ", " + C.city + ", " + C.state))
      .then(function (r) { return r.json(); })
      .then(function (a) {
        if (!a.length) { where.className = "r-where bad"; where.textContent = "We couldn't find that address in " + C.city + ". Try the nearest intersection, or tap the map."; return; }
        place(+a[0].lat, +a[0].lon, q);
      }).catch(function () { where.className = "r-where bad"; where.textContent = "Address lookup isn't available right now. Tap the map instead."; });
  }
  function reverse(lat, lng) {
    fetch("https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&lat=" + lat + "&lon=" + lng)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var a = j && j.address; if (!a || state.lat !== lat) return;
        var line = [a.house_number, a.road].filter(Boolean).join(" ");
        if (line) { state.address = line; $("r-addr").value = line; }
      }).catch(function () {});
  }
  $("r-find").addEventListener("click", find);
  $("r-addr").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); find(); } });
  $("r-here").addEventListener("click", function () {
    if (!navigator.geolocation) return;
    where.className = "r-where"; where.textContent = "Finding you…";
    navigator.geolocation.getCurrentPosition(function (p) { place(p.coords.latitude, p.coords.longitude, ""); reverse(p.coords.latitude, p.coords.longitude); },
      function () { where.className = "r-where bad"; where.textContent = "We couldn't get your location. Type an address or tap the map."; });
  });

  // Likely duplicates: an open request of the same type within CITY311.duplicateMeters.
  var dup = $("r-dup");
  function ago(iso) { var d = Math.round((Date.now() - new Date(iso)) / S.DAY); return d < 1 ? "today" : d === 1 ? "yesterday" : d + " days ago"; }
  function dupCheck() {
    if (!state.type || state.lat == null || !state.inside || state.type.id === "other") { dup.hidden = true; return; }
    var near = S.nearbyOpen(state.type.id, state.lat, state.lng)[0];
    if (!near) { dup.hidden = true; return; }
    var r = near.r;
    dup.hidden = false;
    dup.innerHTML = '<p><span class="r-tag">Brain</span> <strong>This may already be reported.</strong> ' + esc(S.type(r.type).label) + " about " + near.m + " m away, at " + esc(r.address) +
      ", reported " + ago(r.submitted) + " (" + esc(r.id) + ", " + esc(r.status.toLowerCase()) + ").</p>" +
      '<div class="r-dup-go"><button type="button" class="btn" data-follow="' + esc(r.id) + '">That\'s it. Add my report to it</button><button type="button" class="btn ghost" data-new="1">It\'s a different problem</button></div>';
  }
  dup.addEventListener("click", function (e) {
    var f = e.target.closest("[data-follow]"), n = e.target.closest("[data-new]");
    if (f) { state.follow = f.getAttribute("data-follow"); dup.innerHTML = "<p>Got it. When you send, your report will be added to " + esc(state.follow) + " and you'll get its updates.</p>"; }
    if (n) { state.follow = null; dup.hidden = true; }
  });

  // ---- Send ------------------------------------------------------------------------------
  var err = $("r-err");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = !state.type ? "Choose what's wrong, or describe it in step 1." :
      state.lat == null ? "Show us where it is: type an address or tap the map." :
      !state.inside ? "That location is outside " + C.city + ". Move the pin inside the city limits." : "";
    err.hidden = !msg; err.textContent = msg;
    if (msg) return;
    var desc = $("r-desc").value.trim() || words.value.trim(), name = $("r-name").value.trim(), contact = $("r-contact").value.trim();
    var r;
    if (state.follow) {
      r = S.addNote(state.follow, { by: "Resident", text: "Another resident reported this too" + (desc ? ": " + desc : "."), public: false });
    } else {
      r = S.add({ type: state.type.id, dept: state.type.dept, channel: "Web", address: state.address, lat: +state.lat.toFixed(5), lng: +state.lng.toFixed(5),
        desc: desc, name: name || "Anonymous", contact: contact, assignee: "", brain: state.brainType ? "Type suggested by the brain" : "",
        photo: $("r-photo").files[0] ? $("r-photo").files[0].name : "" });
    }
    var t = S.type(r.type), hrs = t.targetHours, goal = hrs <= 24 ? "1 business day" : Math.round(hrs / 24) + " business days";
    form.hidden = true;
    var done = $("r-done");
    done.hidden = false;
    done.innerHTML = '<div class="thanks"><h2>Thanks. We\'ve got it.</h2>' +
      '<p class="r-ref">Your reference number is <strong>' + esc(r.id) + "</strong></p>" +
      (state.follow ? "<p>Your report was added to the one already open here, so the crew sees both and you'll get the same updates.</p>" :
        "<p>It's gone to <strong>" + esc(S.dept(r.dept).name) + "</strong>. Most " + esc(t.short.toLowerCase()) + " requests are handled within " + goal + ".</p>") +
      '<ol class="r-next"><li><strong>Now:</strong> the 311 team checks it and confirms the right crew.</li><li><strong>Next:</strong> you\'ll see an update when a crew is on it' + (contact ? ", and we'll send it to " + esc(contact) : "") + ".</li><li><strong>Done:</strong> we tell you when it's fixed and ask how we did.</li></ol>" +
      '<p><a class="go-link" href="./?ref=' + encodeURIComponent(r.id) + '#check">Check on it any time</a></p>' +
      '<p class="demo-note">311 demo: <a href="' + pre + "desk/#" + encodeURIComponent(r.id) + '">see this request in the staff service desk</a>. It\'s saved only in this browser.</p></div>';
    done.focus();
    done.scrollIntoView({ block: "start", behavior: "smooth" });
  });

  // Arriving from Ask or search: ?type=pothole&d=words
  if (params.get("type")) setType(params.get("type"));
  if (params.get("d")) { words.value = params.get("d"); think(); }
})();
