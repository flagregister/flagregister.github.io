/* Flag Register — client-side rendering over assets/data.js
 *
 * Filter model (Bill, 2026-12-10, Phase 2): ONE unified filter
 * state — no tabs. `state` is {scope, place, country, territory,
 * category, q, includeNational}: scope "us" filters by state/
 * territory (place); scope "intl" (the whole world, United States
 * included) filters by country, then territory. Category and
 * search live in a "More filters" drawer; the national-inclusion
 * toggle applies when a U.S. state is selected. The state is
 * mirrored into the URL query string (?scope=&state=&country=
 * &territory=&category=&q=&nat=) so a shared link reproduces the
 * view, and the page title/meta follow the view.
 *
 * Filtering and grouping are PLACE-ONLY: authority is information
 * on individual records, never a filter or a grouping level. A
 * local issuer's event categorizes under its state/territory
 * (U.S.) or its territory/country (international).
 *
 * The homepage HTML is pre-rendered at build time with the default
 * U.S. view's Current and Recent cards; this script re-renders
 * identically on load and takes over from there.
 *
 * The filter panel itself — markup and control logic — is the
 * shared FRPlace component (templates/filter-panel.html +
 * assets/placefilter.js) that the widget page also runs; this
 * script supplies the register's places, its initial state
 * (URL / deep-link / cookie resolution below), and the rendering
 * (lists, rollups, subscribe feeds) each state change selects.
 */
(function () {
  "use strict";
  var DATA = window.FLAG_REGISTER_DATA;
  /* The filter state — adopted and driven by the shared
     FRPlace dialog component (assets/placefilter.js), which
     owns the filter panel's controls; this script owns the
     rendering the state selects. state.place is the derived
     U.S. place for the active scope, synced in render(). */
  var state = { scope: "us", place: "", usPlace: "", country: "", territory: "",
    category: "", q: "", includeNational: true };
  var F = null; // the FRPlace.createFilter instance, built in the init block
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function fmtDate(iso) {
    if (!iso) return "";
    var p = String(iso).split("-");
    return MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10) + ", " + p[0];
  }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function placeName(code) {
    return (DATA.meta.placeNames && DATA.meta.placeNames[code]) || code;
  }
  function inScope(ev) {
    return state.scope === "intl" || ev.scope === "us";
  }
  function isUSPlace(place) {
    return !!place && DATA.filters && DATA.filters.us &&
      DATA.filters.us.places.indexOf(place) !== -1;
  }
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
        (ev.kind === "president" || ev.kind === "observance")) return true;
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
      /* A single-day window still carries its uncertainty marker
         (Bill, 2026-12-10): without it, a single-day Assumed record
         showed no uncertainty signal at all once the certainty badge
         left mobile listings — the marker in the date line is the
         flag there. Mirrors py_window_text() in generate.py. */
      var marker = "";
      if (ev.endAssumed) marker = ' <span class="marker">(end date assumed)</span>';
      else if (ev.endUnconfirmed) marker = ' <span class="marker">(end date unconfirmed)</span>';
      return fmtDate(ev.start) + marker + (ev.startTime || ev.endTime ? " · " + esc([ev.startTime, ev.endTime].filter(Boolean).join("–")) : "");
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

  /* Certainty and authority-level pills (Phase 2): the end-date
     certainty the record carries — an uncertain end is never
     presented as verified — and the issuer's level. Mirrors the
     generator's certainty_of / level_of. */
  function certaintyOf(ev) {
    if (ev.endInterment) return "Until interment";
    if (ev.endAssumed) return "Assumed";
    if (ev.endUnconfirmed) return "Unconfirmed";
    if (ev.endOpenEnded && !ev.end) return "Unconfirmed";
    return "Verified";
  }
  /* Source-link anchor text reflecting what the source actually
     is (audit fix, 2026-12-10): a news outlet's page is a "news
     report", not the "official record". Mirrors the generator's
     source_link_label(). */
  function sourceLinkLabel(sourceType) {
    var st = (sourceType || "").toLowerCase();
    if (st.indexOf("news report") !== -1 || st.indexOf("news") === 0 || st.indexOf("report ") === 0) {
      return "news report";
    }
    if (st.indexOf("(news)") !== -1) return "official notice (republished)";
    return "official record";
  }
  /* Announcement presentation order (Bill, 2026-12-11): highest
     authority first (kind ranks mirror the generator's
     US_KIND_RANK), then alphabetically by announcing authority,
     then official sources before news, then by date. Mirrors the
     generator's announcement_sort_key(); data.js already arrives
     sorted from load_data, and this keeps any client-side list
     built from the same announcements in the same order. */
  var ANNOUNCE_KIND_RANK = { president: 0, governor: 1, territorial_governor: 1, mayor: 2, local: 3 };
  function announcementCompare(primaryUrl) {
    return function (a, b) {
      var ra = ANNOUNCE_KIND_RANK[a.authorityKind] != null ? ANNOUNCE_KIND_RANK[a.authorityKind] : 4;
      var rb = ANNOUNCE_KIND_RANK[b.authorityKind] != null ? ANNOUNCE_KIND_RANK[b.authorityKind] : 4;
      if (ra !== rb) return ra - rb;
      var na = (a.authority || "").toLowerCase(), nb = (b.authority || "").toLowerCase();
      if (na !== nb) return na < nb ? -1 : 1;
      var wa = sourceLinkLabel(a.sourceType) === "news report" ? 1 : 0;
      var wb = sourceLinkLabel(b.sourceType) === "news report" ? 1 : 0;
      if (wa !== wb) return wa - wb;
      var da = a.start || "", db = b.start || "";
      if (da !== db) return da < db ? -1 : 1;
      /* Full ties: the record's own credited announcement first. */
      var pa = primaryUrl && a.sourceUrl === primaryUrl ? 0 : 1;
      var pb = primaryUrl && b.sourceUrl === primaryUrl ? 0 : 1;
      if (pa !== pb) return pa - pb;
      var ua = a.sourceUrl || "", ub = b.sourceUrl || "";
      return ua < ub ? -1 : ua > ub ? 1 : 0;
    };
  }
  function sortedAnnouncements(ev) {
    return (ev.announcements || []).slice().sort(announcementCompare(ev.sourceUrl || ""));
  }
  function levelOf(ev) {
    if (ev.basisClass) return ev.basisClass;
    if (ev.scope === "intl") return "International";
    return { president: "Presidential", governor: "State / Governor",
      territorial_governor: "State / Governor", mayor: "Local",
      local: "Local" }[ev.kind] || "International";
  }

  function eventCard(ev, section) {
    var who = esc(ev.authority) + (ev.authorityName ? " — " + esc(ev.authorityName) : "");
    var place;
    if (state.scope === "intl") {
      place = esc(ev.country) + (ev.scope === "us" && ev.place && ev.place !== "US" ? " · " + esc(placeName(ev.place)) : "");
    } else {
      place = ev.scope === "us" ? esc(placeName(ev.place)) : esc(ev.country);
    }
    var cert = certaintyOf(ev);
    var chips = '<span class="chip">' + esc(DATA.meta.categories[ev.category] || ev.category) + "</span>" +
      /* Certainty badge display rule (Bill, 2026-12-10): shown only
         when the end date is not Verified, so the exceptions stand
         out. Mirrors the generator's py_card rule. */
      (cert !== "Verified" ? '<span class="pill certainty">' + esc(cert) + "</span>" : "") +
      '<span class="pill level">' + esc(levelOf(ev)) + "</span>" +
      (ev.kind === "observance" ? '<span class="pill observance">Annual observance</span>' : "");
    var applies = ev.appliesTo ? '<div class="applies">Applies to ' + esc(ev.appliesTo) + "</div>" : "";
    var also = "";
    var anns = sortedAnnouncements(ev);
    if (anns.length > 1) {
      var otherNames = [];
      anns.slice(1).forEach(function (a) {
        if (otherNames.indexOf(a.authority) === -1) otherNames.push(a.authority);
      });
      also = '<div class="announce">Also announced by: ' + otherNames.map(esc).join("; ") + "</div>";
    }
    var via = [];
    if (state.place && ev.place !== state.place) {
      via = via.concat(anns.filter(function (a) { return a.jurisdiction === state.place; }));
    }
    var viaLine = "";
    if (via.length) {
      var viaNames = [];
      via.forEach(function (a) { if (viaNames.indexOf(a.authority) === -1) viaNames.push(a.authority); });
      viaLine = '<div class="announce match-note">Also announced by ' + viaNames.map(esc).join("; ") + "</div>";
    } else if (state.place && state.place !== "US" && state.includeNational && isUSPlace(state.place) &&
               ev.scope === "us" && (ev.kind === "president" || ev.kind === "observance") && ev.place !== state.place) {
      viaLine = '<div class="announce match-note">National order — applies nationwide, including ' + esc(placeName(state.place)) + "</div>";
    }
    var notes = ev.notes ? '<details><summary>Details &amp; notes</summary><div class="notes">' + esc(ev.notes) + "</div></details>" : "";
    var scopeText = ev.scopeText ? '<div class="scope-text">' + esc(ev.scopeText) + "</div>" : "";
    var srcLabel = sourceLinkLabel(ev.sourceType);
    var source = ev.sourceUrl ? '<div class="source">Source (' + esc(ev.sourceType || "official") + '): <a href="' + esc(ev.sourceUrl) + '" rel="noopener" aria-label="' + esc(srcLabel.charAt(0).toUpperCase() + srcLabel.slice(1) + " for " + (ev.title || ev.name)) + '">' + srcLabel + "</a></div>" : "";
    var actions = '<div class="card-actions">' +
      '<button type="button" class="mini-btn" data-act="copy" data-ev="' + esc(ev.id) + '">Copy notice</button>' +
      '<button type="button" class="mini-btn" data-act="cal" data-ev="' + esc(ev.id) + '" aria-expanded="false">Add to calendar</button>' +
      '<span class="cal-menu" hidden></span></div>';
    return '<article class="event' + (section === "current" ? " current" : "") + '" data-ev="' + esc(ev.id) + '">' +
      '<h3><a class="ev-link" href="event/' + esc(ev.slug) + '">' + esc(ev.title || ev.name) + "</a></h3>" +
      (ev.subtitle ? '<div class="event-sub">' + esc(ev.subtitle) + "</div>" : "") +
      '<div class="meta"><span class="who">' + who + '</span> · ' + place + "</div>" +
      '<div class="dates">' + windowText(ev) + "</div>" + applies +
      scopeText + '<div class="chips">' + chips + "</div>" + viaLine + also + notes + source + actions +
      "</article>";
  }

  function viewPlaceName() {
    if (state.scope === "intl") {
      if (state.territory) return state.territory + ", " + state.country;
      return state.country || "this view";
    }
    return state.place ? placeName(state.place) : "the United States";
  }

  /* Terminology (Bill, 2026-12-10): the covered Commonwealth
     countries officially say "half-mast"; everything else defaults
     to "half-staff", the Flag Code's term. Mirrors the generator's
     term_for(). */
  var HALF_MAST_COUNTRIES = ["Canada", "Australia", "United Kingdom", "New Zealand",
    "Netherlands", "Germany", "Ireland", "India", "Philippines", "South Africa",
    "Singapore"];
  function termFor(country) {
    return HALF_MAST_COUNTRIES.indexOf(country || "") !== -1 ? "half-mast" : "half-staff";
  }
  function viewTerm() {
    return state.scope === "intl" && state.country ? termFor(state.country) : "half-staff";
  }

  function emptyCard(section) {
    var today = DATA.meta.generated;
    var msg = section === "current"
      ? "No active " + viewTerm() + " orders for " + esc(viewPlaceName()) + " as of " + esc(today) + "."
      : "No announced lowerings starting in the next 30 days for " + esc(viewPlaceName()) + " as of " + esc(today) + ".";
    return '<div class="empty-card"><p>' + msg + '</p><p class="empty-actions">' +
      '<a class="mini-btn link-btn" href="#recent">Jump to Recent</a>' +
      '<button type="button" class="mini-btn" data-act="reset">Reset filters</button></p></div>';
  }

  function renderSection(id, list, section) {
    var el = document.getElementById(id);
    var shown = list.filter(matches);
    document.querySelector("#" + id + "-count").textContent = shown.length ? "(" + shown.length + ")" : "";
    if (shown.length) {
      el.innerHTML = shown.map(function (e) { return eventCard(e, section); }).join("");
    } else if (section === "current" || section === "upcoming") {
      el.innerHTML = emptyCard(section);
    } else {
      el.innerHTML = '<p class="empty">No events in this view.</p>';
    }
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

  /* Filtered Past Year rollups — rebuilt from the filtered
     announcements/events when any filter is active, grouped BY
     PLACE (Bill's standing decision, 2026-12-10): U.S. by
     state/territory jurisdiction, international by country →
     territory. Tally semantics preserved: each announcement is
     credited to the place whose authority issued it, including a
     governor's echoes of higher-level orders and a local issuer's
     announcements credited to its state. */
  function announcementPasses(ev, a) {
    if (state.place && a.jurisdiction !== state.place) {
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
      /* Occurrence records are not announcements: they are never
         counted in a filtered tally and never fabricate one. */
      if (ev.kind === "observance") return;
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
      if (ev.kind === "observance") return;
      if (!intlEventPasses(ev)) return;
      if (ev.scope === "us") {
        var anns = (ev.announcements && ev.announcements.length) ? ev.announcements : [{
          jurisdiction: ev.place, start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
        }];
        anns.forEach(function (a) {
          var terr = a.jurisdiction && a.jurisdiction !== "US" ? a.jurisdiction : "";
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
    return !place || place === "US" ? "Nationwide" : placeName(place);
  }

  function usRollupHTML(r, openPlace) {
    var open = openPlace !== null && (r.place || "") === openPlace;
    return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
      '<span class="r-name">' + esc(placeRowLabel(r.place)) + "</span>" +
      '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at " + termFor("United States") + "</span>" +
      "</summary>" + '<div class="drill">' + drillEvents(r.events) + "</div></details>";
  }

  function intlRollupHTML(c, openKey) {
    var groups = c.territories.map(function (t) {
      var open = openKey !== null && openKey === (c.country + "|" + (t.territory || ""));
      return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
        '<span class="r-name">' + esc(t.label || t.territory || "Nationwide") + "</span>" +
        '<span class="r-nums">' + t.count + (t.count === 1 ? " event" : " events") + " · " + t.days + " days at " + termFor(c.country) + "</span>" +
        "</summary>" + '<div class="drill">' + drillEvents(t.events) + "</div></details>";
    }).join("");
    return '<div class="country-head"><h3>' + esc(c.country) + '</h3>' +
      '<span class="r-nums">' + c.count + (c.count === 1 ? " event" : " events") + " · " + c.days + " days at " + termFor(c.country) + "</span></div>" + groups;
  }

  var NO_MATCH_NOTE = '<p class="empty">No Past Year records match the current filters.</p>';

  function pastYearRows() {
    var usFiltered = state.scope === "us" && !!(state.place || state.category || state.q);
    var intlFiltered = state.scope === "intl" &&
      !!(state.country || state.territory || state.category || state.q);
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
    if (py.us) {
      var usOpen = singleUSPlace(py.us);
      usEl.innerHTML = py.us.length ? py.us.map(function (r) { return usRollupHTML(r, usOpen); }).join("") : (py.usFiltered ? NO_MATCH_NOTE : "");
    }
    if (py.intl) {
      var intlOpen = singleIntlPlace(py.intl);
      intlEl.innerHTML = py.intl.length ? py.intl.map(function (c) { return intlRollupHTML(c, intlOpen); }).join("") : (py.intlFiltered ? NO_MATCH_NOTE : "");
    }
  }

  /* Subscribe popover: the feed matching the unified filter state
     exactly, resolved through the generator's feed map — place,
     territory, category, and the national toggle; search text never
     defines a feed. If a combination has no minted feed, the links
     fall back to the most specific single-dimension slice that
     exists, labeled as that slice. Endpoints are unchanged. */
  var SITE_HOST = "flagregister.com";
  function catLabel(k) { return DATA.meta.categories[k] || k; }
  function comboFeed(key, label) {
    var c = (DATA.feeds.combos || {})[key];
    return c ? { rss: c.rss, ics: c.ics, calname: c.calname, label: label } : null;
  }
  function stateFeed(code, includeNational) {
    var s = DATA.feeds.states && DATA.feeds.states[code];
    if (!s) return null;
    return includeNational
      ? { rss: s.rss, ics: s.ics, calname: s.calname, label: placeName(code) + (code === "US" ? "" : " (incl. national)") }
      : { rss: s.rssOnly, ics: s.icsOnly, calname: s.calnameOnly, label: placeName(code) + " (state orders only)" };
  }
  function categoryFeed(key) {
    var c = DATA.feeds.categories && DATA.feeds.categories[key];
    return c ? { rss: c.rss, ics: c.ics, calname: c.calname, label: catLabel(key) } : null;
  }
  function countryFeed(name) {
    var c = DATA.feeds.countries && DATA.feeds.countries[name];
    return c ? { rss: c.rss, ics: c.ics, calname: c.calname, label: name } : null;
  }
  function currentFeed() {
    var F = DATA.feeds;
    if (!F) return null;
    if (state.scope === "intl") {
      if (state.country === "United States" && state.territory) {
        var usf = stateFeed(state.territory, true);
        if (usf) return { rss: usf.rss, ics: usf.ics, calname: usf.calname, label: "United States · " + placeName(state.territory) };
      }
      if (state.country && state.territory) {
        var tf = comboFeed("T|" + state.country + "|" + state.territory + "|",
          state.country + " · " + state.territory);
        if (tf) return tf;
      }
      if (state.country) {
        var nf = countryFeed(state.country);
        if (nf) return nf;
      }
      if (state.category) {
        var cf = categoryFeed(state.category);
        if (cf) return cf;
      }
      return F.international ? { rss: F.international.rss, ics: F.international.ics, calname: F.international.calname, label: "International (incl. United States)" } : null;
    }
    var vtag = state.includeNational ? "on" : "only";
    if (state.place && state.category) {
      var sf = comboFeed("S|" + vtag + "|" + state.place + "|" + state.category,
        placeName(state.place) + " · " + catLabel(state.category) +
        (state.includeNational ? "" : " (state orders only)"));
      if (sf) return sf;
    }
    if (state.place) {
      var pf = stateFeed(state.place, state.includeNational);
      if (pf) return pf;
    }
    if (state.category) {
      var gf = categoryFeed(state.category);
      if (gf) return gf;
    }
    return F.us ? { rss: F.us.rss, ics: F.us.ics, calname: F.us.calname, label: "United States" } : null;
  }

  function renderSubscribe() {
    var f = currentFeed();
    if (!f) return;
    document.getElementById("sub-label").textContent = f.label;
    document.getElementById("sub-rss-url").textContent = "https://" + SITE_HOST + "/" + f.rss;
    document.getElementById("sub-ics-url").textContent = "https://" + SITE_HOST + "/" + f.ics;
    document.getElementById("sub-rss-link").setAttribute("href", f.rss);
    var webcal = "webcal://" + SITE_HOST + "/" + f.ics;
    document.getElementById("sub-cal").setAttribute("href", webcal);
    /* Outlook has no desktop-app subscribe scheme — Outlook for Mac
       errors "unknown host in url" on webcal:// links — so the
       Outlook buttons use Microsoft's addfromweb route on Outlook on
       the web, with the webcal form of the current feed and the
       feed's own X-WR-CALNAME as the calendar name; the subscription
       then syncs to the Outlook app. */
    var calName = f.calname || ("Flag Register — " + f.label);
    var outlookQuery = "?url=" + encodeURIComponent(webcal) + "&name=" + encodeURIComponent(calName);
    document.getElementById("sub-outlook-personal").setAttribute(
      "href", "https://outlook.live.com/calendar/0/addfromweb/" + outlookQuery);
    document.getElementById("sub-outlook-work").setAttribute(
      "href", "https://outlook.office.com/calendar/0/addfromweb/" + outlookQuery);
  }

  function anyFilterActive() {
    return state.scope !== "us" || !!state.place || !!state.country || !!state.territory ||
      !!state.category || !!state.q || !state.includeNational;
  }

  /* URL sync (Phase 2 §4): the filter state lives in the query
     string, so a shared link reproduces the view; the title and
     meta description follow the view. replaceState keeps the
     address current without piling up history entries. */
  var BASE_TITLE = "Flag Register — The official record of every flag lowering — and why";
  function syncUrl(first) {
    var p = new URLSearchParams();
    if (state.scope !== "us") p.set("scope", state.scope);
    if (state.scope === "us" && state.place) p.set("state", state.place);
    if (state.scope === "intl" && state.country) p.set("country", state.country);
    if (state.scope === "intl" && state.territory) p.set("territory", state.territory);
    if (state.category) p.set("category", state.category);
    if (state.q) p.set("q", state.q);
    if (!state.includeNational) p.set("nat", "0");
    var qs = p.toString();
    if (!first && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", qs ? "?" + qs : window.location.pathname);
    }
    var view = viewPlaceName();
    var isDefault = !anyFilterActive();
    document.title = isDefault ? BASE_TITLE : "Flag Register — " + view;
    var meta = document.querySelector('meta[name="description"]');
    if (meta) {
      meta.setAttribute("content", isDefault
        ? "Flag Register is the record of U.S. and international half-staff (half-mast) flag orders: presidential proclamations, governors' orders, and official flag notices, verified from official sources first."
        : (viewTerm() === "half-mast" ? "Half-mast" : "Half-staff") + " flag orders for " + view + " — current, upcoming, recent, and the past year, verified from official sources. Flag Register: The official record of every flag lowering — and why.");
    }
  }

  /* Preference cookie (Change 4, as amended): the last-used
     filters are saved on every render and restored on load only
     when the URL carries no filter parameters (a shared link
     always wins). Only place and filter values are stored; the
     search text is not. MANUAL changes also write the shared
     location (FRPrefs.setLocation) so a pick here becomes the
     default on the calendar, flag-code, and widget surfaces —
     the component's touched flag is what distinguishes a manual
     change from the initial restore render, so a restored or
     bootstrap-applied view is never re-marked "manual". A view the URL dictated
     (shared link or deep link) is not the visitor's own context:
     merely viewing it never rewrites the cookie — persisting
     resumes with the visitor's first manual change. (The
     hadFilterParams / deepId flags are assigned in the init
     block below, before the first render, so reading them here
     is safe.) */
  var lastSavedPrefs = "";
  function savePrefs() {
    if (!window.FRPrefs) return;
    if ((hadFilterParams || deepId) && !F.isTouched()) return;
    var filters = { scope: state.scope, place: state.usPlace || "",
      country: state.country, territory: state.territory,
      category: state.category, nat: state.includeNational };
    var key = JSON.stringify(filters);
    if (key === lastSavedPrefs) return;
    lastSavedPrefs = key;
    window.FRPrefs.set({ filters: filters });
    if (!F.isTouched() || !window.FRGeo) return;
    if (state.scope === "us") {
      window.FRPrefs.setLocation({ country: "us",
        usState: state.usPlace || null, source: "manual" });
    } else if (state.country && window.FRGeo.nameToCode[state.country]) {
      window.FRPrefs.setLocation({
        country: window.FRGeo.nameToCode[state.country],
        usState: null, source: "manual" });
    }
  }

  function render(first) {
    state.place = state.scope === "us" ? state.usPlace : "";
    savePrefs();
    var py = pastYearRows();
    renderSection("list-current", DATA.sections.current, "current");
    renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
    renderSection("list-recent", DATA.sections.recent, "recent");
    renderPastYear(py);
    renderSubscribe();
    syncUrl(first);
  }

  /* Card actions: Copy notice and Add to calendar, wired by
     delegation so the pre-rendered cards work before any
     re-render. */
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

  function noticeText(ev) {
    var place = ev.scope === "us"
      ? (ev.place && ev.place !== "US" ? placeName(ev.place) + ", United States" : "United States (nationwide)")
      : (ev.country + (ev.territory ? " — " + ev.territory : ""));
    if (ev.appliesTo) place = ev.appliesTo + " (" + place + ")";
    var lines = ["FLAG AT " + (termFor(ev.country) === "half-mast" ? "HALF-MAST" : "HALF-STAFF") + " — " + (ev.title || ev.name)];
    if (ev.subtitle) lines.push(ev.subtitle);
    lines.push("Ordered by: " + ev.authority + (ev.authorityName ? " — " + ev.authorityName : ""));
    lines.push("Applies to: " + place);
    lines.push("Dates: " + fmtDate(ev.start || ev.startRecorded) + " – " + fmtDate(ev.effEnd || ev.end) +
      (ev.endAssumed ? " (end date assumed)" : ev.endUnconfirmed ? " (end date unconfirmed)" :
       ev.endInterment ? " (until interment)" : ""));
    if (ev.sourceUrl) lines.push("Official source: " + ev.sourceUrl);
    lines.push("Flag Register: https://flagregister.com/event/" + ev.slug);
    return lines.join("\n");
  }

  function ymd(iso) { return String(iso || "").replace(/-/g, ""); }
  function nextDay(iso) {
    var p = String(iso).split("-");
    var t = Date.UTC(+p[0], +p[1] - 1, +p[2]) + 86400000;
    var dt = new Date(t);
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return dt.getUTCFullYear() + pad(dt.getUTCMonth() + 1) + pad(dt.getUTCDate());
  }
  function calMenuHTML(ev) {
    var start = ev.start || ev.startRecorded;
    var end = ev.effEnd || ev.end || start;
    var title = encodeURIComponent("Flag at " + termFor(ev.country) + " — " + (ev.title || ev.name));
    var details = encodeURIComponent(noticeText(ev));
    var g = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + title +
      "&dates=" + ymd(start) + "/" + nextDay(end) + "&details=" + details;
    var o = "https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent" +
      "&subject=" + title + "&startdt=" + start + "T00:00:00&enddt=" + nextDay(end).replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3") + "T00:00:00&body=" + details;
    return '<a href="' + g + '" target="_blank" rel="noopener">Google Calendar</a> ' +
      '<a href="' + o + '" target="_blank" rel="noopener">Outlook</a> ' +
      '<a href="#" data-act="ics">Download .ics</a>';
  }
  function icsFor(ev) {
    var start = ev.start || ev.startRecorded;
    var end = ev.effEnd || ev.end || start;
    function escI(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Flag Register//Event//EN",
      "BEGIN:VEVENT", "UID:" + ev.id + "@flagregister.com", "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + ymd(start), "DTEND;VALUE=DATE:" + nextDay(end),
      "SUMMARY:" + escI("Flag at " + termFor(ev.country) + " — " + (ev.title || ev.name)),
      "DESCRIPTION:" + escI(noticeText(ev)),
      "URL:https://flagregister.com/event/" + ev.slug,
      "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-act]") : null;
    if (!btn) return;
    var act = btn.getAttribute("data-act");
    if (act === "reset") { F.reset(); return; }
    var evId = btn.getAttribute("data-ev") || "";
    if (!evId && act === "ics") {
      /* The menu's Download .ics anchor carries no data-ev of its
         own; resolve the event from the Add to calendar button in
         the same action row. (Without this, the lookup below got
         "" and the download silently did nothing.) */
      var row = btn.closest(".card-actions");
      var calBtn = row && row.querySelector('[data-act="cal"]');
      if (calBtn) evId = calBtn.getAttribute("data-ev") || "";
    }
    var ev = findEvent(evId);
    if (!ev) return;
    if (act === "copy") {
      var text = noticeText(ev);
      var done = function () {
        var old = btn.textContent; btn.textContent = "Copied";
        setTimeout(function () { btn.textContent = old; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, done);
      } else {
        var ta = document.createElement("textarea");
        ta.value = text; document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); } catch (err) {}
        document.body.removeChild(ta); done();
      }
    } else if (act === "cal") {
      var menu = btn.parentElement.querySelector(".cal-menu");
      var open = !menu.hidden;
      document.querySelectorAll(".cal-menu").forEach(function (m) { m.hidden = true; });
      document.querySelectorAll('[data-act="cal"]').forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
      if (!open) {
        menu.innerHTML = calMenuHTML(ev);
        menu.hidden = false;
        btn.setAttribute("aria-expanded", "true");
      }
    } else if (act === "ics") {
      e.preventDefault();
      var blob = new Blob([icsFor(ev)], { type: "text/calendar" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "flag-register-" + ev.id + ".ics";
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    }
  });

  /* The filter controls are wired by the FRPlace component
     (it owns the panel); what remains here is the Escape
     handling for the transient layers and the Subscribe
     popover's copy buttons. */
  /* Escape closes the transient layers — the Subscribe popover,
     the More-filters drawer, and any open Add-to-calendar menu —
     and returns focus to the control that opened the layer
     (accessibility pass, 2026-12-10). */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" && e.key !== "Esc") return;
    var menu = document.querySelector(".cal-menu:not([hidden])");
    if (menu) {
      var mbtn = menu.parentElement.querySelector('[data-act="cal"]');
      menu.hidden = true;
      if (mbtn) { mbtn.setAttribute("aria-expanded", "false"); mbtn.focus(); }
      return;
    }
    var pop = document.getElementById("sub-popover");
    if (pop && !pop.hidden) {
      pop.hidden = true;
      var sbtn = document.getElementById("btn-subscribe");
      sbtn.setAttribute("aria-expanded", "false");
      sbtn.focus();
      return;
    }
    var drawer = document.getElementById("more-drawer");
    if (drawer && !drawer.hidden) {
      drawer.hidden = true;
      var dbtn = document.getElementById("btn-more");
      dbtn.setAttribute("aria-expanded", "false");
      dbtn.focus();
    }
  });
  function copyFrom(id, btn) {
    var text = document.getElementById(id).textContent;
    var done = function () {
      var old = btn.textContent; btn.textContent = "Copied";
      setTimeout(function () { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    }
  }
  document.getElementById("copy-rss").addEventListener("click", function () { copyFrom("sub-rss-url", this); });
  document.getElementById("copy-ics").addEventListener("click", function () { copyFrom("sub-ics-url", this); });

  /* Init: URL parameters first (a shared link reproduces its
     view), then the ?event= deep link (feed descriptions and
     event pages link back with it; event pages are canonical now,
     the deep link remains as a fallback). */
  var deepId = "";
  var hadFilterParams = false;
  try {
    var params = new URLSearchParams(window.location.search || "");
    ["scope", "state", "country", "territory", "category", "q", "nat"].forEach(function (k) {
      if (params.get(k) !== null) hadFilterParams = true;
    });
    if (params.get("scope") === "intl") state.scope = "intl";
    if (params.get("state")) state.usPlace = params.get("state");
    if (params.get("country")) state.country = params.get("country");
    if (params.get("territory")) state.territory = params.get("territory");
    if (params.get("category")) state.category = params.get("category");
    if (params.get("q")) state.q = params.get("q");
    if (params.get("nat") === "0") state.includeNational = false;
    deepId = params.get("event") || "";
    if (!deepId && window.location.hash && window.location.hash.indexOf("#event-") === 0) {
      deepId = decodeURIComponent(window.location.hash.slice(7));
    }
  } catch (err) { deepId = ""; }
  if (deepId) {
    var target = findEvent(deepId);
    if (target && target.scope === "intl") { state.scope = "intl"; state.country = target.country; }
    else if (target) { state.scope = "us"; }
  }
  /* Cookie restore (Change 4; precedence fixed by Bill,
     2026-12-10): only when the URL said nothing — no filter
     parameters and no deep link. The SHARED LOCATION governs the
     geographic view: it is the one location every surface
     writes (the calendar and flag-code country switchers, the
     widget picker, this page's own manual picks, and the
     first-visit bootstrap), so it — not the saved filters —
     decides where the register opens. Restoring geography from
     the saved filters was the bug Bill hit: pick Australia on
     the calendar, and the register still opened on its own
     stale saved scope/place. The saved filters contribute only
     the non-geographic fields (category, the national-inclusion
     toggle) plus a territory, and the territory only when it
     belongs to the governing country. Geographic filter values
     that disagree with the shared location are stale — ignored
     here, and overwritten by savePrefs on the first render so
     they stop disagreeing. Only a cookie carrying no shared
     location at all (written before the location fields
     existed) falls back to the saved filters' geography, so it
     still restores its last view. */
  if (!hadFilterParams && !deepId && window.FRPrefs) {
    var prefs = window.FRPrefs.get() || {};
    var saved = prefs.filters || {};
    if (saved.category) state.category = saved.category;
    if (saved.nat === false) state.includeNational = false;
    var locName = (prefs.country && window.FRGeo)
      ? window.FRGeo.countryNames[prefs.country] : null;
    if (locName && prefs.country === "us") {
      state.scope = "us";
      state.usPlace = prefs.usState || "";
      state.country = "";
      state.territory = "";
    } else if (locName) {
      state.scope = "intl";
      state.country = locName;
      state.usPlace = "";
      state.territory = (saved.scope === "intl" && saved.country === locName)
        ? (saved.territory || "") : "";
    } else {
      if (saved.scope === "intl") state.scope = "intl";
      if (saved.place) state.usPlace = saved.place;
      if (saved.country) state.country = saved.country;
      if (saved.territory) state.territory = saved.territory;
    }
  }
  /* Build the shared dialog component over the state resolved
     above: it fills the controls (opening the More-filters
     drawer first when a restored category/search calls for
     it), wires them, and reports every change back here for
     rendering and persistence. A "locate" change additionally
     writes the shared location with source "geo" AFTER the
     render — the render's own savePrefs pass would otherwise
     re-mark it "manual" — exactly as the hand-rolled locate
     this replaces always did. */
  F = window.FRPlace.createFilter({
    places: {
      us: ((DATA.filters && DATA.filters.us && DATA.filters.us.places) || [])
        .map(function (c) { return { code: c }; }),
      intlCountries: (DATA.filters && DATA.filters.intl && DATA.filters.intl.places) || [],
      territoriesByCountry: (DATA.filters && DATA.filters.intl &&
        DATA.filters.intl.territoriesByCountry) || {}
    },
    features: { nat: true, more: true, subscribe: true },
    allowAllUs: true, allowAllIntl: true, defaultUsPlace: "",
    initial: state,
    placeName: placeName,
    categoryLabel: function (k) { return DATA.meta.categories[k] || k; },
    onChange: function (st, reason, extra) {
      render();
      if (reason === "locate" && extra && extra.loc && window.FRPrefs) {
        window.FRPrefs.setLocation({ country: extra.loc.country,
          usState: extra.loc.usState || null, source: "geo" }, { attempted: true });
      }
    }
  });
  render(true);
  /* Location bootstrap (amended Change 4): when the shared
     bootstrap resolves a first-visit location, apply it here —
     unless the URL spoke (parameters or a deep link) or the
     visitor has already taken the controls. */
  window.addEventListener("fr-location", function (e) {
    if (hadFilterParams || deepId || F.isTouched()) return;
    /* The component's single location transition — the same
       one "Use my location" takes — so a bootstrap-resolved
       location reconciles every control too. */
    F.applyLocation((e && e.detail) || {});
  });
  if (deepId) {
    var nodes = document.querySelectorAll('[data-ev="' + deepId + '"]');
    if (nodes && nodes.length) {
      var el = nodes[0];
      var p = el.parentElement;
      while (p) { if (p.tagName === "DETAILS") p.open = true; p = p.parentElement; }
      if (el.classList) el.classList.add("deep-linked");
      if (el.scrollIntoView) el.scrollIntoView({ block: "center" });
    }
  }
})();
