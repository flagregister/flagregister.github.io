/* Flag Register — client-side rendering over assets/data.js
 *
 * Filter model (Bill, 2026-12-10): the filter panel has two tabs,
 * Simple and Advanced, and exactly one tab's filter set is active at
 * a time. The inactive tab's selections are saved (switching back
 * restores them as they were left) but never applied and never
 * combined with the active tab's. `state` below is always the
 * EFFECTIVE filter set, rebuilt from the active tab on every render;
 * all matching, counts, Past Year rollups, and the Subscribe feed
 * links follow it alone.
 *
 * Filtering and grouping are PLACE-ONLY: nations/countries and their
 * states/territories. There is no authority filter anywhere —
 * authority is information on individual records (each card names
 * its issuer), never a filter, a grouping level, or a feed slice.
 * A local issuer's event categorizes under its state/territory
 * (U.S.) or its territory/country (international): a City of
 * Toronto order is found under Ontario/Canada, and its card carries
 * a plain "Applies to Toronto" note.
 *
 * Scopes: "us" is the United States only. "intl" is the whole world,
 * United States included — browsing internationally never makes the
 * U.S. disappear. There is no separate "all" scope.
 */
(function () {
  "use strict";
  var DATA = window.FLAG_REGISTER_DATA;
  var tab = "simple";
  var simple = { place: "", category: "", q: "", includeNational: true };
  var adv = { scope: "us", place: "", country: "", territory: "" };
  var state = null; // effective filters for the active tab
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function syncState() {
    if (tab === "simple") {
      state = { scope: "us", place: simple.place, country: "", territory: "",
        category: simple.category, q: simple.q, includeNational: simple.includeNational };
    } else {
      state = { scope: adv.scope, place: adv.scope === "us" ? adv.place : "",
        country: adv.scope === "intl" ? adv.country : "",
        territory: adv.scope === "intl" ? adv.territory : "",
        category: "", q: "", includeNational: true };
    }
  }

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
    /* International is the whole world, the United States included. */
    return state.scope === "intl" || ev.scope === "us";
  }
  /* True when the selected place is a U.S. state/territory jurisdiction
     (a code from the U.S. filter index), as opposed to a country. */
  function isUSPlace(place) {
    return !!place && DATA.filters && DATA.filters.us &&
      DATA.filters.us.places.indexOf(place) !== -1;
  }
  /* Territory matching (International scope, a territory selected
     under its country). An event matches when it belongs to the
     selected country and either names the territory or is
     country-wide — a country-wide order applies in the territory.
     U.S. events carry their territory as their jurisdiction: a state
     order matches its state, a governor's echo of a national order
     matches the echoing state, and a national (presidential) event —
     jurisdiction "US" — is country-wide and matches every state. */
  function territoryMatches(ev) {
    if (ev.country !== state.country) return false;
    if (ev.scope === "us") {
      if (ev.place === state.territory) return true;
      if (ev.place === "US") return true;
      return (ev.announcements || []).some(function (a) { return a.jurisdiction === state.territory; });
    }
    var ts = ev.territories || [];
    return !ts.length || ts.indexOf(state.territory) !== -1;
  }
  /* Place matching. In the International scope the units are the
     country and, under it, the territory. In the U.S. scope a
     consolidated event matches a state filter when the event's own
     jurisdiction is the selected place OR one of its announcements
     came from that place (e.g. a governor's echo of a presidential
     order) — the same rule the Illinois RSS feed uses. Additionally,
     when a U.S. state/territory is selected and the "Include
     national events" toggle is on (the default), every national
     (presidential) event matches: a presidential order lowers flags
     in that state whether or not its governor echoed it. A local
     issuer's event carries its state's jurisdiction in the record,
     so it matches its state like any other state event. */
  function placeMatches(ev) {
    if (state.scope === "intl") {
      if (state.country && ev.country !== state.country) return false;
      if (state.territory) return territoryMatches(ev);
      return true;
    }
    if (ev.scope !== "us") return false;
    if (!state.place) return true;
    if (ev.place === state.place) return true;
    if ((ev.announcements || []).some(function (a) { return a.jurisdiction === state.place; })) return true;
    if (state.includeNational && state.place !== "US" && isUSPlace(state.place) &&
        ev.kind === "president") return true;
    return false;
  }
  function eventHaystack(ev) {
    return (ev.name + " " + ev.authority + " " + (ev.authorityName || "") + " " + ev.place).toLowerCase();
  }
  function matches(ev) {
    if (!inScope(ev)) return false;
    if (!placeMatches(ev)) return false;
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
    var place;
    if (state.scope === "intl") {
      /* In the world view every card names its country; U.S. cards
         add their jurisdiction so a state order is still placed. */
      place = esc(ev.country) + (ev.scope === "us" && ev.place && ev.place !== "US" ? " · " + esc(ev.place) : "");
    } else {
      place = ev.scope === "us" ? esc(ev.place) : esc(ev.country);
    }
    var chips = '<span class="chip">' + esc(DATA.meta.categories[ev.category] || ev.category) + "</span>";
    if (state.scope === "intl" && ev.level) {
      chips += '<span class="chip level">' + esc(DATA.meta.levelLabels[ev.level] || ev.level) + "</span>";
    }
    /* A local event's card names the locality its order applies to,
       in plain words — the issuer stays in the "who" line above and
       out of the title. */
    var applies = ev.appliesTo ? '<div class="applies">Applies to ' + esc(ev.appliesTo) + "</div>" : "";
    var also = "";
    if (ev.announcements && ev.announcements.length > 1) {
      var others = ev.announcements.slice(1).map(function (a) { return esc(a.authority); }).join("; ");
      also = '<div class="announce">Also announced by: ' + others + "</div>";
    }
    /* When this card is in the result set only because an announcement
       (not the event's own jurisdiction) matched the active place
       filter, say so — otherwise a presidential order in an Illinois
       result set looks like a mistake. */
    var via = [];
    if (state.place && ev.place !== state.place) {
      via = via.concat((ev.announcements || []).filter(function (a) { return a.jurisdiction === state.place; }));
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
    return '<article class="event' + (section === "current" ? " current" : "") + '" data-ev="' + esc(ev.id) + '">' +
      "<h3>" + esc(ev.title || ev.name) + "</h3>" +
      (ev.subtitle ? '<div class="event-sub">' + esc(ev.subtitle) + "</div>" : "") +
      '<div class="meta"><span class="who">' + who + '</span> · ' + place + "</div>" +
      '<div class="dates">' + windowText(ev) + "</div>" + applies +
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
      return '<p class="empty">No separately credited events in the window — these announcements were echoes of higher-level orders, consolidated under those entries.</p>';
    }
    return events.map(function (e) { return eventCard(e, "past"); }).join("");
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
     announcements and grouped BY STATE/TERRITORY (jurisdiction),
     preserving the register's tally semantics — each announcement is
     credited to the place whose authority issued it, including a
     governor's echoes of higher-level orders (which credit the
     echoing state) and a local issuer's announcements (which credit
     its state: a county or city order is a state record). Place
     filters apply per announcement (its jurisdiction); category and
     search apply to the announcement's event. Counts are recomputed:
     records = passing announcements, days = distinct days they
     cover. The nationwide jurisdiction groups as "Nationwide". */
  function announcementPasses(ev, a) {
    if (state.place && a.jurisdiction !== state.place) {
      /* National-inclusion toggle: a national event's own (presidential)
         announcement passes a state filter when the toggle is on, so the
         Nationwide row appears in the state's Past Year rollup just as
         the national events appear in its sections. */
      if (!(state.includeNational && state.place !== "US" && isUSPlace(state.place) &&
            ev.kind === "president" && a.authority === ev.authority)) return false;
    }
    if (state.category && ev.category !== state.category) return false;
    if (state.q && eventHaystack(ev).indexOf(state.q.toLowerCase()) === -1) return false;
    return true;
  }

  function filteredUSRollups() {
    var byId = {};
    DATA.pastYearUS.forEach(function (r) {
      r.events.forEach(function (e) { byId[e.id] = e; });
    });
    var byPlace = {};
    Object.keys(byId).forEach(function (id) {
      var ev = byId[id];
      var anns = (ev.announcements && ev.announcements.length) ? ev.announcements : [{
        authority: ev.authority, jurisdiction: ev.place,
        start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
      }];
      anns.forEach(function (a) {
        if (!announcementPasses(ev, a)) return;
        var key = a.jurisdiction || "";
        var g = byPlace[key];
        if (!g) {
          g = byPlace[key] = { place: key, records: 0, daySet: {}, events: {} };
        }
        g.records++;
        addDaysToSet(g.daySet, a.start, a.end);
        g.events[ev.id] = ev;
      });
    });
    return Object.keys(byPlace).map(function (k) {
      var g = byPlace[k];
      return { place: g.place, records: g.records, days: Object.keys(g.daySet).length,
        events: sortEventsDesc(Object.keys(g.events).map(function (id) { return g.events[id]; })) };
    }).sort(function (a, b) {
      return (b.records - a.records) || (a.place < b.place ? -1 : 1);
    });
  }

  /* Filtered Past Year (international): rebuilt by
     country → territory. Crediting follows the same place rule: an
     event credits the territory its record names (a local order
     credits its territory — a City of Toronto order is an Ontario
     record), country-wide records credit "Nationwide", and U.S.
     events credit per announcement, exactly as in the U.S. rollup —
     a governor's echo credits its state, the President's own
     announcements credit Nationwide. When a territory filter is
     active, a record naming that territory among several credits
     the selected territory here (its tally home stays its primary
     territory in the unfiltered view). */
  function intlEventPasses(ev) {
    if (state.country && ev.country !== state.country) return false;
    if (state.territory && !territoryMatches(ev)) return false;
    if (state.category && ev.category !== state.category) return false;
    if (state.q && eventHaystack(ev).indexOf(state.q.toLowerCase()) === -1) return false;
    return true;
  }

  function filteredIntlRollups() {
    var byId = {};
    DATA.pastYearIntl.forEach(function (c) {
      c.territories.forEach(function (t) {
        t.events.forEach(function (e) { byId[e.id] = e; });
      });
    });
    DATA.pastYearUS.forEach(function (r) {
      r.events.forEach(function (e) { if (!byId[e.id]) byId[e.id] = e; });
    });
    var countries = {};
    function credit(country, territory, start, end, ev) {
      var c = countries[country];
      if (!c) c = countries[country] = { country: country, daySet: {}, groups: {} };
      var g = c.groups[territory];
      if (!g) {
        g = c.groups[territory] = { territory: territory,
          label: territory || "Nationwide", records: 0, daySet: {}, events: {} };
      }
      g.records++;
      addDaysToSet(g.daySet, start, end);
      addDaysToSet(c.daySet, start, end);
      g.events[ev.id] = ev;
    }
    Object.keys(byId).forEach(function (id) {
      var ev = byId[id];
      if (!intlEventPasses(ev)) return;
      if (ev.scope === "us") {
        var anns = (ev.announcements && ev.announcements.length) ? ev.announcements : [{
          jurisdiction: ev.place, start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
        }];
        anns.forEach(function (a) {
          var terr = a.jurisdiction && a.jurisdiction !== "US" ? a.jurisdiction : "";
          /* Under a territory filter, only the selected state's
             announcements — and the nationwide ones, which apply in
             the state — are credited. */
          if (state.territory && terr && terr !== state.territory) return;
          credit("United States", terr,
            a.start || ev.start || ev.startRecorded, a.end || ev.effEnd || ev.end, ev);
        });
      } else {
        var terr = ev.territory || "";
        if (state.territory && (ev.territories || []).indexOf(state.territory) !== -1) {
          terr = state.territory;
        }
        credit(ev.country, terr, ev.start || ev.startRecorded, ev.effEnd || ev.end, ev);
      }
    });
    return Object.keys(countries).map(function (name) {
      var c = countries[name];
      var groups = Object.keys(c.groups).map(function (k) {
        var g = c.groups[k];
        return { territory: g.territory, label: g.label, count: g.records,
          days: Object.keys(g.daySet).length,
          events: sortEventsDesc(Object.keys(g.events).map(function (i) { return g.events[i]; })) };
      }).sort(function (a, b) {
        return ((a.territory ? 1 : 0) - (b.territory ? 1 : 0)) ||
          (b.count - a.count) || (a.territory < b.territory ? -1 : 1);
      });
      return { country: c.country, days: Object.keys(c.daySet).length, territories: groups,
        count: groups.reduce(function (n, g) { return n + g.count; }, 0) };
    }).sort(function (a, b) { return (b.count - a.count) || (a.country < b.country ? -1 : 1); });
  }

  /* Single-place auto-expand (Bill, 2026-12-10): when the active
     filters resolve the Past Year view to exactly ONE place row —
     one state/territory row in the U.S. view, or one
     country → territory group in the International view — that row
     starts expanded, so its events are visible without a click.
     The `open` attribute is only the initial state set at render
     time; the user can still collapse or expand any row by hand,
     and the next render follows the then-current filter state. */
  function singleUSPlace(rows) {
    var seen = {};
    (rows || []).forEach(function (r) { seen[r.place || ""] = 1; });
    var keys = Object.keys(seen);
    return keys.length === 1 ? keys[0] : null;
  }
  function singleIntlPlace(countries) {
    var seen = {};
    (countries || []).forEach(function (c) {
      c.territories.forEach(function (t) { seen[c.country + "|" + (t.territory || "")] = 1; });
    });
    var keys = Object.keys(seen);
    return keys.length === 1 ? keys[0] : null;
  }

  function placeRowLabel(place) {
    return !place || place === "US" ? "Nationwide" : place;
  }

  function usRollupHTML(r, openPlace) {
    var open = openPlace !== null && (r.place || "") === openPlace;
    return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
      '<span class="r-name">' + esc(placeRowLabel(r.place)) + "</span>" +
      '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at half-staff</span>" +
      "</summary>" + '<div class="drill">' + drillEvents(r.events) + "</div></details>";
  }

  function intlRollupHTML(c, openKey) {
    var groups = c.territories.map(function (t) {
      var open = openKey !== null && openKey === (c.country + "|" + (t.territory || ""));
      return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
        '<span class="r-name">' + esc(t.label || t.territory || "Nationwide") + "</span>" +
        '<span class="r-nums">' + t.count + (t.count === 1 ? " event" : " events") + " · " + t.days + " days at half-staff</span>" +
        "</summary>" + '<div class="drill">' + drillEvents(t.events) + "</div></details>";
    }).join("");
    return '<div class="country-head"><h3>' + esc(c.country) + '</h3>' +
      '<span class="r-nums">' + c.count + (c.count === 1 ? " event" : " events") + " · " + c.days + " days at half-staff</span></div>" + groups;
  }

  var NO_MATCH_NOTE = '<p class="empty">No Past Year records match the current filters.</p>';

  /* The Past Year rows for the current view, computed once per render
     and shared by renderPastYear and renderStats so the stat boxes and
     the rollups always describe the same filtered set. Unfiltered, the
     rows are the store's own Past Year tallies (aggregated into place
     rows by the generator); with any filter active they are rebuilt
     from the filtered announcements/events. The U.S. view renders the
     U.S. rollup; the International view renders the country rollup,
     in which the United States is one country among the rest. */
  function pastYearRows() {
    var usFiltered = !!(state.place || state.category || state.q);
    var intlFiltered = !!(state.country || state.territory || state.category || state.q);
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
      var usOpen = singleUSPlace(py.us);
      usEl.innerHTML = py.us.length ? py.us.map(function (r) { return usRollupHTML(r, usOpen); }).join("") : (py.usFiltered ? NO_MATCH_NOTE : "");
    }
    if (py.intl) {
      var intlOpen = singleIntlPlace(py.intl);
      intlEl.innerHTML = py.intl.length ? py.intl.map(function (c) { return intlRollupHTML(c, intlOpen); }).join("") : (py.intlFiltered ? NO_MATCH_NOTE : "");
    }
  }

  function fillFilters() {
    /* Dropdown contents come from the generator's filter index, built
       from ALL events in the dataset — never from the 30-day section
       windows, which made states whose orders are all older (e.g.
       Illinois) vanish from the list. The State dropdown (Simple tab)
       lists U.S. jurisdictions. The Advanced tab has its own place
       dropdown, independent of the Simple tab's: in the United States
       scope it lists states and territories; in the International
       scope it lists every country in the record, the United States
       included, and a Territory dropdown under it lists the selected
       country's subnational jurisdictions (states, provinces,
       territories, regions) present in the record. The Territory
       dropdown is disabled when no country is selected or the
       country has no subdivisions in the record, and a territory
       selection that no longer belongs to the selected country
       resets. (The cascades are one-directional — the place lists
       never narrow.) */
    var F = DATA.filters || {};
    var placeSel = document.getElementById("f-place");
    placeSel.innerHTML = '<option value="">All states</option>' +
      (F.us ? F.us.places : []).map(function (p) { return '<option' + (simple.place === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    var advPlaceSel = document.getElementById("f-adv-place");
    if (adv.scope === "intl") {
      if (adv.country && (F.intl ? F.intl.places : []).indexOf(adv.country) === -1) adv.country = "";
      advPlaceSel.innerHTML = '<option value="">All countries</option>' +
        (F.intl ? F.intl.places : []).map(function (p) { return '<option' + (adv.country === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    } else {
      if (adv.place && (F.us ? F.us.places : []).indexOf(adv.place) === -1) adv.place = "";
      advPlaceSel.innerHTML = '<option value="">All states</option>' +
        (F.us ? F.us.places : []).map(function (p) { return '<option' + (adv.place === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
    }
    var terrWrap = document.getElementById("terr-wrap");
    var terrSel = document.getElementById("f-territory");
    if (adv.scope === "intl") {
      terrWrap.hidden = false;
      var terrs = (adv.country && F.intl && F.intl.territoriesByCountry &&
        F.intl.territoriesByCountry[adv.country]) || [];
      if (adv.territory && terrs.indexOf(adv.territory) === -1) adv.territory = "";
      terrSel.disabled = !terrs.length;
      terrSel.innerHTML = '<option value="">' +
        (terrs.length ? "All territories" : (adv.country ? "No territories in the record" : "Select a country first")) +
        "</option>" +
        terrs.map(function (t) { return '<option' + (adv.territory === t ? " selected" : "") + ' value="' + esc(t) + '">' + esc(t) + "</option>"; }).join("");
    } else {
      terrWrap.hidden = true;
    }
  }

  /* Subscribe area: links point at the generated feed matching the
     ACTIVE tab's filters exactly — never the inactive tab's. Feeds
     are place-based, like the filters: when two place dimensions
     are set (a state and a category, a country and a territory),
     the generator has minted a combination feed for every
     combination that matches at least one event in the record,
     keyed canonically in DATA.feeds.combos:
     "S|<on|only>|<state>|<category>" (the nationwide jurisdiction
     is the state code "US"), "C|<country>|<category>",
     "T|<country>|<territory>|<category>". Search text never
     defines a feed: with a search active the links follow the
     non-search filter combination and the label names only that.
     If a combination somehow has no minted feed (it matches no
     events), the links fall back to the most specific
     single-dimension slice that exists, labeled as that slice —
     never as the combination. The calendar link is a webcal
     subscription — the feed file lives at a stable address that
     the daily regeneration keeps current, so a calendar subscribed
     once keeps receiving events. */
  var SITE_HOST = "flagregister.github.io";
  function catLabel(k) { return DATA.meta.categories[k] || k; }
  function placeLabel(code) { return code === "US" ? "Nationwide" : code; }
  function comboFeed(key, label) {
    var c = (DATA.feeds.combos || {})[key];
    return c ? { rss: c.rss, ics: c.ics, label: label } : null;
  }
  function stateFeed(code, includeNational) {
    var s = DATA.feeds.states && DATA.feeds.states[code];
    if (!s) return null;
    return includeNational
      ? { rss: s.rss, ics: s.ics, label: placeLabel(code) + (code === "US" ? "" : " (incl. national)") }
      : { rss: s.rssOnly, ics: s.icsOnly, label: placeLabel(code) + " (state orders only)" };
  }
  function categoryFeed(key) {
    var c = DATA.feeds.categories && DATA.feeds.categories[key];
    return c ? { rss: c.rss, ics: c.ics, label: catLabel(key) } : null;
  }
  function countryFeed(name) {
    var c = DATA.feeds.countries && DATA.feeds.countries[name];
    return c ? { rss: c.rss, ics: c.ics, label: name } : null;
  }
  function currentFeed() {
    var F = DATA.feeds;
    if (!F) return null;
    if (tab === "simple") {
      var vtag = simple.includeNational ? "on" : "only";
      if (simple.place && simple.category) {
        var cf = comboFeed("S|" + vtag + "|" + simple.place + "|" + simple.category,
          placeLabel(simple.place) + " · " + catLabel(simple.category) +
          (simple.includeNational ? "" : " (state orders only)"));
        if (cf) return cf;
      }
      if (simple.place) {
        var sf = stateFeed(simple.place, simple.includeNational);
        if (sf) return sf;
      }
      if (simple.category) {
        var gf = categoryFeed(simple.category);
        if (gf) return gf;
      }
      return F.us ? { rss: F.us.rss, ics: F.us.ics, label: "United States" } : null;
    }
    if (adv.scope === "intl") {
      /* The United States' territories are its states, whose feeds
         are the state slices. */
      if (adv.country === "United States" && adv.territory) {
        var usf = stateFeed(adv.territory, true);
        if (usf) return { rss: usf.rss, ics: usf.ics, label: "United States · " + adv.territory };
      }
      if (adv.country && adv.territory) {
        var tf = comboFeed("T|" + adv.country + "|" + adv.territory + "|",
          adv.country + " · " + adv.territory);
        if (tf) return tf;
      }
      if (adv.country) {
        var nf = countryFeed(adv.country);
        if (nf) return nf;
      }
      return F.international ? { rss: F.international.rss, ics: F.international.ics, label: "International (incl. United States)" } : null;
    }
    /* Advanced, United States scope: the Advanced place selection
       carries the national-inclusion semantics (a presidential order
       applies in the selected state), so state feeds resolve against
       the "on" variant. */
    if (adv.place) {
      var psf = stateFeed(adv.place, true);
      if (psf) return psf;
    }
    return F.us ? { rss: F.us.rss, ics: F.us.ics, label: "United States" } : null;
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

  /* The national-inclusion toggle is offered only on the Simple tab
     when a U.S. state/territory is selected ("US" itself is the
     nationwide jurisdiction, where the toggle would mean nothing). */
  function updateNatToggle() {
    var wrap = document.getElementById("nat-wrap");
    wrap.hidden = !(tab === "simple" && simple.place && simple.place !== "US" && isUSPlace(simple.place));
  }

  /* Tab chrome: the active tab is unmistakable (navy fill, its pane
     the only one visible), the Advanced tab button names its active
     choices, an inactive tab holding saved selections carries a dot,
     and the summary line under the panel states in plain words what
     is filtering now — and, when the other tab holds selections, that
     they are saved but not applied. */
  function simpleIsSet() {
    return !!(simple.place || simple.category || simple.q);
  }
  function advIsSet() {
    return adv.scope !== "us" || !!adv.place || !!adv.country || !!adv.territory;
  }
  function advSummaryText() {
    if (!advIsSet()) return "";
    var bits = [adv.scope === "intl" ? "International" : "United States"];
    if (adv.scope === "intl" && adv.country) bits.push(adv.country);
    if (adv.scope === "intl" && adv.territory) bits.push(adv.territory);
    if (adv.scope === "us" && adv.place) bits.push(adv.place === "US" ? "nationwide" : adv.place);
    return " — " + bits.join(" · ");
  }
  function simpleDescriptor() {
    var bits = [];
    if (simple.place) bits.push(simple.place === "US" ? "nationwide" : simple.place);
    if (simple.category) bits.push(DATA.meta.categories[simple.category] || simple.category);
    if (simple.q) bits.push('search "' + simple.q + '"');
    return bits.join(", ");
  }
  function renderChrome() {
    document.getElementById("tab-btn-simple").setAttribute("aria-selected", tab === "simple" ? "true" : "false");
    document.getElementById("tab-btn-advanced").setAttribute("aria-selected", tab === "advanced" ? "true" : "false");
    document.getElementById("pane-simple").hidden = tab !== "simple";
    document.getElementById("pane-advanced").hidden = tab !== "advanced";
    document.getElementById("adv-tab-sum").textContent = advSummaryText();
    document.getElementById("dot-simple").hidden = !(tab !== "simple" && simpleIsSet());
    document.getElementById("dot-advanced").hidden = !(tab !== "advanced" && advIsSet());
    var html;
    if (tab === "simple") {
      var bits = ["United States"];
      if (simple.place) {
        bits.push(simple.place === "US" ? "nationwide"
          : esc(simple.place) + (simple.includeNational ? " (including national events)" : " (state orders only)"));
      }
      if (simple.category) bits.push(esc(DATA.meta.categories[simple.category] || simple.category));
      if (simple.q) bits.push('search &ldquo;' + esc(simple.q) + "&rdquo;");
      html = "<strong>Now showing:</strong> " + bits.join(" · ") + ".";
      if (advIsSet()) {
        html += " Advanced selections are saved but not applied while the Simple tab is active.";
      }
    } else {
      var abits = [adv.scope === "intl" ? "International (United States included)" : "United States"];
      if (adv.scope === "intl" && adv.country) abits.push(esc(adv.country));
      if (adv.scope === "intl" && adv.territory) abits.push(esc(adv.territory));
      if (adv.scope === "us" && adv.place) abits.push(adv.place === "US" ? "nationwide" : esc(adv.place));
      html = "<strong>Now showing:</strong> " + abits.join(" · ") + ".";
      if (simpleIsSet()) {
        html += " Your Simple selections (" + esc(simpleDescriptor()) + ") are saved but not applied while the Advanced tab is active.";
      }
    }
    document.getElementById("view-summary").innerHTML = html;
  }

  /* The Advanced place selector's label follows its scope: states
     and territories in the United States scope, countries in the
     International scope. There are no dead controls — the one place
     dropdown serves both scopes, and the Territory dropdown appears
     only in the International scope, under its country. */
  function updateAdvControls() {
    document.getElementById("f-adv-place-label").textContent =
      adv.scope === "intl" ? "Country" : "State / territory";
    document.querySelectorAll(".scope-switch button").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-scope") === adv.scope ? "true" : "false");
    });
  }

  function render() {
    syncState();
    var py = pastYearRows();
    renderStats(py);
    renderSection("list-current", DATA.sections.current, "current");
    renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
    renderSection("list-recent", DATA.sections.recent, "recent");
    renderPastYear(py);
    renderSubscribe();
    updateNatToggle();
    updateAdvControls();
    renderChrome();
  }

  document.getElementById("tab-btn-simple").addEventListener("click", function () {
    if (tab !== "simple") { tab = "simple"; render(); }
  });
  document.getElementById("tab-btn-advanced").addEventListener("click", function () {
    if (tab !== "advanced") { tab = "advanced"; render(); }
  });
  document.querySelectorAll(".scope-switch button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      adv.scope = btn.getAttribute("data-scope");
      /* Each scope's own selections (state / country / territory)
         are kept and restored when its scope is active again; the
         dropdowns are rebuilt for the new scope before the render. */
      fillFilters(); render();
    });
  });
  document.getElementById("f-place").addEventListener("change", function (e) { simple.place = e.target.value; render(); });
  document.getElementById("f-adv-place").addEventListener("change", function (e) {
    /* The Advanced tab's own place selection — a state/territory in
       the United States scope, a country in the International scope;
       the two are saved separately and never combined. The Territory
       dropdown cascades on the country, so its options are rebuilt
       (and a now-invalid territory selection reset) before the
       render. */
    if (adv.scope === "intl") { adv.country = e.target.value; } else { adv.place = e.target.value; }
    fillFilters(); render();
  });
  document.getElementById("f-territory").addEventListener("change", function (e) { adv.territory = e.target.value; render(); });
  document.getElementById("f-nat").addEventListener("change", function (e) { simple.includeNational = e.target.checked; render(); });
  document.getElementById("f-category").addEventListener("change", function (e) { simple.category = e.target.value; render(); });
  document.getElementById("f-q").addEventListener("input", function (e) { simple.q = e.target.value; render(); });

  /* Deep links (Bill, 2026-12-10): feed descriptions link to
     <site>/?event=<record id> — the canonical base is
     flagregister.com, and the handling is host-independent (a
     query parameter), so the same link works on
     flagregister.github.io. On load: find the record, switch to
     the tab/scope that shows it, render, then open any Past Year
     group containing its card, scroll to the card, and highlight
     it. An unknown id simply loads the page as usual. */
  function findEvent(id) {
    var pools = [DATA.sections.current, DATA.sections.upcoming, DATA.sections.recent];
    var i, j, t;
    for (i = 0; i < pools.length; i++)
      for (j = 0; j < pools[i].length; j++)
        if (pools[i][j].id === id) return pools[i][j];
    var us = DATA.pastYearUS || [];
    for (i = 0; i < us.length; i++)
      for (j = 0; j < (us[i].events || []).length; j++)
        if (us[i].events[j].id === id) return us[i].events[j];
    var countries = DATA.pastYearIntl || [];
    for (i = 0; i < countries.length; i++) {
      var terrs = countries[i].territories || [];
      for (t = 0; t < terrs.length; t++)
        for (j = 0; j < (terrs[t].events || []).length; j++)
          if (terrs[t].events[j].id === id) return terrs[t].events[j];
    }
    return null;
  }

  function revealEvent(id) {
    var nodes = document.querySelectorAll('[data-ev="' + id + '"]');
    if (!nodes || !nodes.length) return;
    var el = nodes[0];
    var p = el.parentElement;
    while (p) {
      if (p.tagName === "DETAILS") p.open = true;
      p = p.parentElement;
    }
    if (el.classList) el.classList.add("deep-linked");
    if (el.scrollIntoView) el.scrollIntoView({ block: "center" });
  }

  var deepId = "";
  try {
    var loc = window.location || { search: "", hash: "" };
    var dm = /[?&]event=([^&#]+)/.exec(loc.search || "");
    if (dm) deepId = decodeURIComponent(dm[1]);
    else if (loc.hash && loc.hash.indexOf("#event-") === 0) deepId = decodeURIComponent(loc.hash.slice(7));
  } catch (e) { deepId = ""; }
  if (deepId) {
    var target = findEvent(deepId);
    if (target && target.scope === "intl") { tab = "advanced"; adv.scope = "intl"; }
  }

  fillFilters();
  render();
  if (deepId) revealEvent(deepId);
})();
