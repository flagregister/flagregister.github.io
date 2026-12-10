/* Flag Register — client-side rendering over assets/data.js */
(function () {
  "use strict";
  var DATA = window.FLAG_REGISTER_DATA;
  var state = { scope: "us", place: "", country: "", authority: "", category: "", q: "", includeNational: true };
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
  /* True when the selected place is a U.S. state/territory jurisdiction
     (a code from the U.S. filter index), as opposed to a country. */
  function isUSPlace(place) {
    return !!place && DATA.filters && DATA.filters.us &&
      DATA.filters.us.places.indexOf(place) !== -1;
  }
  /* A consolidated event matches a place filter when the event's own
     jurisdiction is the selected place OR one of its announcements came
     from that place (e.g. a governor's echo of a presidential order) —
     the same rule the Illinois RSS feed uses. Authority matching is
     symmetric: the event's own authority or any announcing authority.
     Additionally, when a U.S. state/territory is selected and the
     "Include national events" toggle is on (the default), every
     national (presidential) event matches: a presidential order lowers
     flags in that state whether or not its governor echoed it. */
  function placeMatches(ev) {
    if (ev.scope === "intl") {
      /* International events answer to the country filter (Advanced). */
      return !state.country || ev.place === state.country;
    }
    if (!state.place) return true;
    if (ev.place === state.place) return true;
    if ((ev.announcements || []).some(function (a) { return a.jurisdiction === state.place; })) return true;
    if (state.includeNational && state.place !== "US" && isUSPlace(state.place) &&
        ev.kind === "president") return true;
    return false;
  }
  function authorityMatches(ev) {
    if (!state.authority) return true;
    if (ev.authority === state.authority) return true;
    return (ev.announcements || []).some(function (a) { return a.authority === state.authority; });
  }
  function eventHaystack(ev) {
    return (ev.name + " " + ev.authority + " " + (ev.authorityName || "") + " " + ev.place).toLowerCase();
  }
  function matches(ev) {
    if (!inScope(ev)) return false;
    if (!placeMatches(ev)) return false;
    if (!authorityMatches(ev)) return false;
    if (state.category && ev.category !== state.category) return false;
    if (state.q && eventHaystack(ev).indexOf(state.q.toLowerCase()) === -1) return false;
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
    /* When this card is in the result set only because an announcement
       (not the event's own jurisdiction/authority) matched the active
       filter, say so — otherwise a presidential order in an Illinois
       result set looks like a mistake. */
    var via = [];
    if (state.place && ev.place !== state.place) {
      via = via.concat((ev.announcements || []).filter(function (a) { return a.jurisdiction === state.place; }));
    }
    if (state.authority && ev.authority !== state.authority) {
      (ev.announcements || []).forEach(function (a) {
        if (a.authority === state.authority && via.indexOf(a) === -1) via.push(a);
      });
    }
    var viaLine = "";
    if (via.length) {
      var viaNames = [];
      via.forEach(function (a) { if (viaNames.indexOf(a.authority) === -1) viaNames.push(a.authority); });
      viaLine = '<div class="announce match-note">Also announced by ' + viaNames.map(esc).join("; ") + "</div>";
    } else if (state.place && state.place !== "US" && state.includeNational && isUSPlace(state.place) &&
               ev.scope === "us" && ev.kind === "president" && ev.place !== state.place) {
      /* Present only because the national-inclusion toggle is on: the
         state did not announce this order, but it applies there. */
      viaLine = '<div class="announce match-note">National order — applies nationwide, including ' + esc(state.place) + "</div>";
    }
    var notes = ev.notes ? '<details><summary>Details &amp; notes</summary><div class="notes">' + esc(ev.notes) + "</div></details>" : "";
    var scopeText = ev.scopeText ? '<div class="scope-text">' + esc(ev.scopeText) + "</div>" : "";
    var source = ev.sourceUrl ? '<div class="source">Source (' + esc(ev.sourceType || "official") + '): <a href="' + esc(ev.sourceUrl) + '" rel="noopener">official record</a></div>' : "";
    return '<article class="event' + (section === "current" ? " current" : "") + '">' +
      "<h3>" + esc(ev.name) + "</h3>" +
      '<div class="meta"><span class="who">' + who + '</span> · ' + place + "</div>" +
      '<div class="dates">' + windowText(ev) + "</div>" +
      scopeText + '<div class="chips">' + chips + "</div>" + viaLine + also + notes + source +
      "</article>";
  }

  function renderSection(id, list, section) {
    var el = document.getElementById(id);
    var shown = list.filter(matches);
    document.querySelector("#" + id + "-count").textContent = shown.length ? "(" + shown.length + ")" : "";
    el.innerHTML = shown.length ? shown.map(function (e) { return eventCard(e, section); }).join("")
      : '<p class="empty">No events in this view.</p>';
  }

  /* The four stat boxes describe the current filtered view, recomputed
     on every filter change from the same filtered sets the sections and
     the Past Year rollups render: the three section counts are the
     filtered section lengths, and the Past Year box is the total of the
     Records column across the Past Year rows for this view — computed
     from the same shared `py` rows renderPastYear renders, so the box
     and the section can never disagree. */
  function renderStats(py) {
    var counts = { current: 0, upcoming: 0, recent: 0 };
    ["current", "upcoming", "recent"].forEach(function (s) {
      DATA.sections[s].forEach(function (e) {
        if (matches(e)) counts[s]++;
      });
    });
    var pastYear = 0;
    if (py.us) {
      py.us.forEach(function (r) { pastYear += r.records || 0; });
    }
    if (py.intl) {
      py.intl.forEach(function (c) { pastYear += c.count || 0; });
    }
    document.getElementById("stat-current").textContent = counts.current;
    document.getElementById("stat-upcoming").textContent = counts.upcoming;
    document.getElementById("stat-recent").textContent = counts.recent;
    document.getElementById("stat-past-year").textContent = pastYear;
  }

  function drillEvents(events) {
    if (!events.length) {
      return '<p class="empty">No separately credited events in the window — this authority\u2019s announcements were echoes of higher-level orders, consolidated under those entries.</p>';
    }
    return events.map(function (e) { return eventCard(e, "past"); }).join("");
  }

  function filtersActive() {
    return !!(state.place || state.country || state.authority || state.category || state.q);
  }

  function addDaysToSet(set, startIso, endIso) {
    if (!startIso) return;
    var sp = startIso.split("-"), ep = (endIso || startIso).split("-");
    var t = Date.UTC(+sp[0], +sp[1] - 1, +sp[2]);
    var end = Date.UTC(+ep[0], +ep[1] - 1, +ep[2]);
    if (isNaN(t) || isNaN(end) || end < t) return;
    for (var i = 0; i < 400 && t <= end; i++, t += 86400000) {
      var dt = new Date(t);
      set[dt.getUTCFullYear() + "-" + (dt.getUTCMonth() + 1) + "-" + dt.getUTCDate()] = 1;
    }
  }

  function sortEventsDesc(events) {
    return events.sort(function (x, y) {
      var a = x.startRecorded || "", b = y.startRecorded || "";
      return a < b ? 1 : a > b ? -1 : 0;
    });
  }

  /* Filtered Past Year (U.S.): rollups rebuilt from the filtered
     announcements, preserving the register's tally semantics — each
     authority is credited with its OWN announcements, including its
     echoes of higher-level orders. Place/authority filters apply per
     announcement (its jurisdiction / its authority); category and
     search apply to the announcement's event. Counts are recomputed:
     records = passing announcements, days = distinct days they cover. */
  function announcementPasses(ev, a) {
    if (state.place && a.jurisdiction !== state.place) {
      /* National-inclusion toggle: a national event's own (presidential)
         announcement passes a state filter when the toggle is on, so the
         President's row appears in the state's Past Year rollup just as
         the national events appear in its sections. */
      if (!(state.includeNational && state.place !== "US" && isUSPlace(state.place) &&
            ev.kind === "president" && a.authority === ev.authority)) return false;
    }
    if (state.authority && a.authority !== state.authority) return false;
    if (state.category && ev.category !== state.category) return false;
    if (state.q && eventHaystack(ev).indexOf(state.q.toLowerCase()) === -1) return false;
    return true;
  }

  function filteredUSRollups() {
    var byId = {};
    DATA.pastYearUS.forEach(function (r) {
      r.events.forEach(function (e) { byId[e.id] = e; });
    });
    var byAuth = {};
    Object.keys(byId).forEach(function (id) {
      var ev = byId[id];
      var anns = (ev.announcements && ev.announcements.length) ? ev.announcements : [{
        authority: ev.authority, authorityName: ev.authorityName,
        jurisdiction: ev.place, start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
      }];
      anns.forEach(function (a) {
        if (!announcementPasses(ev, a)) return;
        var g = byAuth[a.authority];
        if (!g) {
          g = byAuth[a.authority] = { authority: a.authority, authorityName: a.authorityName || null,
            place: a.jurisdiction || "", records: 0, daySet: {}, events: {} };
        }
        g.records++;
        addDaysToSet(g.daySet, a.start, a.end);
        g.events[ev.id] = ev;
      });
    });
    return Object.keys(byAuth).map(function (k) {
      var g = byAuth[k];
      return { authority: g.authority, authorityName: g.authorityName, place: g.place,
        records: g.records, days: Object.keys(g.daySet).length,
        events: sortEventsDesc(Object.keys(g.events).map(function (id) { return g.events[id]; })) };
    }).sort(function (a, b) {
      return (b.records - a.records) || (a.authority < b.authority ? -1 : 1);
    });
  }

  /* Filtered Past Year (international): same treatment by
     country → level → authority; each event is its authority's own
     record, so an event passing the filters credits its authority. */
  var LEVEL_ORDER = ["national", "state_provincial", "local"];
  function filteredIntlRollups() {
    var byId = {};
    DATA.pastYearIntl.forEach(function (c) {
      c.levels.forEach(function (l) {
        l.authorities.forEach(function (a) {
          a.events.forEach(function (e) { byId[e.id] = e; });
        });
      });
    });
    var countries = {};
    Object.keys(byId).forEach(function (id) {
      var ev = byId[id];
      if (!matches(ev)) return;
      var c = countries[ev.country];
      if (!c) c = countries[ev.country] = { country: ev.country, daySet: {}, levels: {} };
      addDaysToSet(c.daySet, ev.start || ev.startRecorded, ev.effEnd || ev.end);
      var lvlName = ev.level || "national";
      var lvl = c.levels[lvlName];
      if (!lvl) {
        lvl = c.levels[lvlName] = { level: lvlName,
          label: (DATA.meta.levelLabels && DATA.meta.levelLabels[lvlName]) || lvlName, authorities: {} };
      }
      var g = lvl.authorities[ev.authority];
      if (!g) {
        g = lvl.authorities[ev.authority] = { authority: ev.authority,
          authorityName: ev.authorityName || null, records: 0, daySet: {}, events: [] };
      }
      g.records++;
      addDaysToSet(g.daySet, ev.start || ev.startRecorded, ev.effEnd || ev.end);
      g.events.push(ev);
    });
    return Object.keys(countries).map(function (name) {
      var c = countries[name];
      var levels = LEVEL_ORDER.filter(function (ln) { return c.levels[ln]; }).map(function (ln) {
        var lvl = c.levels[ln];
        var auths = Object.keys(lvl.authorities).map(function (k) {
          var g = lvl.authorities[k];
          return { authority: g.authority, authorityName: g.authorityName, records: g.records,
            days: Object.keys(g.daySet).length, events: sortEventsDesc(g.events) };
        }).sort(function (a, b) { return (b.records - a.records) || (a.authority < b.authority ? -1 : 1); });
        return { level: lvl.level, label: lvl.label, authorities: auths,
          count: auths.reduce(function (n, a) { return n + a.records; }, 0) };
      });
      return { country: c.country, days: Object.keys(c.daySet).length, levels: levels,
        count: levels.reduce(function (n, l) { return n + l.count; }, 0) };
    }).sort(function (a, b) { return (b.count - a.count) || (a.country < b.country ? -1 : 1); });
  }

  function usRollupHTML(r) {
    return '<details class="rollup"><summary>' +
      '<span class="r-name">' + esc(r.authority) + "</span>" +
      (r.authorityName ? '<span class="r-sub">' + esc(r.authorityName) + "</span>" : "") +
      '<span class="r-sub">' + esc(r.place) + "</span>" +
      '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at half-staff</span>" +
      "</summary>" + '<div class="drill">' + drillEvents(r.events) + "</div></details>";
  }

  function intlRollupHTML(c) {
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
  }

  var NO_MATCH_NOTE = '<p class="empty">No Past Year records match the current filters.</p>';

  /* The Past Year rows for the current view, computed once per render
     and shared by renderPastYear and renderStats so the stat boxes and
     the rollups always describe the same filtered set. Unfiltered, the
     rows are the store's own Past Year tallies; with any filter active
     (place, authority, category, search) they are rebuilt from the
     filtered announcements/events. */
  function pastYearRows() {
    /* Each side decides separately whether it renders the store's own
       tallies or rollups rebuilt from the filtered set: the U.S. side
       answers to the state/authority/category/search filters, the
       international side to country/authority/category/search. */
    var usFiltered = !!(state.place || state.authority || state.category || state.q);
    var intlFiltered = !!(state.country || state.authority || state.category || state.q);
    return {
      usFiltered: usFiltered,
      intlFiltered: intlFiltered,
      us: state.scope === "intl" ? null : (usFiltered ? filteredUSRollups() : DATA.pastYearUS),
      intl: state.scope === "us" ? null : (intlFiltered ? filteredIntlRollups() : DATA.pastYearIntl)
    };
  }

  function renderPastYear(py) {
    var usEl = document.getElementById("pastyear-us");
    var intlEl = document.getElementById("pastyear-intl");
    usEl.style.display = state.scope === "intl" ? "none" : "";
    intlEl.style.display = state.scope === "us" ? "none" : "";
    /* An empty filtered result shows a note instead of the unfiltered
       rollups. */
    if (py.us) {
      usEl.innerHTML = py.us.length ? py.us.map(usRollupHTML).join("") : (py.usFiltered ? NO_MATCH_NOTE : "");
    }
    if (py.intl) {
      intlEl.innerHTML = py.intl.length ? py.intl.map(intlRollupHTML).join("") : (py.intlFiltered ? NO_MATCH_NOTE : "");
    }
  }

  function fillFilters() {
    /* Dropdown contents come from the generator's filter index, built
       from ALL events in the dataset — never from the 30-day section
       windows, which made states whose orders are all older (e.g.
       Illinois) vanish from the list. The State dropdown always lists
       U.S. jurisdictions (the primary row is the U.S. experience); the
       Country dropdown, in Advanced Filters, always lists countries;
       the Authority dropdown follows the selected scope. */
    var F = DATA.filters || {};
    var placeSel = document.getElementById("f-place");
    placeSel.innerHTML = '<option value="">All states</option>' +
      (F.us ? F.us.places : []).map(function (p) { return '<option' + (state.place === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    var countrySel = document.getElementById("f-country");
    countrySel.innerHTML = '<option value="">All countries</option>' +
      (F.intl ? F.intl.places : []).map(function (p) { return '<option' + (state.country === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    var idx = F[state.scope] || { authorities: [] };
    var authSel = document.getElementById("f-authority");
    authSel.innerHTML = '<option value="">All authorities</option>' +
      idx.authorities.map(function (a) { return '<option' + (state.authority === a ? " selected" : "") + ' value="' + esc(a) + '">' + esc(a) + "</option>"; }).join("");
  }

  /* Subscribe area: links point at the generated feed slice matching
     the active filters. Priority: state/country (a U.S. state respects
     the national-inclusion toggle) > authority > category > the scope
     default. The calendar link is a webcal subscription — the feed
     file lives at a stable address that the daily regeneration keeps
     current, so a calendar subscribed once keeps receiving events. */
  var SITE_HOST = "flagregister.github.io";
  function currentFeed() {
    var F = DATA.feeds;
    if (!F) return null;
    if (state.scope !== "intl" && state.place && F.states && F.states[state.place]) {
      var s = F.states[state.place];
      return state.includeNational
        ? { rss: s.rss, ics: s.ics, label: state.place + " (incl. national)" }
        : { rss: s.rssOnly, ics: s.icsOnly, label: state.place + " (state orders only)" };
    }
    if (state.scope !== "us" && state.country && F.countries && F.countries[state.country]) {
      var c = F.countries[state.country];
      return { rss: c.rss, ics: c.ics, label: state.country };
    }
    if (state.authority && F.authorities && F.authorities[state.authority]) {
      var a = F.authorities[state.authority];
      return { rss: a.rss, ics: a.ics, label: state.authority };
    }
    if (state.category && F.categories && F.categories[state.category]) {
      var cg = F.categories[state.category];
      return { rss: cg.rss, ics: cg.ics, label: DATA.meta.categories[state.category] || state.category };
    }
    if (state.scope === "intl" && F.international) {
      return { rss: F.international.rss, ics: F.international.ics, label: "International" };
    }
    if (state.scope === "all" && F.all) {
      return { rss: F.all.rss, ics: F.all.ics, label: "All events" };
    }
    if (F.us) return { rss: F.us.rss, ics: F.us.ics, label: "United States" };
    return F.all ? { rss: F.all.rss, ics: F.all.ics, label: "All events" } : null;
  }

  function renderSubscribe() {
    var f = currentFeed();
    if (!f) return;
    var rssEl = document.getElementById("sub-rss");
    var calEl = document.getElementById("sub-cal");
    var urlEl = document.getElementById("sub-ics-url");
    rssEl.setAttribute("href", f.rss);
    rssEl.textContent = "RSS — " + f.label;
    calEl.setAttribute("href", "webcal://" + SITE_HOST + "/" + f.ics);
    calEl.textContent = "Calendar — " + f.label;
    urlEl.textContent = "https://" + SITE_HOST + "/" + f.ics;
  }

  /* The national-inclusion toggle is offered only when a U.S.
     state/territory is selected ("US" itself is the nationwide
     jurisdiction, where the toggle would mean nothing). */
  function updateNatToggle() {
    var wrap = document.getElementById("nat-wrap");
    wrap.hidden = !(state.place && state.place !== "US" && isUSPlace(state.place) && state.scope !== "intl");
  }

  function render() {
    var py = pastYearRows();
    renderStats(py);
    renderSection("list-current", DATA.sections.current, "current");
    renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
    renderSection("list-recent", DATA.sections.recent, "recent");
    renderPastYear(py);
    renderSubscribe();
    updateNatToggle();
  }

  document.querySelectorAll(".scope-switch button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      state.scope = btn.getAttribute("data-scope");
      /* State and country selections are separate filters and survive
         a scope switch; the authority list is scope-specific, so it
         resets. */
      state.authority = "";
      document.querySelectorAll(".scope-switch button").forEach(function (b) {
        b.setAttribute("aria-pressed", b === btn ? "true" : "false");
      });
      fillFilters(); render();
    });
  });
  document.getElementById("f-place").addEventListener("change", function (e) { state.place = e.target.value; render(); });
  document.getElementById("f-country").addEventListener("change", function (e) { state.country = e.target.value; render(); });
  document.getElementById("f-nat").addEventListener("change", function (e) { state.includeNational = e.target.checked; render(); });
  document.getElementById("f-authority").addEventListener("change", function (e) { state.authority = e.target.value; render(); });
  document.getElementById("f-category").addEventListener("change", function (e) { state.category = e.target.value; render(); });
  document.getElementById("f-q").addEventListener("input", function (e) { state.q = e.target.value; render(); });

  fillFilters();
  render();
})();
