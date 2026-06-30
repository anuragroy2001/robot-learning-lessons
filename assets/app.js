(() => {
  "use strict";

  const app = document.getElementById("app");
  const LS_KEY = "rl2026.progress";

  // ---------- state ----------
  let course = null;
  const lessonCache = {};
  let ytReady = false;
  let ytReadyWaiters = [];
  let player = null;

  // ---------- helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const fmt = (s) => {
    s = Math.round(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  };
  const esc = (str) =>
    String(str).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const thumb = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  const getProgress = () => {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch { return {}; }
  };
  const setDone = (nn, done) => {
    const p = getProgress();
    if (done) p[nn] = true; else delete p[nn];
    localStorage.setItem(LS_KEY, JSON.stringify(p));
  };

  async function getLesson(nn) {
    if (lessonCache[nn]) return lessonCache[nn];
    const res = await fetch(`data/lessons/${nn}.json`);
    if (!res.ok) throw new Error(`lesson ${nn} not found`);
    const data = await res.json();
    lessonCache[nn] = data;
    return data;
  }

  function updateGlobalProgress() {
    const el = document.getElementById("globalProgress");
    if (!el || !course) return;
    const done = Object.keys(getProgress()).length;
    const total = course.lectures.length;
    el.textContent = `${done} / ${total} complete`;
  }

  // ---------- YouTube IFrame API ----------
  function loadYT() {
    return new Promise((resolve) => {
      if (ytReady) return resolve();
      ytReadyWaiters.push(resolve);
      if (window.YT && window.YT.Player) { ytReady = true; flushYT(); return; }
      if (!document.getElementById("yt-iframe-api")) {
        const tag = document.createElement("script");
        tag.id = "yt-iframe-api";
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
    });
  }
  function flushYT() { ytReadyWaiters.forEach((r) => r()); ytReadyWaiters = []; }
  window.onYouTubeIframeAPIReady = () => { ytReady = true; flushYT(); };

  // ---------- router ----------
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, "");
    if (h.startsWith("lecture/")) {
      const parts = h.split("/"); // lecture/NN  or  lecture/NN/sec/I
      return { view: "lecture", nn: parts[1], sec: parts[2] === "sec" ? Number(parts[3]) : null };
    }
    return { view: "home" };
  }

  async function route() {
    if (player) { try { player.destroy(); } catch {} player = null; }
    const r = parseHash();
    window.scrollTo(0, 0);
    if (r.view === "lecture") await renderLecture(r.nn, r.sec);
    else renderHome();
    updateGlobalProgress();
  }

  // ---------- home ----------
  function renderHome() {
    const progress = getProgress();
    const totalDur = course.lectures.reduce((a, l) => a + (l.duration || 0), 0);
    const doneCount = Object.keys(progress).length;
    const pct = Math.round((doneCount / course.lectures.length) * 100);

    const cards = course.lectures.map((l) => {
      const done = !!progress[l.nn];
      return `
        <a class="card ${done ? "done" : ""}" href="#/lecture/${l.nn}">
          <div class="thumb">
            <img loading="lazy" src="${thumb(l.id)}" alt="" />
            <span class="num">L${l.index}</span>
            <span class="dur">${fmt(l.duration)}</span>
            <span class="done-badge">✓</span>
          </div>
          <div class="card-body">
            <h3>${esc(l.shortTitle || l.title)}</h3>
            <p data-tagline="${l.nn}">Lecture ${l.index}</p>
            <div class="card-foot"><span>${done ? "Completed" : "Open lesson →"}</span></div>
          </div>
        </a>`;
    }).join("");

    app.innerHTML = `
      <div class="hero">
        <h1>${esc(course.title)}</h1>
        <p>A self-study companion for the ${esc(course.institution)} course. Each lecture is broken down into a structured summary, key concepts, and detailed sectioned notes — with timestamps that jump straight into the video.</p>
        <div class="hero-meta">
          <span class="chip">${course.lectures.length} lectures</span>
          <span class="chip">${fmt(totalDur)} total</span>
          <span class="chip">${esc(course.institution)}</span>
        </div>
        <div class="bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="grid">${cards}</div>`;

    // fill in taglines lazily from lesson files
    course.lectures.forEach((l) => {
      getLesson(l.nn).then((les) => {
        const p = app.querySelector(`p[data-tagline="${l.nn}"]`);
        if (p && les.tagline) p.textContent = les.tagline;
      }).catch(() => {});
    });
  }

  // ---------- lecture detail ----------
  async function renderLecture(nn, openSec = null) {
    const lec = course.lectures.find((l) => l.nn === nn);
    if (!lec) { app.innerHTML = `<p class="loading">Lecture not found.</p>`; return; }
    app.innerHTML = `<div class="loading">Loading lecture ${lec.index}…</div>`;

    let lesson;
    try { lesson = await getLesson(nn); }
    catch { app.innerHTML = `<p class="loading">Lesson content for lecture ${lec.index} isn't available yet.</p>`; return; }

    const idx = course.lectures.indexOf(lec);
    const prev = course.lectures[idx - 1];
    const next = course.lectures[idx + 1];
    const done = !!getProgress()[nn];

    const sectionsHTML = (lesson.sections || []).map((s, i) => `
      <div class="note" id="sec-${i}">
        <div class="note-head" data-toggle="${i}">
          <span class="ts" data-seek="${s.t}" title="Jump to ${fmt(s.t)} in the video">${fmt(s.t)}</span>
          <h3>${esc(s.title)}</h3>
          <span class="caret">▸</span>
        </div>
        <div class="note-body"><ul>${(s.points || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>
      </div>`).join("");

    const conceptsHTML = (lesson.key_concepts || []).map((c) => `
      <div class="concept"><dt>${esc(c.term)}</dt><dd>${esc(c.definition)}</dd></div>`).join("");

    const tocHTML = (lesson.sections || []).map((s, i) => `
      <li><a href="#sec-${i}" data-jump="${i}"><span class="tnum">${fmt(s.t)}</span><span>${esc(s.title)}</span></a></li>`).join("");

    app.innerHTML = `
      <a class="back" href="#/">← All lectures</a>
      <div class="detail">
        <div class="main-col">
          <div class="lec-head">
            <h1>Lecture ${lec.index}: ${esc(lec.shortTitle || lec.title)}</h1>
            <p class="tagline">${esc(lesson.tagline || "")}</p>
          </div>
          <div class="player-wrap"><div id="player"></div></div>

          <section class="block summary">
            <h2>Summary</h2>
            ${(lesson.summary || []).map((p) => `<p>${esc(p)}</p>`).join("")}
          </section>

          ${lesson.learning_objectives?.length ? `
          <section class="block">
            <h2>Learning objectives</h2>
            <ul class="objectives">${lesson.learning_objectives.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>
          </section>` : ""}

          ${conceptsHTML ? `
          <section class="block">
            <h2>Key concepts</h2>
            <div class="concepts">${conceptsHTML}</div>
          </section>` : ""}

          <section class="block">
            <h2>Detailed notes</h2>
            ${sectionsHTML}
          </section>

          ${lesson.takeaways?.length ? `
          <section class="block">
            <h2>Key takeaways</h2>
            <ul class="takeaways">${lesson.takeaways.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
          </section>` : ""}

          <div class="lec-nav">
            ${prev ? `<a href="#/lecture/${prev.nn}"><small>← Previous</small>Lecture ${prev.index}</a>` : `<a class="disabled"><small>← Previous</small>—</a>`}
            ${next ? `<a class="next" href="#/lecture/${next.nn}"><small>Next →</small>Lecture ${next.index}</a>` : `<a class="next disabled"><small>Next →</small>—</a>`}
          </div>
        </div>

        <aside class="side">
          <div class="side-card">
            <button class="btn ${done ? "done" : ""}" id="doneBtn">${done ? "✓ Completed" : "Mark as complete"}</button>
          </div>
          <div class="side-card">
            <h4>On this page</h4>
            <ul class="toc">${tocHTML}</ul>
          </div>
        </aside>
      </div>`;

    wireLecture(lec, lesson, openSec);
  }

  function wireLecture(lec, lesson, openSec = null) {
    // collapsible notes
    app.querySelectorAll(".note-head").forEach((h) => {
      h.addEventListener("click", (e) => {
        if (e.target.closest(".ts")) return; // let timestamp handler run
        h.parentElement.classList.toggle("open");
      });
    });
    // open the requested section (from search), else the first note by default
    if (openSec != null && app.querySelector(`#sec-${openSec}`)) {
      const target = app.querySelector(`#sec-${openSec}`);
      target.classList.add("open");
      setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    } else {
      const first = app.querySelector(".note");
      if (first) first.classList.add("open");
    }

    // mark complete
    const btn = $("#doneBtn");
    btn.addEventListener("click", () => {
      const nowDone = !btn.classList.contains("done");
      setDone(lec.nn, nowDone);
      btn.classList.toggle("done", nowDone);
      btn.textContent = nowDone ? "✓ Completed" : "Mark as complete";
      updateGlobalProgress();
    });

    // seek handlers (timestamps + TOC)
    const seekTo = (sec) => {
      sec = Number(sec);
      if (player && player.seekTo) { player.seekTo(sec, true); player.playVideo?.(); }
      document.querySelector(".player-wrap")?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    app.querySelectorAll(".ts[data-seek]").forEach((el) =>
      el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); seekTo(el.dataset.seek); }));
    app.querySelectorAll(".toc a[data-jump]").forEach((a) =>
      a.addEventListener("click", () => {
        const i = a.dataset.jump;
        const note = document.getElementById(`sec-${i}`);
        if (note) note.classList.add("open");
      }));

    // build the player
    loadYT().then(() => {
      player = new YT.Player("player", {
        videoId: lec.id,
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
      });
    });
  }

  // ---------- search ----------
  let searchIndex = [];   // {nn, idx, kind, title, text, hash}
  let activeResults = [];
  let activeIdx = -1;

  async function buildSearchIndex() {
    const lessons = await Promise.all(
      course.lectures.map((l) => getLesson(l.nn).then((d) => [l, d]).catch(() => null))
    );
    const out = [];
    for (const pair of lessons) {
      if (!pair) continue;
      const [l, d] = pair;
      const label = `${l.shortTitle || l.title}`;
      out.push({ nn: l.nn, kind: "Overview", title: `L${l.index}: ${label}`,
        text: [d.tagline, ...(d.summary || [])].join(" "), hash: `#/lecture/${l.nn}` });
      (d.key_concepts || []).forEach((c) =>
        out.push({ nn: l.nn, kind: "Concept", title: c.term, text: c.definition, hash: `#/lecture/${l.nn}` }));
      (d.sections || []).forEach((s, i) =>
        out.push({ nn: l.nn, kind: "Notes", title: s.title,
          text: (s.points || []).join(" "), hash: `#/lecture/${l.nn}/sec/${i}` }));
      (d.takeaways || []).forEach((t) =>
        out.push({ nn: l.nn, kind: "Takeaway", title: t, text: "", hash: `#/lecture/${l.nn}` }));
    }
    searchIndex = out;
  }

  function scoreEntry(e, terms, blob) {
    const title = e.title.toLowerCase();
    let score = 0;
    for (const t of terms) {
      const inTitle = title.includes(t);
      const inText = blob.includes(t);
      if (!inTitle && !inText) return 0; // every term must appear somewhere
      if (inTitle) score += title.startsWith(t) ? 6 : 4;
      if (inText) score += 1;
    }
    return score;
  }

  function highlight(str, terms, max = 160) {
    if (!str) return "";
    let snip = str;
    const low = str.toLowerCase();
    const hit = terms.map((t) => low.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
    if (hit != null && hit > 60) snip = "…" + str.slice(hit - 40);
    if (snip.length > max) snip = snip.slice(0, max) + "…";
    const re = new RegExp("(" + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "ig");
    return esc(snip).replace(re, (m) => `<mark>${m}</mark>`);
  }

  function runSearch(q) {
    const box = document.getElementById("searchResults");
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) { box.hidden = true; box.innerHTML = ""; activeResults = []; activeIdx = -1; return; }
    const scored = [];
    for (const e of searchIndex) {
      const blob = (e.title + " " + e.text).toLowerCase();
      const s = scoreEntry(e, terms, blob);
      if (s > 0) scored.push([s, e]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    activeResults = scored.slice(0, 14).map((x) => x[1]);
    activeIdx = -1;

    if (!activeResults.length) {
      box.innerHTML = `<div class="search-empty">No matches for “${esc(q)}”.</div>`;
    } else {
      const idxByNn = (nn) => course.lectures.find((l) => l.nn === nn)?.index ?? nn;
      box.innerHTML =
        `<div class="search-hint">${activeResults.length} result${activeResults.length > 1 ? "s" : ""}</div>` +
        activeResults.map((e, i) => `
          <a class="sr" href="${e.hash}" data-i="${i}">
            <div class="sr-top">
              <span class="sr-badge">L${idxByNn(e.nn)}</span>
              <span class="sr-kind">${e.kind}</span>
            </div>
            <div class="sr-title">${highlight(e.title, terms, 90)}</div>
            ${e.text ? `<div class="sr-snip">${highlight(e.text, terms)}</div>` : ""}
          </a>`).join("");
    }
    box.hidden = false;
  }

  function closeSearch() {
    const box = document.getElementById("searchResults");
    box.hidden = true; activeResults = []; activeIdx = -1;
  }

  function wireSearch() {
    const input = document.getElementById("searchInput");
    const box = document.getElementById("searchResults");
    let t = null;
    input.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => runSearch(input.value.trim()), 90);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { input.value = ""; closeSearch(); input.blur(); return; }
      if (!activeResults.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        activeIdx = (activeIdx + (e.key === "ArrowDown" ? 1 : -1) + activeResults.length) % activeResults.length;
        box.querySelectorAll(".sr").forEach((el, i) => el.classList.toggle("active", i === activeIdx));
        box.querySelector(".sr.active")?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter") {
        const pick = activeIdx >= 0 ? activeResults[activeIdx] : activeResults[0];
        if (pick) { location.hash = pick.hash; input.blur(); closeSearch(); }
      }
    });
    box.addEventListener("click", (e) => { if (e.target.closest(".sr")) { input.blur(); closeSearch(); } });
    document.addEventListener("click", (e) => { if (!e.target.closest(".search")) closeSearch(); });
    // "/" focuses search from anywhere
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== input && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        e.preventDefault(); input.focus();
      }
    });
  }

  // ---------- boot ----------
  (async function init() {
    try {
      const res = await fetch("data/course.json");
      course = await res.json();
    } catch {
      app.innerHTML = `<p class="loading">Could not load course.json. Make sure you're serving this folder over http (see README).</p>`;
      return;
    }
    // derive a short title (strip "Robot Learning 2026 – Lecture N: " and "| ETH Zürich")
    course.lectures.forEach((l) => {
      let t = l.title.replace(/\s*\|\s*ETH Zürich\s*$/i, "");
      const m = t.match(/Lecture\s*\d+\s*:\s*(.+)$/i);
      l.shortTitle = (m ? m[1] : t).trim();
    });
    const pl = document.getElementById("playlistLink");
    if (pl && course.playlist) pl.href = course.playlist;

    window.addEventListener("hashchange", route);
    route();

    wireSearch();
    buildSearchIndex().catch(() => {});
  })();
})();
