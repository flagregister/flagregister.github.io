/* Flag Register — client-side rendering over assets/data.js */
(function () {
  "use strict";
  var DATA = window.FLAG_REGISTER_DATA;
  var state = { scope: "us", place: "", authority: "", category: "", q: "" };
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function fmtDate(iso) {
    if (!iso) return "";
    var p = iso.split("-");
    return MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10) + ", " + p[0];
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function inScope(ev) {
    return state.scope === "all" || ev.scope === state.scope;
  }
  function matches(ev) {
    if (!inScope(ev)) return false;
    if (state.place && ev.place !== state.place) return false;
    if (state.authority && ev.authority !== state.authority) return false;
    if (state.category && ev.category !== state.category) return false;
    if (state.q) {
      var hay = (ev.name + " " + ev.authority + " " + (ev.authorityName || "") + " " + ev.place).toLowerCase();
      if (hay.indexOf(state.q.toLowerCase()) === -1) return false;
    }
    return true;
  }

  function windowText(ev) {
    var start;
    if (ev.startUnstated) {
      start = "Start date not stated in the announcement (recorded " + fmtDate(ev.startRecorded) + ")";
    } else if (ev.start === ev.effEnd && !ev.endOpenEnded) {
      return fmtDate(ev.start) + (ev.startTime || ev.endTime ? " · " + esc([ev.startTime, ev.endTime].filter(Boolean).join("–")) : "");
    } else {
      start = fmtDate(ev.start);
    }
    var end;
    if (ev.endOpenEnded && !ev.end && !ev.effEnd) {
      end = '<span class="marker">open-ended — no end date announced</span>';
    } else if (ev.endAssumed) {
      end = fmtDate(ev.effEnd) + ' <span class="marker">(end date assumed)</span>';
    } else if (ev.endUnconfirmed) {
      end = fmtDate(ev.effEnd) + ' <span class="marker">(end date unconfirmed)</span>';
    } else if (ev.endOpenEnded && !ev.end) {
      end = "through " + fmtDate(ev.effEnd) + ' <span class="marker">(order was open-ended; end shown per register policy)</span>';
    } else {
      end = fmtDate(ev.effEnd || ev.end);
    }
    return start + " → " + end;
  }

  function eventCard(ev, section) {
    var who = esc(ev.authority) + (ev.authorityName ? " — " + esc(ev.authorityName) : "");
    var place = ev.scope === "us" ? esc(ev.place) : esc(ev.country);
    var chips = '<span class="chip">' + esc(DATA.meta.categories[ev.category] || ev.category) + "</span>";
    if (ev.scope === "intl" && ev.level) {
      chips += '<span class="chip level">' + esc(DATA.meta.levelLabels[ev.level] || ev.level) + "</span>";
    }
    var also = "";
    if (ev.announcements && ev.announcements.length > 1) {
      var others = ev.announcements.slice(1).map(function (a) { return esc(a.authority); }).join("; ");
      also = '<div class="announce">Also announced by: ' + others + "</div>";
    }
    var notes = ev.notes ? '<details><summary>Details &amp; notes</summary><div class="notes">' + esc(ev.notes) + "</div></details>" : "";
    var scopeText = ev.scopeText ? '<div class="scope-text">' + esc(ev.scopeText) + "</div>" : "";
    var source = ev.sourceUrl ? '<div class="source">Source (' + esc(ev.sourceType || "official") + '): <a href="' + esc(ev.sourceUrl) + '" rel="noopener">official record</a></div>' : "";
    return '<article class="event' + (section === "current" ? " current" : "") + '">' +
      "<h3>" + esc(ev.name) + "</h3>" +
      '<div class="meta"><span class="who">' + who + '</span> · ' + place + "</div>" +
      '<div class="dates">' + windowText(ev) + "</div>" +
      scopeText + '<div class="chips">' + chips + "</div>" + also + notes + source +
      "</article>";
  }

  function renderSection(id, list, section) {
    var el = document.getElementById(id);
    var shown = list.filter(matches);
    document.querySelector("#" + id + "-count").textContent = shown.length ? "(" + shown.length + ")" : "";
    el.innerHTML = shown.length ? shown.map(function (e) { return eventCard(e, section); }).join("")
      : '<p class="empty">No events in this view.</p>';
  }

  function renderStats() {
    var counts = { current: 0, upcoming: 0, recent: 0 };
    var authorities = {};
    ["current", "upcoming", "recent"].forEach(function (s) {
      DATA.sections[s].forEach(function (e) {
        if (inScope(e)) { counts[s]++; authorities[e.authority] = 1; }
      });
    });
    var roll = state.scope === "intl" ? [] : DATA.pastYearUS;
    roll.forEach(function (r) { authorities[r.authority] = 1; });
    if (state.scope !== "us") {
      DATA.pastYearIntl.forEach(function (c) {
        c.levels.forEach(function (l) { l.authorities.forEach(function (a) { authorities[a.authority] = 1; }); });
      });
    }
    document.getElementById("stat-current").textContent = counts.current;
    document.getElementById("stat-upcoming").textContent = counts.upcoming;
    document.getElementById("stat-recent").textContent = counts.recent;
    document.getElementById("stat-authorities").textContent = Object.keys(authorities).length;
  }

  function drillEvents(events) {
    if (!events.length) {
      return '<p class="empty">No separately credited events in the window — this authority\u2019s announcements were echoes of higher-level orders, consolidated under those entries.</p>';
    }
    return events.map(function (e) { return eventCard(e, "past"); }).join("");
  }

  function renderPastYear() {
    var usEl = document.getElementById("pastyear-us");
    var intlEl = document.getElementById("pastyear-intl");
    usEl.style.display = state.scope === "intl" ? "none" : "";
    intlEl.style.display = state.scope === "us" ? "none" : "";
    if (state.scope !== "intl") {
      usEl.innerHTML = DATA.pastYearUS.map(function (r) {
        return '<details class="rollup"><summary>' +
          '<span class="r-name">' + esc(r.authority) + "</span>" +
          (r.authorityName ? '<span class="r-sub">' + esc(r.authorityName) + "</span>" : "") +
          '<span class="r-sub">' + esc(r.place) + "</span>" +
          '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at half-staff</span>" +
          "</summary>" + '<div class="drill">' + drillEvents(r.events) + "</div></details>";
      }).join("");
    }
    if (state.scope !== "us") {
      intlEl.innerHTML = DATA.pastYearIntl.map(function (c) {
        var levels = c.levels.map(function (l) {
          var auths = l.authorities.map(function (a) {
            return '<details class="rollup"><summary>' +
              '<span class="r-name">' + esc(a.authority) + "</span>" +
              (a.authorityName ? '<span class="r-sub">' + esc(a.authorityName) + "</span>" : "") +
              '<span class="r-nums">' + a.records + (a.records === 1 ? " event" : " events") + " · " + a.days + " days at half-staff</span>" +
              "</summary>" + '<div class="drill">' + drillEvents(a.events) + "</div></details>";
          }).join("");
          return '<div class="level-head">' + esc(l.label) + " — " + l.count + (l.count === 1 ? " event" : " events") + "</div>" + auths;
        }).join("");
        return '<div class="country-head"><h3>' + esc(c.country) + '</h3>' +
          '<span class="r-nums">' + c.count + (c.count === 1 ? " event" : " events") + " · " + c.days + " days at half-staff</span></div>" + levels;
      }).join("");
    }
  }

  function fillFilters() {
    var places = {}, authorities = {};
    ["current", "upcoming", "recent"].forEach(function (s) {
      DATA.sections[s].forEach(function (e) {
        if (inScope(e)) { places[e.place] = 1; authorities[e.authority] = 1; }
      });
    });
    var placeSel = document.getElementById("f-place");
    var authSel = document.getElementById("f-authority");
    placeSel.innerHTML = '<option value="">All ' + (state.scope === "intl" ? "countries" : "states &amp; jurisdictions") + "</option>" +
      Object.keys(places).sort().map(function (p) { return '<option' + (state.place === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    authSel.innerHTML = '<option value="">All authorities</option>' +
      Object.keys(authorities).sort().map(function (a) { return '<option' + (state.authority === a ? " selected" : "") + ' value="' + esc(a) + '">' + esc(a) + "</option>"; }).join("");
    document.getElementById("f-place-label").textContent = state.scope === "intl" ? "Country" : "State / jurisdiction";
  }

  function render() {
    renderStats();
    renderSection("list-current", DATA.sections.current, "current");
    renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
    renderSection("list-recent", DATA.sections.recent, "recent");
    renderPastYear();
  }

  document.querySelectorAll(".scope-switch button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.scope = btn.getAttribute("data-scope");
      state.place = ""; state.authority = "";
      document.querySelectorAll(".scope-switch button").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      fillFilters(); render();
    });
  });
  document.getElementById("f-place").addEventListener("change", function (e) { state.place = e.target.value; render(); });
  document.getElementById("f-authority").addEventListener("change", function (e) { state.authority = e.target.value; render(); });
  document.getElementById("f-category").addEventListener("change", function (e) { state.category = e.target.value; render(); });
  document.getElementById("f-q").addEventListener("input", function (e) { state.q = e.target.value; render(); });

  fillFilters();
  render();
})();
