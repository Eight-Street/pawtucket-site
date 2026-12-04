/* 311 prototype: site search. Same brain as Ask and intake, so search, chat and reporting agree.
   A problem to fix gets a "Report it" shortcut; an approved answer shows on top. */
(function () {
  "use strict";
  var C = window.CITY311, S = window.Store311, B = window.Brain;
  var input = document.getElementById("s-q"), out = document.getElementById("s-out");
  if (!B || !input) return;
  var pre = S.pre(), esc = B.esc;
  var q = new URLSearchParams(location.search).get("q") || "";
  input.value = q;
  if (!q.trim()) { input.focus(); return; }
  document.title = q + " | Search | City of Pawtucket (prototype)";
  out.innerHTML = '<p class="small">Searching…</p>';
  B.load(pre).then(function () {
    var r = B.ask(q, { max: 10 }), h = "";
    if (r.safety === "911") h += '<div class="r-safety"><strong>If this is an emergency, call 911 now.</strong></div>';
    if (r.safety === "988") h += '<div class="r-safety"><strong>You\'re not alone. Call or text 988</strong>, any time, day or night.</div>';
    if (r.safety) { out.innerHTML = h; return; }
    var c = r.request;
    if (c && c.report && c.type.id !== "other") {
      h += '<div class="s-report"><span aria-hidden="true">' + c.type.icon + "</span><p><strong>Need to report a " + esc(c.type.short.toLowerCase()) + "?</strong> It goes straight to " + esc(S.dept(c.type.dept).name) + '.</p><a class="btn" href="' + pre +
        "city/report-a-problem/?type=" + c.type.id + "&d=" + encodeURIComponent(q) + '">Report it</a></div>';
    }
    var top = r.results[0];
    if (top && top.passage.answer && r.confident) {
      h += '<div class="s-answer"><p class="r-answer-h">Answer</p><p>' + B.html(B.text(top.passage)) + '</p><p class="small"><a href="' + esc(top.url) + '">' + esc(top.passage.title) + "</a> · " + esc(top.source.name) + "</p></div>";
    }
    var list = r.results.filter(function (x) { return !(x === top && top.passage.answer && r.confident); });
    h += '<p class="s-count">' + (r.results.length ? r.results.length + " result" + (r.results.length > 1 ? "s" : "") + " for <strong>" + esc(q) + "</strong>" : "No pages match <strong>" + esc(q) + "</strong>.") + "</p>";
    h += '<ol class="s-list">' + list.map(function (x) {
      return '<li><a href="' + esc(x.url) + '">' + esc(x.passage.title) + '</a><p>' + esc(B.trim(B.text(x.passage), 200)) + '</p><span class="small">' + esc(x.source.name) + (x.passage.url ? " · /" + esc(x.passage.url) : "") + "</span></li>";
    }).join("") + "</ol>";
    h += '<p class="s-more">Not finding it? <a href="' + pre + "ask/?q=" + encodeURIComponent(q) + '">Ask it as a question</a>, or call City Hall at <a href="tel:' + C.phoneTel + '">' + esc(C.phone) + "</a>.</p>";
    out.innerHTML = h;
  }).catch(function () { out.innerHTML = "<p>Search isn't available right now. Call City Hall at " + esc(C.phone) + ".</p>"; });
})();
