/* 311 prototype: the brain (browser-only, no AI model).

   Ported from the governor-site concierge prototype and rebuilt for a city. It searches
   brain/index.json (this site's own pages plus approved answers, built by tools/build_brain.py)
   with BM25, entirely in the browser. Nothing leaves the page. Every result carries its source.

   Brain.load(pre)          -> Promise
   Brain.ask(q, opts)       -> {safety, results, confident, request}
   Brain.classify(text)     -> {type, score} : which 311 request type this sounds like, if any
   Brain.esc(s)
*/
(function () {
  "use strict";
  var C = window.CITY311;

  var STOP = ("a an and are as at be but by can do does for from get got have help how i if in is it its me my need " +
    "of on or our please so that the their them there this to us want was we what when where which who why will " +
    "with you your im ive dont cant would could should about any also am just like know tell find " +
    "city pawtucket").split(" ");
  var stop = {};
  STOP.forEach(function (w) { stop[w] = 1; });

  // Everyday words mapped to the words City pages use.
  var SYN = {
    "garbage": ["trash"], "rubbish": ["trash"], "trash": ["recycling", "pickup", "collection"], "bin": ["barrel"], "barrel": ["trash"],
    "recycle": ["recycling"], "pickup": ["collection", "trash"], "couch": ["bulky", "furniture"], "sofa": ["bulky", "furniture"],
    "mattress": ["bulky", "mattresses"], "fridge": ["refrigerator", "bulky"], "furniture": ["bulky"],
    "pothole": ["street", "road", "public", "works", "report"], "potholes": ["pothole"], "road": ["street"],
    "streetlight": ["light", "street", "report"], "lamp": ["light"], "snow": ["storm", "parking", "ban"], "plow": ["snow", "plowing"],
    "tow": ["towed", "parking", "ban"], "towed": ["parking", "ban"], "sweeping": ["street", "cleaning"], "sweeper": ["sweeping"],
    "taxes": ["tax"], "excise": ["vehicle", "tax"], "car": ["vehicle", "motor"], "bill": ["pay", "payment"], "water": ["pwsb", "water"],
    "birth": ["vital", "records", "certificate"], "certificate": ["records", "vital"], "marriage": ["license", "vital"],
    "dog": ["license", "dog"], "vote": ["voting", "elections", "canvassing"], "voting": ["elections", "canvassing"],
    "job": ["jobs", "employment", "human", "resources"], "jobs": ["employment", "human", "resources"], "hiring": ["jobs"],
    "permit": ["permits", "building", "zoning"], "zoning": ["zoning", "planning"], "park": ["parks", "recreation"],
    "senior": ["senior", "center", "older"], "elderly": ["senior"], "veteran": ["veterans"], "vet": ["veterans"],
    "fire": ["fire", "department"], "police": ["police"], "mayor": ["mayor", "office"], "council": ["city", "council", "clerk"],
    "status": ["reference", "check", "request"], "human": ["person", "call", "contact"], "person": ["contact", "call"],
    "phone": ["call", "contact"], "graffiti": ["graffiti", "hotline"], "sewer": ["sewer", "emergencies"], "flood": ["sewer", "storm", "drain"]
  };
  var PHRASES = [
    [/\btrash day\b|\bpick ?up day\b|\bgarbage day\b/g, "collection day trash pickup schedule"],
    [/\bstreet ?lights?\b|\blights? (is |are )?out\b/g, "streetlight light out"],
    [/\bparking ban\b|\bsnow ban\b|\bsnow emergency\b/g, "snow parking ban"],
    [/\bbulky (item|waste|pickup)s?\b|\bheavy trash\b/g, "bulky pickup furniture appliances"],
    [/\bcar tax\b|\bmotor vehicle tax\b/g, "motor vehicle tax pay"],
    [/\bproperty tax\b|\breal estate tax\b/g, "real estate tax pay"],
    [/\b(case|reference|tracking) (number|#)\b/g, "reference number check request status"],
    [/\bcity hall\b/g, "city hall contact"]
  ];
  function rewrite(q) {
    var s = " " + q.toLowerCase().replace(/[’']/g, "") + " ";
    PHRASES.forEach(function (p) { s = s.replace(p[0], p[1]); });
    return s;
  }
  function stem(w) {
    if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y";
    if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function words(s) { return (s || "").toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(function (w) { return w && !stop[w]; }); }
  function tokens(s) { return words(s).map(stem); }

  var B = { ready: false, passages: [], built: "", answers: {} };
  B.sources = {
    site: { id: "site", name: C.fullName + " website" },
    answers: { id: "answers", name: C.program + " approved answers" }
  };
  var df = {}, avgdl = 0, N = 0;

  function prepare(index) {
    B.passages = index.passages; B.built = index.built;
    var total = 0;
    B.passages.forEach(function (p) {
      var t = tokens(p.title + " " + p.title + " " + p.text), tf = {};
      t.forEach(function (w) { tf[w] = (tf[w] || 0) + 1; });
      p._tf = tf; p._len = t.length; total += t.length;
      Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
    });
    N = B.passages.length; avgdl = total / Math.max(N, 1);
    B.ready = true;
  }

  B.load = function (pre) {
    if (B._loading) return B._loading;
    B.pre = pre || "";
    var get = function (u) { return fetch(B.pre + u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); };
    B._loading = Promise.all([get("brain/index.json"), get("brain/answers.json")]).then(function (a) {
      prepare(a[0]);
      (a[1].answers || []).forEach(function (x) { B.answers[x.id] = x; });
      return B;
    });
    return B._loading;
  };

  // Safety first: these never go to search.
  var EMERGENCY = /\b(911|this is an emergency|medical emergency|on fire|house fire|bleeding|overdos\w*|not breathing|heart attack|having a stroke|someone is (hurt|hurting)|in danger|shooting|gas leak|smell gas|downed (power )?lines?|wires? down)\b/i;
  var CRISIS = /\b(suicid\w*|kill myself|end my life|hurt myself|self[- ]harm|want to die|988)\b/i;
  B.safety = function (q) { return CRISIS.test(q) ? "988" : EMERGENCY.test(q) ? "911" : null; };

  // Which request type does this sound like? Counts the type's words in the text.
  // "Report"-style wording (out, broken, missed, there's a...) makes it a request, not a question.
  B.classify = function (text) {
    var t = " " + words(rewrite(text)).join(" ") + " ", best = null;
    C.requestTypes.forEach(function (rt) {
      var s = 0;
      rt.words.forEach(function (w) { if (t.indexOf(" " + w + " ") >= 0) s += w.length > 5 ? 2 : 1; });
      if (s && (!best || s > best.score)) best = { type: rt, score: s };
    });
    if (!best || best.score < 2) return null;
    best.report = /\b(there'?s|there is|broken|out|missed|skipped|didn'?t|wasn'?t|not picked|huge|big|deep|report|fix|flicker\w*|dark)\b/i.test(text);
    return best;
  };

  B.ask = function (q, opts) {
    opts = opts || {};
    var out = { q: q, safety: B.safety(q), results: [], confident: false, request: null };
    if (out.safety || !B.ready) return out;
    out.request = B.classify(q);
    var qr = rewrite(q), qt = tokens(q), extra = [];
    tokens(qr).forEach(function (w) { if (qt.indexOf(w) < 0 && extra.indexOf(w) < 0) extra.push(w); });
    words(qr).forEach(function (w) { (SYN[w] || []).forEach(function (s) { extra.push(stem(s)); }); });
    var k1 = 1.4, b = 0.7;
    var scored = B.passages.map(function (p) {
      var s = 0;
      function term(w, weight) {
        var f = p._tf[w];
        if (!f) return;
        var idf = Math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5));
        s += weight * idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * p._len / avgdl));
      }
      qt.forEach(function (w) { term(w, 1); });
      extra.forEach(function (w) { if (qt.indexOf(w) < 0) term(w, 0.5); });
      if (p.answer) s *= 1.6;
      if (p.home) s *= 0.5;
      return { p: p, s: s };
    }).filter(function (x) { return x.s > 0; }).sort(function (a, c) { return c.s - a.s; });
    var perUrl = {}, res = [];
    for (var i = 0; i < scored.length && res.length < (opts.max || 5); i++) {
      var p = scored[i].p, u = p.url + "|" + p.title.split(":")[0];
      if (perUrl[u]) continue;
      perUrl[u] = 1;
      res.push({ passage: p, source: B.sources[p.src] || { id: p.src, name: p.src }, score: Math.round(scored[i].s * 10) / 10,
        url: (B.pre || "") + p.url });
    }
    out.results = res;
    if (res.length) {
      var top = res[0].passage, hit = qt.filter(function (w) { return top._tf[w]; }).length;
      out.confident = res[0].score >= 3 && hit >= Math.max(1, Math.ceil(qt.length * 0.5));
    }
    return out;
  };

  B.text = function (p) { return p.answer && B.answers[p.answer] ? B.answers[p.answer].a : p.text; };
  B.esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  B.trim = function (t, n) { t = String(t || "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t; var c = t.slice(0, n), k = c.lastIndexOf(". "); return (k > n * 0.5 ? c.slice(0, k + 1) : c.replace(/\s+\S*$/, "") + "…"); };
  // Plain text to safe HTML with phone numbers linked.
  B.html = function (t) {
    return B.esc(t).replace(/\(?(\d{3})\)?[ -.](\d{3})-(\d{4})/g, function (m, a, b, c) { return '<a href="tel:+1' + a + b + c + '">' + m + "</a>"; });
  };

  window.Brain = B;
})();
