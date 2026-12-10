/* Flag Register — client-side rendering over assets/data.js
 *
 * Filter model (Bill, 2026-12-10): the filter panel has two tabs,
 * Simple and Advanced, and exactly one tab's filter set is active at
 * a time. The inactive tab's selections are saved (switching back
 * restores them as they were left) but never applied and never
 * combined with the active tab's — an earlier build let a Simple-tab
 * state selection silently combine with an Advanced scope choice,
 * which made no sense. `state` below is always the EFFECTIVE filter
 * set, rebuilt from the active tab on every render; all matching,
 * counts, Past Year rollups, and the Subscribe feed links follow it
 * alone.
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
  var adv = { scope: "us", place: "", country: "", authority: "" };
  var state = null; // effective filters for the active tab
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var US_LEVEL = { president: "national", governor: "state_provincial",
    territorial_governor: "state_provincial", mayor: "local", local: "local" };

  function syncState() {
    if (tab === "simple") {
      state = { scope: "us", place: simple.place, country: "", authority: "",
        category: simple.category, q: simple.q, includeNational: simple.includeNational };
    } else {
      state = { scope: adv.scope, place: adv.scope === "us" ? adv.place : "",
        country: adv.scope === "intl" ? adv.country : "",
        authority: adv.authority, category: "", q: "", includeNational: true };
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
  /* Place matching. In the International scope the unit is the
     country, and every event carries its country (U.S. events carry
     "United States"). In the U.S. scope a consolidated event matches a
     state filter when the event's own jurisdiction is the selected
     place OR one of its announcements came from that place (e.g. a
     governor's echo of a presidential order) — the same rule the
     Illinois RSS feed uses. Additionally, when a U.S. state/territory
     is selected and the "Include national events" toggle is on (the
     default), every national (presidential) event matches: a
     presidential order lowers flags in that state whether or not its
     governor echoed it. Authority matching is symmetric: the event's
     own authority or any announcing authority. */
  function placeMatches(ev) {
    if (state.scope === "intl") {
      return !state.country || ev.country === state.country;
    }
    if (ev.scope !== "us") return false;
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

  /* Filtered Past Year (international): rebuilt by
     country → level → authority. Crediting follows the register's
     announcement semantics: an event credits each of its announcing
     authorities (U.S. consolidated events carry their announcements;
     other countries' records credit their issuing authority), and the
     country/authority filters apply per credit, so a filtered tally
     here matches the same authority's U.S.-rollup tally. The United
     States is one of the countries — its events sit in the same
     structure. */
  var LEVEL_ORDER = ["national", "state_provincial", "local"];
  function intlCredits(ev) {
    if (ev.announcements && ev.announcements.length) {
      return ev.announcements.map(function (a) {
        return { country: ev.country, level: US_LEVEL[a.authorityKind] || ev.level || "national",
          authority: a.authority, authorityName: a.authorityName,
          start: a.start || ev.start || ev.startRecorded, end: a.end || ev.effEnd || ev.end };
      });
    }
    return [{ country: ev.country, level: ev.level || "national",
      authority: ev.authority, authorityName: ev.authorityName,
      start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end }];
  }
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
      intlCredits(ev).forEach(function (cr) {
        if (state.country && cr.country !== state.country) return;
        if (state.authority && cr.authority !== state.authority) return;
        var c = countries[cr.country];
        if (!c) c = countries[cr.country] = { country: cr.country, daySet: {}, levels: {} };
        addDaysToSet(c.daySet, cr.start, cr.end);
        var lvl = c.levels[cr.level];
        if (!lvl) {
          lvl = c.levels[cr.level] = { level: cr.level,
            label: (DATA.meta.levelLabels && DATA.meta.levelLabels[cr.level]) || cr.level, authorities: {} };
        }
        var g = lvl.authorities[cr.authority];
        if (!g) {
          g = lvl.authorities[cr.authority] = { authority: cr.authority,
            authorityName: cr.authorityName || null, records: 0, daySet: {}, events: {} };
        }
        g.records++;
        addDaysToSet(g.daySet, cr.start, cr.end);
        g.events[ev.id] = ev;
      });
    });
    return Object.keys(countries).map(function (name) {
      var c = countries[name];
      var levels = LEVEL_ORDER.filter(function (ln) { return c.levels[ln]; }).map(function (ln) {
        var lvl = c.levels[ln];
        var auths = Object.keys(lvl.authorities).map(function (k) {
          var g = lvl.authorities[k];
          return { authority: g.authority, authorityName: g.authorityName, records: g.records,
            days: Object.keys(g.daySet).length,
            events: sortEventsDesc(Object.keys(g.events).map(function (id) { return g.events[id]; })) };
        }).sort(function (a, b) { return (b.records - a.records) || (a.authority < b.authority ? -1 : 1); });
        return { level: lvl.level, label: lvl.label, authorities: auths,
          count: auths.reduce(function (n, a) { return n + a.records; }, 0) };
      });
      return { country: c.country, days: Object.keys(c.daySet).length, levels: levels,
        count: levels.reduce(function (n, l) { return n + l.count; }, 0) };
    }).sort(function (a, b) { return (b.count - a.count) || (a.country < b.country ? -1 : 1); });
  }

  /* Single-authority auto-expand (Bill, 2026-12-10): when the active
     filters resolve the Past Year rows to exactly ONE authority —
     whether it was picked in the Authority dropdown or the filtered
     results simply contain no other authority — that authority's
     drill-down starts expanded, so its events are visible without a
     click. The `open` attribute is only the initial state set at
     render time; the user can still collapse or expand any row by
     hand, and the next render follows the then-current filter state. */
  function singleUSAuthority(rows) {
    var seen = {};
    (rows || []).forEach(function (r) { if (r.authority) seen[r.authority] = 1; });
    var names = Object.keys(seen);
    return names.length === 1 ? names[0] : null;
  }
  function singleIntlAuthority(countries) {
    var seen = {};
    (countries || []).forEach(function (c) {
      c.levels.forEach(function (l) {
        l.authorities.forEach(function (a) { if (a.authority) seen[a.authority] = 1; });
      });
    });
    var names = Object.keys(seen);
    return names.length === 1 ? names[0] : null;
  }

  function usRollupHTML(r, openAuth) {
    return '<details class="rollup"' + (openAuth && r.authority === openAuth ? " open" : "") + '><summary>' +
      '<span class="r-name">' + esc(r.authority) + "</span>" +
      (r.authorityName ? '<span class="r-sub">' + esc(r.authorityName) + "</span>" : "") +
      '<span class="r-sub">' + esc(r.place) + "</span>" +
      '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at half-staff</span>" +
      "</summary>" + '<div class="drill">' + drillEvents(r.events) + "</div></details>";
  }

  function intlRollupHTML(c, openAuth) {
    var levels = c.levels.map(function (l) {
      var auths = l.authorities.map(function (a) {
        return '<details class="rollup"' + (openAuth && a.authority === openAuth ? " open" : "") + '><summary>' +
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
     they are rebuilt from the filtered announcements/events. The U.S.
     view renders the U.S. rollup; the International view renders the
     country rollup, in which the United States is one country among
     the rest. */
  function pastYearRows() {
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
      var usOpen = singleUSAuthority(py.us);
      usEl.innerHTML = py.us.length ? py.us.map(function (r) { return usRollupHTML(r, usOpen); }).join("") : (py.usFiltered ? NO_MATCH_NOTE : "");
    }
    if (py.intl) {
      var intlOpen = singleIntlAuthority(py.intl);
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
       scope it lists states and territories, in the International
       scope every country in the record, the United States included
       (its label follows the scope — see updateAdvControls). The
       Authority dropdown follows the Advanced tab's scope and
       cascades on its place selection: with a state or country
       selected it lists only that place's authorities (a state's list
       includes its echo announcers and the President; a country's
       list is its issuers plus, for the United States, its
       announcers), and a selected authority that is not among the
       choices resets to "All authorities". (The cascade is
       one-directional — the place lists never narrow.) */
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
    var idx = F[adv.scope] || { authorities: [] };
    var authList = idx.authorities;
    var advPlace = adv.scope === "intl" ? adv.country : adv.place;
    if (advPlace && idx.authoritiesByPlace && idx.authoritiesByPlace[advPlace]) {
      authList = idx.authoritiesByPlace[advPlace];
    }
    if (adv.authority && authList.indexOf(adv.authority) === -1) {
      adv.authority = "";
    }
    var authSel = document.getElementById("f-authority");
    authSel.innerHTML = '<option value="">All authorities</option>' +
      authList.map(function (a) { return '<option' + (adv.authority === a ? " selected" : "") + ' value="' + esc(a) + '">' + esc(a) + "</option>"; }).join("");
  }

  /* Subscribe area: links point at the generated feed matching the
     ACTIVE tab's filters exactly — never the inactive tab's. When two
     filter dimensions are set, the generator has minted a combination
     feed for every combination that matches at least one event in the
     record, keyed canonically in DATA.feeds.combos:
     "S|<on|only>|<state>|<authority>|<category>" (the nationwide
     jurisdiction is the state code "US"), "C|<country>|<authority>|
     <category>", "A||<authority>|<category>". Search text never
     defines a feed: with a search active the links follow the
     non-search filter combination and the label names only that.
     If a combination somehow has no minted feed (it matches no
     events), the links fall back to the most specific single-dimension
     slice that exists, labeled as that slice — never as the
     combination. The calendar link is a webcal subscription — the
     feed file lives at a stable address that the daily regeneration
     keeps current, so a calendar subscribed once keeps receiving
     events. */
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
  function authorityFeed(name) {
    var a = DATA.feeds.authorities && DATA.feeds.authorities[name];
    return a ? { rss: a.rss, ics: a.ics, label: name } : null;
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
    /* No tab sets authority and category together today, but the
       resolver covers the combination for completeness: the exact
       authority x category feed the generator minted. */
    if (state.authority && state.category && !state.place && !state.country) {
      var acf = comboFeed("A||" + state.authority + "|" + state.category,
        state.authority + " · " + catLabel(state.category));
      if (acf) return acf;
    }
    if (tab === "simple") {
      var vtag = simple.includeNational ? "on" : "only";
      if (simple.place && simple.category) {
        var cf = comboFeed("S|" + vtag + "|" + simple.place + "||" + simple.category,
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
      if (adv.country && adv.authority) {
        var xf = comboFeed("C|" + adv.country + "|" + adv.authority + "|",
          adv.country + " · " + adv.authority);
        if (xf) return xf;
      }
      if (adv.country) {
        var nf = countryFeed(adv.country);
        if (nf) return nf;
      }
      if (adv.authority) {
        var af = authorityFeed(adv.authority);
        if (af) return af;
      }
      return F.international ? { rss: F.international.rss, ics: F.international.ics, label: "International (incl. United States)" } : null;
    }
    /* Advanced, United States scope: the Advanced place selection
       carries the national-inclusion semantics (a presidential order
       applies in the selected state), so state combinations resolve
       against the "on" variant. */
    if (adv.place && adv.authority) {
      var pf = comboFeed("S|on|" + adv.place + "|" + adv.authority + "|",
        placeLabel(adv.place) + " · " + adv.authority);
      if (pf) return pf;
    }
    if (adv.place) {
      var psf = stateFeed(adv.place, true);
      if (psf) return psf;
    }
    if (adv.authority) {
      var auf = authorityFeed(adv.authority);
      if (auf) return auf;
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
    return adv.scope !== "us" || !!adv.place || !!adv.country || !!adv.authority;
  }
  function advSummaryText() {
    if (!advIsSet()) return "";
    var bits = [adv.scope === "intl" ? "International" : "United States"];
    if (adv.scope === "intl" && adv.country) bits.push(adv.country);
    if (adv.scope === "us" && adv.place) bits.push(adv.place === "US" ? "nationwide" : adv.place);
    if (adv.authority) bits.push(adv.authority);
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
      if (adv.scope === "us" && adv.place) abits.push(adv.place === "US" ? "nationwide" : esc(adv.place));
      if (adv.authority) abits.push(esc(adv.authority));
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
     dropdown serves both scopes. */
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
      /* The authority list is scope-specific, so it resets; each
         scope's place selection (state / country) is kept and
         restored when its scope is active again. */
      adv.authority = "";
      fillFilters(); render();
    });
  });
  document.getElementById("f-place").addEventListener("change", function (e) { simple.place = e.target.value; render(); });
  document.getElementById("f-adv-place").addEventListener("change", function (e) {
    /* The Advanced tab's own place selection — a state/territory in
       the United States scope, a country in the International scope;
       the two are saved separately and never combined. The Authority
       dropdown cascades on the place, so its options are rebuilt
       (and a now-invalid authority selection reset) before the
       render. */
    if (adv.scope === "intl") { adv.country = e.target.value; } else { adv.place = e.target.value; }
    fillFilters(); render();
  });
  document.getElementById("f-nat").addEventListener("change", function (e) { simple.includeNational = e.target.checked; render(); });
  document.getElementById("f-authority").addEventListener("change", function (e) { adv.authority = e.target.value; render(); });
  document.getElementById("f-category").addEventListener("change", function (e) { simple.category = e.target.value; render(); });
  document.getElementById("f-q").addEventListener("input", function (e) { simple.q = e.target.value; render(); });

  fillFilters();
  render();
})();
