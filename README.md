# pawtucket-site

A clickable prototype of a rebooted pawtucketri.gov for Mayor-elect Adam Greenman's website working group.

**This is a prototype for review. It is not an official City of Pawtucket website.**

## What it shows

The *feel* of Phase 1: a reskin of the current site built around hospitality. Residents get concierge-style routing ("What brings you here today?"), shortcuts to the tasks people actually come for, and a clear path to a real person. Apart from the 311 demo layer (below), there is no new functionality. Every link goes to an existing page on the current pawtucketri.gov or one of its vendor portals.

## Pages

- `index.html`: Home
- `help/`: every service, grouped by task, with an "I'm looking for…" filter
- `departments/`: departments A to Z, with a filter
- `meet-the-mayor/`: a draft bio adapted from deliverforpawtucket.com
- `get-involved/`, `news/`: thin pages that link out to the current site

## Placeholders

- Logo, colors and heading type follow Johnny Lopes's logo rework (`Pawtucket_Logo_ReWork_V1`, Dec 2). The SVGs in `assets/logo-*.svg` were traced from his PDF; swap in his own SVG exports when he has them
- The portrait is a placeholder
- The welcome note and bio are drafts for the Mayor-elect's review
- "Translate this page" opens the page through Google Translate

## Tech

Plain static HTML/CSS/JS, served by GitHub Pages from `main`. There is no build step. Edit the HTML files directly.

The site sets `noindex, nofollow` so search engines don't index it.

## Rebuilt City pages (Nov 20)

- `city/<slug>/`: 24 City pages rebuilt on the new layout, with content condensed from the current pawtucketri.gov. Deeper sub-pages (for example, birth certificates) still link to the current site.
- `share-an-idea/`, `city/contact/`: demo forms. They validate and show a thank-you, but nothing is sent or stored.
- `news/`: the five most recent City posts, each with its own article page.

## 311 demo layer (Dec 2026)

A working demo of what Pawtucket 311 could look like: web intake, a staff service desk, a "brain" that sorts and routes requests, site search, a conversational Ask page, and a Day 100 metrics view. It's ported from the concierge prototype built for governor-site, rebuilt for a city. It's a demo of the 311 *service*, not a proposal for the website platform: the same pieces could sit behind any CMS, including WordPress.

**Everything is sample data. Nothing is sent anywhere.** Reports, replies and status changes are saved only in the visitor's own browser (localStorage). "Reset demo" on the desk clears them.

| Piece | Where | What it does |
|---|---|---|
| Web intake | `city/report-a-problem/` | Pick a request type, or describe it and the brain picks one. Drop a pin, or search an address. The pin is checked against city limits, and nearby open requests of the same type are offered as duplicates. Gives a reference number. "Check on a request" shows status and updates, and asks for a rating when it's closed. |
| Service desk | `desk/` | The staff queue: filter, assign, change status, re-route, merge duplicates, send updates to the resident (drafted by the brain) or leave internal notes. |
| Day 100 | `desk/#day-100` | Volume, time to first response, time to close, satisfaction, by week, type and channel. |
| Brain | `assets/311/brain.js`, `brain/` | Search over this site's pages and approved answers (`brain/answers.json`), all in the browser, with no AI model. It also classifies requests, routes them and catches emergencies (911) and crisis (988) first. |
| Search | `search/` | Site search on the brain. A problem gets a "Report it" shortcut. |
| Ask | `ask/` | Chat on the brain. Every answer shows its source. "Talk to a person" opens a 311 request with the chat attached. |

**Reuse for another city:** change `assets/311/config.js` (name, phone, hours, departments, request types, duplicate distance) and `assets/311/boundary.js` (city limits; Pawtucket's is from the Census TIGER/Line place file). Nothing else names the city.

**Placeholders:** the three request types (potholes, missed trash, streetlights) stand in until the City confirms which requests drive the most volume. Sample request locations are real street names with made-up block numbers.

**After editing pages,** rebuild the brain's index: `python3 tools/build_brain.py`.

**Outside services:** map tiles and address lookup come from OpenStreetMap (tiles and Nominatim), which are fine for a demo but need a proper provider for production. Leaflet is vendored in `assets/vendor/leaflet/` (BSD-2).

**Not yet:** AI-written answers (would need a small server holding an API key), a real phone line, real ticket storage and department system integrations.
