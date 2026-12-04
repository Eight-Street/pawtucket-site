#!/usr/bin/env python3
"""Build brain/index.json for the 311 prototype's brain (search, Ask, intake).

Reads this site's own pages and brain/answers.json (staff-approved answers). No network.
Each page becomes passages: the page intro, then one passage per section (h2).
Run from the repo root after editing pages:  python3 tools/build_brain.py
"""
import html, json, os, re, sys
from datetime import date
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP = {"desk", "ask", "search", "brain", "tools", ".git", "assets"}

class Page(HTMLParser):
    def __init__(self):
        super().__init__(); self.in_main = 0; self.skip = 0; self.title = ""; self.in_title = False
        self.cur = None; self.secs = []; self.head = ""; self.in_h = None; self.buf = []; self.links = []
    def handle_starttag(self, tag, a):
        a = dict(a)
        if tag == "title": self.in_title = True
        if tag == "main": self.in_main += 1
        if not self.in_main: return
        cls = a.get("class") or ""
        if self.skip:
            if tag == self._skiptag: self.depth += 1
            return
        if tag in ("script", "style", "form", "nav") or any(c in cls.split() for c in ("need-help", "crumbs", "thanks", "demo-note", "proto-311")):
            self.skip = 1; self._skiptag = tag; self.depth = 1; return
        if tag in ("h1", "h2"): self.flush(); self.in_h = tag; self.buf = []
        if tag in ("p", "li", "br", "h3", "div", "span", "td", "th", "tr", "a"): self.buf.append(" ")
    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
        if tag == "main": self.flush(); self.in_main -= 1
        if self.skip:
            if tag == self._skiptag:
                self.depth -= 1
                if not self.depth: self.skip = 0
            return
        if tag == self.in_h:
            t = re.sub(r"\s+", " ", "".join(self.buf)).strip()
            self.cur = {"h": t, "text": []}; self.in_h = None; self.buf = []
    def handle_data(self, d):
        if self.in_title: self.title += d
        if not self.in_main or self.skip: return
        if self.in_h: self.buf.append(d); return
        self.buf.append(d)
    def flush(self):
        t = re.sub(r"\s+", " ", "".join(self.buf)).strip(); self.buf = []
        if self.cur is None: self.cur = {"h": "", "text": []}
        if t: self.cur["text"].append(t)
        if self.cur["text"] or self.cur["h"]: self.secs.append(self.cur)
        self.cur = None

def pages():
    for d, dirs, files in os.walk(ROOT):
        dirs[:] = [x for x in dirs if x not in SKIP]
        if "index.html" in files: yield os.path.join(d, "index.html")

def main():
    out = []
    for f in sorted(pages()):
        rel = os.path.relpath(os.path.dirname(f), ROOT).replace(os.sep, "/")
        url = "" if rel == "." else rel + "/"
        p = Page(); p.feed(open(f, encoding="utf-8").read())
        title = html.unescape(p.title.split("|")[0].strip())
        h1 = ""
        for s in p.secs:
            text = " ".join(s["text"]).strip()
            if s["h"] and not h1 and not text: h1 = s["h"]; continue
            name = title if not s["h"] or s["h"] == title else title + ": " + s["h"]
            if len(text) < 40: continue
            out.append({"src": "site", "url": url, "title": name, "text": text[:1800], "home": url == ""})
    ans = json.load(open(os.path.join(ROOT, "brain", "answers.json"), encoding="utf-8"))
    for a in ans["answers"]:
        out.append({"src": "answers", "url": a.get("url", ""), "title": a["q"], "text": a["q"] + " " + a["a"] + " " + " ".join(a.get("also", [])), "answer": a["id"]})
    idx = {"built": date.today().isoformat(), "mode": "site", "passages": out}
    json.dump(idx, open(os.path.join(ROOT, "brain", "index.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
    print(len(out), "passages")

if __name__ == "__main__":
    main()
