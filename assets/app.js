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
 */
(function () {
  "use strict";
  var DATA = window.FLAG_REGISTER_DATA;
  var state = { scope: "us", place: "", country: "", territory: "",
    category: "", q: "", includeNational: true };
  var sel = { usPlace: "" }; // the U.S. place selection, kept across scope switches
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
    var chips = '<span class="chip">' + esc(DATA.meta.categories[ev.category] || ev.category) + "</span>" +
      '<span class="pill certainty">' + esc(certaintyOf(ev)) + "</span>" +
      '<span class="pill level">' + esc(levelOf(ev)) + "</span>" +
      (ev.kind === "observance" ? '<span class="pill observance">Annual observance</span>' : "");
    var applies = ev.appliesTo ? '<div class="applies">Applies to ' + esc(ev.appliesTo) + "</div>" : "";
    var also = "";
    if (ev.announcements && ev.announcements.length > 1) {
      var others = ev.announcements.slice(1).map(function (a) { return esc(a.authority); }).join("; ");
      also = '<div class="announce">Also announced by: ' + others + "</div>";
    }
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
               ev.scope === "us" && (ev.kind === "president" || ev.kind === "observance") && ev.place !== state.place) {
      viaLine = '<div class="announce match-note">National order — applies nationwide, including ' + esc(placeName(state.place)) + "</div>";
    }
    var notes = ev.notes ? '<details><summary>Details &amp; notes</summary><div class="notes">' + esc(ev.notes) + "</div></details>" : "";
    var scopeText = ev.scopeText ? '<div class="scope-text">' + esc(ev.scopeText) + "</div>" : "";
    var source = ev.sourceUrl ? '<div class="source">Source (' + esc(ev.sourceType || "official") + '): <a href="' + esc(ev.sourceUrl) + '" rel="noopener">official record</a></div>' : "";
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
  var HALF_MAST_COUNTRIES = ["Canada", "Australia", "United Kingdom", "New Zealand"];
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

  /* Filter controls. Dropdown contents come from the generator's
     filter index, built from ALL events — never from the 30-day
     section windows. One Place selector serves both scopes: states
     and territories (codes) under United States; countries under
     International, with the cascading Territory selector under the
     country (disabled when the country has no subdivisions in the
     record). */
  function fillFilters() {
    var F = DATA.filters || {};
    var placeSel = document.getElementById("f-place");
    document.getElementById("f-place-label").textContent =
      state.scope === "intl" ? "Country / Territory" : "State / Territory";
    if (state.scope === "intl") {
      var countries = (F.intl ? F.intl.places : []);
      if (state.country && countries.indexOf(state.country) === -1) state.country = "";
      placeSel.innerHTML = '<option value="">All countries</option>' +
        countries.map(function (p) { return '<option' + (state.country === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
      placeSel.value = state.country;
    } else {
      var places = (F.us ? F.us.places : []);
      /* The U.S. selection lives in sel.usPlace and is only copied
         into state.place by render(); read it here directly so the
         rebuilt dropdown always shows the live selection. (This is
         what "Use my location" missed: it set sel.usPlace and
         called fillFilters() before render() had synced
         state.place, so the rebuilt options marked the stale
         value and the dropdown stayed on "All states".) A
         jurisdiction with no records yet — reachable via location
         or a shared link — is appended so it can still be shown
         selected instead of leaving the control stale. */
      var cur = sel.usPlace || "";
      if (cur && places.indexOf(cur) === -1) places = places.concat([cur]);
      placeSel.innerHTML = '<option value="">All states</option>' +
        places.map(function (p) { return '<option' + (cur === p ? " selected" : "") + ' value="' + esc(p) + '">' + esc(p) + "</option>"; }).join("");
      placeSel.value = cur;
    }
    var terrWrap = document.getElementById("terr-wrap");
    var terrSel = document.getElementById("f-territory");
    if (state.scope === "intl") {
      terrWrap.hidden = false;
      var terrs = (state.country && F.intl && F.intl.territoriesByCountry &&
        F.intl.territoriesByCountry[state.country]) || [];
      if (state.territory && terrs.indexOf(state.territory) === -1) state.territory = "";
      terrSel.disabled = !terrs.length;
      terrSel.innerHTML = '<option value="">' +
        (terrs.length ? "All territories" : (state.country ? "No territories in the record" : "Select a country first")) +
        "</option>" +
        terrs.map(function (t) { return '<option' + (state.territory === t ? " selected" : "") + ' value="' + esc(t) + '">' + esc(t) + "</option>"; }).join("");
    } else {
      terrWrap.hidden = true;
      /* The territory cascade belongs to International only.
         Empty the select while the scope is U.S. so the hidden
         control can never hold a stale territory from the other
         scope (it is rebuilt from state if the scope switches
         back). */
      terrSel.innerHTML = "";
      terrSel.value = "";
    }
    document.getElementById("btn-locate").style.display = state.scope === "us" ? "" : "none";
    document.querySelectorAll(".scope-switch button").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-scope") === state.scope ? "true" : "false");
    });
    document.getElementById("f-category").value = state.category;
    document.getElementById("f-q").value = state.q;
    document.getElementById("f-nat").checked = state.includeNational;
  }

  function anyFilterActive() {
    return state.scope !== "us" || !!state.place || !!state.country || !!state.territory ||
      !!state.category || !!state.q || !state.includeNational;
  }

  function renderChrome() {
    var bits = [state.scope === "intl" ? "International (United States included)" : "United States"];
    if (state.scope === "intl" && state.country) bits.push(esc(state.country));
    if (state.scope === "intl" && state.territory) bits.push(esc(state.territory));
    if (state.scope === "us" && state.place) {
      bits.push(state.place === "US" ? "nationwide"
        : esc(placeName(state.place)) + (state.includeNational ? " (including national events)" : " (state orders only)"));
    }
    if (state.category) bits.push(esc(DATA.meta.categories[state.category] || state.category));
    if (state.q) bits.push('search &ldquo;' + esc(state.q) + "&rdquo;");
    document.getElementById("view-summary").innerHTML =
      "<strong>Now showing:</strong> " + bits.join(" · ") + ".";
    document.getElementById("btn-reset").hidden = !anyFilterActive();
    var natWrap = document.getElementById("nat-wrap");
    natWrap.hidden = !(state.scope === "us" && state.place && state.place !== "US" && isUSPlace(state.place));
  }

  /* URL sync (Phase 2 §4): the filter state lives in the query
     string, so a shared link reproduces the view; the title and
     meta description follow the view. replaceState keeps the
     address current without piling up history entries. */
  var BASE_TITLE = "Flag Register — Every lowering, on the record";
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
        : (viewTerm() === "half-mast" ? "Half-mast" : "Half-staff") + " flag orders for " + view + " — current, upcoming, recent, and the past year, verified from official sources. Flag Register: every lowering, on the record.");
    }
  }

  /* Preference cookie (Change 4, as amended): the last-used
     filters are saved on every render and restored on load only
     when the URL carries no filter parameters (a shared link
     always wins). Only place and filter values are stored; the
     search text is not. MANUAL changes also write the shared
     location (FRPrefs.setLocation) so a pick here becomes the
     default on the calendar, flag-code, and widget surfaces —
     userTouched is what distinguishes a manual change from the
     initial restore render, so a restored or bootstrap-applied
     view is never re-marked "manual". A view the URL dictated
     (shared link or deep link) is not the visitor's own context:
     merely viewing it never rewrites the cookie — persisting
     resumes with the visitor's first manual change. (The
     hadFilterParams / deepId flags are assigned in the init
     block below, before the first render, so reading them here
     is safe.) */
  var userTouched = false;
  var lastSavedPrefs = "";
  function savePrefs() {
    if (!window.FRPrefs) return;
    if ((hadFilterParams || deepId) && !userTouched) return;
    var filters = { scope: state.scope, place: sel.usPlace || "",
      country: state.country, territory: state.territory,
      category: state.category, nat: state.includeNational };
    var key = JSON.stringify(filters);
    if (key === lastSavedPrefs) return;
    lastSavedPrefs = key;
    window.FRPrefs.set({ filters: filters });
    if (!userTouched || !window.FRGeo) return;
    if (state.scope === "us") {
      window.FRPrefs.setLocation({ country: "us",
        usState: sel.usPlace || null, source: "manual" });
    } else if (state.country && window.FRGeo.nameToCode[state.country]) {
      window.FRPrefs.setLocation({
        country: window.FRGeo.nameToCode[state.country],
        usState: null, source: "manual" });
    }
  }

  function render(first) {
    state.place = state.scope === "us" ? sel.usPlace : "";
    savePrefs();
    var py = pastYearRows();
    renderSection("list-current", DATA.sections.current, "current");
    renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
    renderSection("list-recent", DATA.sections.recent, "recent");
    renderPastYear(py);
    renderSubscribe();
    renderChrome();
    syncUrl(first);
  }

  function resetFilters() {
    userTouched = true;
    state.scope = "us"; sel.usPlace = ""; state.place = "";
    state.country = ""; state.territory = ""; state.category = "";
    state.q = ""; state.includeNational = true;
    fillFilters(); render();
  }

  /* The ONE transition for a resolved location — "Use my
     location" and the shared bootstrap's fr-location event both
     land here, so a location-driven change can never diverge
     from a manual scope/place change: every scope-dependent
     field moves together (scope, the U.S. place, the
     international country, AND the territory) before the
     controls are rebuilt and the view renders, so the controls,
     the rendered list, and — via savePrefs — the saved filters
     always agree. A resolved location carries no territory
     (geolocation resolves a country, and for the U.S. a state;
     nothing finer), so the territory resets to the resolved
     country's national view, and the other scope's fields are
     cleared. (This is where Bill's 2026-12-10 bug lived: the
     geo path set scope + place but left state.country and
     state.territory holding the previous International pick, so
     the territory control kept a selection the view had left.)
     Returns false when the location names no covered country. */
  function applyLocationView(loc) {
    if (!loc || !loc.country) return false;
    if (loc.country === "us") {
      state.scope = "us";
      sel.usPlace = loc.usState || "";
      state.country = "";
      state.territory = "";
    } else if (window.FRGeo && window.FRGeo.countryNames[loc.country]) {
      state.scope = "intl";
      state.country = window.FRGeo.countryNames[loc.country];
      state.territory = "";
    } else {
      return false;
    }
    fillFilters();
    render();
    return true;
  }

  /* "Use my location": browser geolocation matched approximately
     against state bounding boxes, client-side. It only sets the
     Place filter; a denial, an unavailable fix, or a point outside
     the U.S. produces a small inline note and never blocks the
     page. */
  var STATE_BBOX = {
    AL: [30.2, 35.0, -88.5, -84.9], AK: [51.2, 71.4, -179.9, -129.9], AZ: [31.3, 37.0, -114.8, -109.0],
    AR: [33.0, 36.5, -94.6, -89.6], CA: [32.5, 42.0, -124.4, -114.1], CO: [36.9, 41.0, -109.1, -102.0],
    CT: [40.9, 42.1, -73.7, -71.8], DE: [38.4, 39.9, -75.8, -75.0], DC: [38.8, 39.0, -77.1, -76.9],
    FL: [24.4, 31.0, -87.6, -79.8], GA: [30.4, 35.0, -85.6, -80.8], HI: [18.9, 22.2, -161.0, -154.8],
    ID: [42.0, 49.0, -117.2, -111.0], IL: [36.9, 42.5, -91.5, -87.5], IN: [37.8, 41.8, -88.1, -84.8],
    IA: [40.4, 43.5, -96.6, -91.1], KS: [37.0, 40.0, -102.1, -94.6], KY: [36.5, 39.2, -89.5, -82.0],
    LA: [28.9, 33.0, -94.1, -88.9], ME: [43.1, 47.5, -71.1, -66.9], MD: [37.9, 39.7, -79.5, -75.0],
    MA: [41.2, 42.9, -73.5, -69.9], MI: [41.7, 48.3, -90.4, -82.4], MN: [43.5, 49.4, -97.2, -89.5],
    MS: [30.2, 35.0, -91.7, -88.1], MO: [35.9, 40.6, -95.8, -89.1], MT: [44.4, 49.0, -116.1, -104.0],
    NE: [39.9, 43.0, -104.1, -95.3], NV: [35.0, 42.0, -120.0, -114.0], NH: [42.7, 45.3, -72.6, -70.6],
    NJ: [38.9, 41.4, -75.6, -73.9], NM: [31.3, 37.0, -109.1, -103.0], NY: [40.5, 45.0, -79.8, -71.9],
    NC: [33.8, 36.6, -84.3, -75.4], ND: [45.9, 49.0, -104.1, -96.6], OH: [38.4, 41.9, -84.8, -80.5],
    OK: [33.6, 37.0, -103.0, -94.4], OR: [42.0, 46.3, -124.2, -116.5], PA: [39.7, 42.3, -80.5, -74.7],
    RI: [41.3, 42.0, -71.9, -71.1], SC: [32.0, 35.2, -83.4, -78.5], SD: [42.5, 45.9, -104.1, -96.4],
    TN: [34.9, 36.7, -90.3, -81.6], TX: [25.8, 36.5, -106.6, -93.5], UT: [37.0, 42.0, -114.1, -109.0],
    VT: [42.7, 45.0, -73.4, -71.5], VA: [36.5, 39.5, -83.7, -75.2], WA: [45.5, 49.0, -124.7, -116.9],
    WV: [37.2, 40.6, -82.6, -77.7], WI: [42.5, 47.1, -92.9, -86.8], WY: [40.9, 45.0, -111.1, -104.0],
    AS: [-14.4, -14.2, -170.8, -169.4], GU: [13.2, 13.7, 144.6, 145.0], MP: [14.0, 20.6, 144.9, 146.1],
    PR: [17.9, 18.5, -67.3, -65.6], VI: [17.6, 18.4, -65.1, -64.6]
  };
  function locate() {
    var note = document.getElementById("locate-note");
    function say(msg) { note.textContent = msg; note.hidden = false; }
    if (!("geolocation" in navigator)) { say("Location is not available in this browser — pick a state from the list."); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      /* The shared resolver (prefs.js) is canonical; the local
         table below is the fallback if the helper failed to load. */
      var resolved = (window.FRGeo && window.FRGeo.resolveCoordinates)
        ? window.FRGeo.resolveCoordinates(lat, lng) : null;
      if (!resolved) {
        var found = "";
        Object.keys(STATE_BBOX).forEach(function (code) {
          var b = STATE_BBOX[code];
          if (lat >= b[0] && lat <= b[1] && lng >= b[2] && lng <= b[3]) found = code;
        });
        if (found) resolved = { country: "us", usState: found };
      }
      if (!resolved || !applyLocationView(resolved)) {
        say("That location is outside the United States in the record — pick a state from the list.");
        return;
      }
      userTouched = true;
      /* The shared location is written AFTER the view transition:
         the render above already saved the reconciled filters,
         and writing the geo location last keeps the cookie's
         source "geo" — savePrefs' own setLocation pass would
         otherwise re-mark it "manual" — with geography identical
         to what the controls now show. */
      if (window.FRPrefs) {
        window.FRPrefs.setLocation({ country: resolved.country,
          usState: resolved.usState || null, source: "geo" }, { attempted: true });
      }
      say("Showing " + (resolved.country === "us" && resolved.usState
        ? placeName(resolved.usState)
        : (window.FRGeo ? window.FRGeo.countryNames[resolved.country] : resolved.country)) +
        " — set from your approximate location.");
    }, function () {
      say("Location was not shared — pick a state from the list.");
    }, { timeout: 8000 });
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
    if (act === "reset") { resetFilters(); return; }
    var ev = findEvent(btn.getAttribute("data-ev") || "");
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

  /* Wiring */
  document.querySelectorAll(".scope-switch button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (state.scope !== btn.getAttribute("data-scope")) {
        userTouched = true;
        state.scope = btn.getAttribute("data-scope");
        fillFilters(); render();
      }
    });
  });
  document.getElementById("f-place").addEventListener("change", function (e) {
    userTouched = true;
    if (state.scope === "intl") { state.country = e.target.value; state.territory = ""; }
    else { sel.usPlace = e.target.value; }
    fillFilters(); render();
  });
  document.getElementById("f-territory").addEventListener("change", function (e) { userTouched = true; state.territory = e.target.value; render(); });
  document.getElementById("f-nat").addEventListener("change", function (e) { userTouched = true; state.includeNational = e.target.checked; render(); });
  document.getElementById("f-category").addEventListener("change", function (e) { userTouched = true; state.category = e.target.value; render(); });
  document.getElementById("f-q").addEventListener("input", function (e) { userTouched = true; state.q = e.target.value; render(); });
  document.getElementById("btn-reset").addEventListener("click", resetFilters);
  document.getElementById("btn-locate").addEventListener("click", locate);
  document.getElementById("btn-more").addEventListener("click", function () {
    var d = document.getElementById("more-drawer");
    var open = d.hidden;
    d.hidden = !open;
    this.setAttribute("aria-expanded", open ? "true" : "false");
  });
  document.getElementById("btn-subscribe").addEventListener("click", function () {
    var p = document.getElementById("sub-popover");
    var open = p.hidden;
    p.hidden = !open;
    this.setAttribute("aria-expanded", open ? "true" : "false");
  });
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
    if (params.get("state")) sel.usPlace = params.get("state");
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
      sel.usPlace = prefs.usState || "";
      state.country = "";
      state.territory = "";
    } else if (locName) {
      state.scope = "intl";
      state.country = locName;
      sel.usPlace = "";
      state.territory = (saved.scope === "intl" && saved.country === locName)
        ? (saved.territory || "") : "";
    } else {
      if (saved.scope === "intl") state.scope = "intl";
      if (saved.place) sel.usPlace = saved.place;
      if (saved.country) state.country = saved.country;
      if (saved.territory) state.territory = saved.territory;
    }
  }
  if (state.category || state.q) {
    document.getElementById("more-drawer").hidden = false;
    document.getElementById("btn-more").setAttribute("aria-expanded", "true");
  }
  fillFilters();
  render(true);
  /* Location bootstrap (amended Change 4): when the shared
     bootstrap resolves a first-visit location, apply it here —
     unless the URL spoke (parameters or a deep link) or the
     visitor has already taken the controls. */
  window.addEventListener("fr-location", function (e) {
    if (hadFilterParams || deepId || userTouched) return;
    /* The same single transition "Use my location" takes, so a
       bootstrap-resolved location reconciles every control too
       (this handler's U.S. branch used to leave the previous
       country/territory standing in state, exactly as the geo
       button's path did). */
    applyLocationView((e && e.detail) || {});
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
