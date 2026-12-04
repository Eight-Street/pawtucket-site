/* 311 prototype: Ask, a conversational front door on the brain.

   Ported from the governor-site /ask/ page, Layer A only: the brain finds passages from this
   site and the approved answers, and the page writes the answer from them, with sources.
   No AI model and no network. Emergencies (911) and crisis (988) are answered first and never
   searched. If the question sounds like a problem to fix, Ask offers to file it as a 311 request.
   "Talk to a person" creates a 311 request (channel: Ask) with the chat attached. */
(function () {
  "use strict";
  var C = window.CITY311, S = window.Store311, B = window.Brain;
  var log = document.getElementById("chat-log"), form = document.getElementById("chat-form");
  if (!B || !form) return;
  var q = document.getElementById("chat-q"), empty = document.getElementById("chat-empty"), send = form.querySelector(".chat-send");
  var pre = S.pre(), esc = B.esc, history = [], busy = false;
  B.load(pre).catch(function () {});

  function row(who) {
    if (empty) { empty.remove(); empty = null; }
    var d = document.createElement("div");
    d.className = "msg msg-" + who;
    d.innerHTML = (who === "bot" ? '<img class="msg-ava" src="' + pre + 'assets/logo-icon.svg" alt="" width="28" height="28">' : "") + '<div class="msg-body"></div>';
    log.appendChild(d);
    return d;
  }
  function scrollDown() { var last = log.lastElementChild; if (last) last.scrollIntoView({ block: "end", behavior: "smooth" }); }

  // Text with [n] citations and phone numbers into HTML.
  function render(text, cites) {
    var h = B.html(text).replace(/\[(\d+)\]/g, function (m, n) {
      var c = cites[n - 1]; return c ? '<a class="cite" href="' + esc(c.url) + '" title="' + esc(c.passage.title) + '">' + n + "</a>" : m;
    });
    var out = "", list = false;
    h.split(/\n/).forEach(function (line) {
      if (/^- /.test(line)) { if (!list) { out += "<ul>"; list = true; } out += "<li>" + line.slice(2) + "</li>"; return; }
      if (list) { out += "</ul>"; list = false; }
      if (line.trim()) out += "<p>" + line + "</p>";
    });
    return out + (list ? "</ul>" : "");
  }
  function sources(cites) {
    if (!cites.length) return "";
    return '<details class="msg-src"><summary>Sources (' + cites.length + ")</summary><ol>" + cites.map(function (c) {
      return '<li><a href="' + esc(c.url) + '">' + esc(c.passage.title) + '</a> <span class="small">' + esc(c.source.name) + "</span></li>";
    }).join("") + "</ol></details>";
  }

  // Layer A: the answer is written from the passages, without a model.
  function answer(r) {
    if (!r.results.length) return { text: "I don't have anything on that in the City's pages yet. A person on the 311 team can help: call " + C.phone + ", " + C.hours.label + ", or use Talk to a person below.", cites: [] };
    var top = r.results[0], cites = r.results.slice(0, 3);
    if (r.confident) {
      var others = cites.slice(1).map(function (x, i) { return "- " + x.passage.title + " [" + (i + 2) + "]"; });
      return { cites: cites, text: (top.passage.answer ? "Here's what the 311 team says:" : "From the " + top.passage.title.split(":")[0] + " page:") + "\n" +
        B.trim(B.text(top.passage), 480) + " [1]" + (others.length ? "\nAlso worth a look:\n" + others.join("\n") : "") };
    }
    return { cites: cites, text: "I'm not sure I have the right answer. These are the closest matches on the City's pages:\n" +
      cites.map(function (x, i) { return "- " + x.passage.title + " [" + (i + 1) + "]"; }).join("\n") +
      "\nIf none of these fit, use Talk to a person and someone on the 311 team will look into it." };
  }
  function typeOut(text, onChunk, done) {
    var i = 0;
    (function tick() { var n = Math.min(text.length, i + 14); onChunk(text.slice(i, n)); i = n; if (i < text.length) setTimeout(tick, 16); else done(); })();
  }

  function ask(text) {
    text = text.trim();
    if (!text || busy) return;
    busy = true; send.disabled = true; q.value = ""; grow();
    row("user").querySelector(".msg-body").innerHTML = "<p>" + esc(text) + "</p>";
    var bot = row("bot"), body = bot.querySelector(".msg-body");
    body.innerHTML = '<p class="thinking"><span></span><span></span><span></span><span class="sr-only">Thinking</span></p>';
    scrollDown();
    B.load(pre).then(function () {
      var r = B.ask(text, { max: 5 });
      if (r.safety) {
        body.innerHTML = r.safety === "911" ? '<div class="r-safety"><strong>If this is an emergency, call 911 now.</strong> This assistant can\'t help with emergencies. For a gas leak or downed wires, call 911 and stay away.</div>'
          : '<div class="r-safety"><strong>You\'re not alone. Call or text 988</strong>, the Suicide and Crisis Lifeline, any time, day or night. If you\'re in danger right now, call 911.</div>';
        history.push({ q: text, a: "(safety message)" }); busy = false; send.disabled = false; scrollDown(); return;
      }
      var a = answer(r), acc = "", box = null;
      // A problem to fix: offer to file it with 311, prefilled.
      var report = r.request && r.request.report && r.request.type.id !== "other" ? r.request.type : null;
      setTimeout(function () {
        body.innerHTML = '<div class="answer"></div>'; box = body.firstChild;
        if (report) a = { cites: r.confident ? a.cites.slice(0, 1) : [], text: "That sounds like a " + report.label.toLowerCase() + ". You can report it with " + C.program + " right now: drop a pin on the map and it goes straight to " + S.dept(report.dept).name + ". You'll get a reference number to check on it." };
        typeOut(a.text, function (s) { acc += s; box.innerHTML = render(acc, a.cites); }, function () {
          var acts = '<div class="msg-actions">' +
            (report ? '<a class="btn" href="' + pre + "city/report-a-problem/?type=" + report.id + "&d=" + encodeURIComponent(text) + '">Report it now</a>' : "") +
            '<button type="button" class="btn ghost act-person">Talk to a person</button></div>';
          body.insertAdjacentHTML("beforeend", sources(a.cites) + acts +
            (history.length === 0 ? '<div class="survey" role="group" aria-label="Was this helpful?"><span>Was this helpful?</span><button type="button" data-r="Yes">Yes</button><button type="button" data-r="No">No</button></div>' : ""));
          history.push({ q: text, a: a.text.replace(/\s*\[\d+\]/g, "") });
          busy = false; send.disabled = false; scrollDown();
        });
      }, 300);
    }).catch(function () {
      body.innerHTML = "<p>Sorry, I couldn't load the City's pages. Please call " + esc(C.phone) + ".</p>";
      busy = false; send.disabled = false;
    });
  }

  function grow() { q.style.height = "auto"; q.style.height = Math.min(q.scrollHeight, 180) + "px"; }
  q.addEventListener("input", grow);
  q.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(q.value); } });
  form.addEventListener("submit", function (e) { e.preventDefault(); ask(q.value); });
  log.addEventListener("click", function (e) {
    var s = e.target.closest(".starter"); if (s) ask(s.getAttribute("data-q"));
    var v = e.target.closest(".survey button");
    if (v) { var box = v.closest(".survey"); box.innerHTML = "<span>Thanks. " + (v.getAttribute("data-r") === "No" ? "Sorry about that. Talk to a person and we'll make it right." : "Glad it helped.") + "</span>"; }
    if (e.target.closest(".act-person")) openPerson();
  });

  // Talk to a person
  var person = document.getElementById("person"), pform = document.getElementById("person-form"), pdone = document.getElementById("person-done");
  function openPerson() { person.hidden = false; person.scrollIntoView({ block: "start", behavior: "smooth" }); pform.querySelector("input").focus(); }
  person.querySelector(".person-x").addEventListener("click", function () { person.hidden = true; q.focus(); });
  pform.addEventListener("submit", function (e) {
    e.preventDefault();
    var f = pform.elements, miss = [f.name, f.contact].filter(function (x) { return !x.value.trim(); });
    pform.querySelectorAll(".invalid").forEach(function (x) { x.classList.remove("invalid"); });
    if (miss.length) { miss.forEach(function (x) { x.classList.add("invalid"); }); miss[0].focus(); return; }
    var chat = history.map(function (h) { return "Q: " + h.q + "\nA: " + h.a; }).join("\n\n");
    var first = history.length ? history[0].q : f.msg.value.trim();
    var c = first && B.classify(first);
    var r = S.add({ type: c ? c.type.id : "other", dept: c ? c.type.dept : "311", channel: "Ask", address: "", lat: null, lng: null,
      desc: (f.msg.value.trim() ? f.msg.value.trim() + "\n\n" : "") + (chat ? "From the Ask chat:\n" + chat : ""), name: f.name.value.trim(), contact: f.contact.value.trim(), assignee: "" });
    pform.hidden = true; pdone.hidden = false;
    pdone.innerHTML = "<p><strong>Thanks, " + esc(f.name.value.trim().split(" ")[0]) + ".</strong> Your message is with the 311 team, reference <strong>" + esc(r.id) + "</strong>. " +
      (S.isOpenNow() ? "Someone will get back to you today." : "We'll get back to you on the next business day.") + "</p>" +
      '<p class="demo-note">311 demo: <a href="' + pre + "desk/#" + esc(r.id) + '">see it in the service desk</a>. Saved only in this browser.</p>';
  });

  var p = new URLSearchParams(location.search).get("q");
  if (p) ask(p); else q.focus({ preventScroll: true });
})();
