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
 *
 * Header scene + day view (Bill, 2026-12-12): the register opens
 * with the selected place's flag scene — the widget scene's
 * visual language, rendered natively here (renderScene) — over
 * the full, uncapped list of active lowerings. A `date` URL
 * parameter (YYYY-MM-DD) switches the page to that single day:
 * the scene shows the day's flag state, the day's lowerings
 * list in full, and the Upcoming / Recent / Past Year sections
 * hide. The parameter is FULL-RANGE — any day the register's
 * records cover, from the oldest record through the occurrence
 * horizon, so the blog and the About stats can link specific
 * historical days — while the page's own day chooser is
 * deliberately tiny: Prev/Next steppers roaming today ± 7 days
 * only, the viewed day shown as text, no free-form date entry
 * (Bill, 2026-12-12: a really simple UI, and no random scrolling
 * through old dates by users or bots). The date is URL state
 * ONLY — it is never written to the preference cookie or any
 * saved state (savePrefs never sees it), so leaving the page
 * and returning without the parameter always lands on the live
 * view of today.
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

  /* Day view state (Bill, 2026-12-12): the viewed day as an ISO
     date string, or null for the live view of today. Parsed from
     the URL in the init block; dayClampedFrom holds the requested
     date when it fell outside the covered range and the view was
     clamped to the nearest covered day, so the banner can say so. */
  var dayDate = null;
  var dayClampedFrom = "";
  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];
  function parseIso(iso) {
    var p = String(iso).split("-");
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }
  function toIso(t) {
    var dt = new Date(t);
    function pad(n) { return (n < 10 ? "0" : "") + n; }
    return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate());
  }
  function addDaysIso(iso, n) { return toIso(parseIso(iso) + n * 86400000); }
  function validIso(iso) {
    return /^\d{4}-\d{2}-\d{2}$/.test(iso || "") && toIso(parseIso(iso)) === iso;
  }
  function fmtDateLong(iso) {
    var dt = new Date(parseIso(iso));
    return WEEKDAYS[dt.getUTCDay()] + ", " + MONTHS_LONG[dt.getUTCMonth()] + " " +
      dt.getUTCDate() + ", " + dt.getUTCFullYear();
  }
  /* A record covers a day when its window — start (or, for an
     unstated start, the recorded date) through its effective end —
     includes it. Mirrors the generator's section classification. */
  function coversDate(ev, iso) {
    var s = ev.start || ev.startRecorded;
    if (!s) return false;
    var e = ev.effEnd || ev.end || s;
    return s <= iso && iso <= e;
  }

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
    /* The Territory list's None entry (Bill, 2026-12-12): the
       value "none" (the shared vocabulary in placefilter.js)
       names the country/national-level records only — for the
       United States, the nationwide records; for any other
       country, the records carrying no territory. */
    if (state.territory === "none") {
      if (ev.scope === "us") return ev.place === "US";
      return !(ev.territories || []).length;
    }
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
    if (ev.pendingDate) {
      /* Date-pending (Bill, 2026-12-14): no fabricated dates — the
         announcement state plus the order's own time-of-day
         phrasing. Mirrors pending_window_text() in generate.py. */
      var phrase = "";
      if (ev.startTime && ev.endTime) phrase = ev.startTime + " to " + ev.endTime;
      else if (ev.endTime) phrase = ev.endTime;
      else if (ev.startTime) phrase = ev.startTime;
      return "Date to be announced" + (phrase ? " — half-staff " + esc(phrase) : "");
    }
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
    if (ev.pendingDate) return "Date to be announced";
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
    var presented = placeAnnouncement(ev);
    var v = presented ? announcementView(ev, presented) : ev;
    /* The card's display line is the PLACE the order applies
       to (Bill, 2026-12-18) — the record's place label — not
       the authority that issued it; the authority stays on the
       event's own page. In the international view the label
       names the country too ("Iowa, US", "Ontario, Canada").
       The pre-label place computation is the fallback for any
       record that predates the field. */
    var place;
    if (state.scope === "intl") {
      place = esc(scenePlaceIntl(ev));
    } else {
      place = ev.scope === "us" ? esc(placeName(v.place)) : esc(ev.country);
    }
    var label = esc(cardPlaceLabel(v)) || place;
    var cert = certaintyOf(v);
    var chips = '<span class="chip">' + esc(DATA.meta.categories[ev.category] || ev.category) + "</span>" +
      /* Certainty badge display rule (Bill, 2026-12-10): shown only
         when the end date is not Verified, so the exceptions stand
         out. Mirrors the generator's py_card rule. */
      (cert !== "Verified" ? '<span class="pill certainty">' + esc(cert) + "</span>" : "") +
      '<span class="pill level">' + esc(levelOf(ev)) + "</span>" +
      (ev.kind === "observance" ? '<span class="pill observance">Annual observance</span>' : "");
    var applies = v.appliesTo ? '<div class="applies">Applies to ' + esc(v.appliesTo) + "</div>" : "";
    var also = "";
    var anns = sortedAnnouncements(ev);
    /* With a per-place presentation, the "also" line lists every
       OTHER announcement (the record's lead included); without
       one it lists all but the lead, as before. */
    var others = presented ? anns.filter(function (a) { return a !== presented; }) : anns.slice(1);
    if (others.length) {
      var otherNames = [];
      others.forEach(function (a) {
        if (otherNames.indexOf(a.authority) === -1) otherNames.push(a.authority);
      });
      also = '<div class="announce">Also announced by: ' + otherNames.map(esc).join("; ") + "</div>";
    }
    var via = [];
    if (!presented && state.place && ev.place !== state.place) {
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
    var scopeText = v.scopeText ? '<div class="scope-text">' + esc(v.scopeText) + "</div>" : "";
    var srcLabel = sourceLinkLabel(v.sourceType);
    var source = v.sourceUrl ? '<div class="source">Source (' + esc(v.sourceType || "official") + '): <a href="' + esc(v.sourceUrl) + '" rel="noopener" aria-label="' + esc(srcLabel.charAt(0).toUpperCase() + srcLabel.slice(1) + " for " + (ev.title || ev.name)) + '">' + srcLabel + "</a></div>" : "";
    var actions = '<div class="card-actions">' +
      '<button type="button" class="mini-btn" data-act="copy" data-ev="' + esc(ev.id) + '">Copy notice</button>' +
      /* No Add to calendar for a date-pending record: there is no
         date to put on a calendar yet (Bill, 2026-12-14). */
      (ev.pendingDate ? "" :
        '<button type="button" class="mini-btn" data-act="cal" data-ev="' + esc(ev.id) + '" aria-expanded="false">Add to calendar</button>' +
        '<span class="cal-menu" hidden></span>') +
      '</div>';
    return '<article class="event' + (section === "current" ? " current" : "") + '" data-ev="' + esc(ev.id) + '">' +
      '<h3><a class="ev-link" href="event/' + esc(ev.slug) + '">' + esc(ev.title || ev.name) + "</a></h3>" +
      (ev.subtitle ? '<div class="event-sub">' + esc(ev.subtitle) + "</div>" : "") +
      '<div class="meta"><span class="who">' + label + "</span></div>" +
      '<div class="dates">' + windowText(v) + "</div>" + applies +
      scopeText + '<div class="chips">' + chips + "</div>" + viaLine + also + notes + source + actions +
      "</article>";
  }

  function viewPlaceName() {
    if (state.scope === "intl") {
      if (state.territory && state.territory !== "none") return state.territory + ", " + state.country;
      return state.country || "this view";
    }
    /* The aggregate reads "all U.S. states" (see sceneHeading):
       "3 lowerings in effect in all U.S. states" is the honest
       sentence for a view holding state and local records. */
    return state.place ? placeName(state.place) : "all U.S. states";
  }

  /* Terminology (Bill, 2026-12-10): the covered Commonwealth
     countries officially say "half-mast"; everything else defaults
     to "half-staff", the Flag Code's term. Mirrors the generator's
     term_for(). */
  var HALF_MAST_COUNTRIES = ["Canada", "Australia", "United Kingdom", "New Zealand",
    "Netherlands", "Germany", "Ireland", "India", "Philippines", "South Africa",
    "Singapore", "Taiwan", "South Korea"];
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

  /* The date-pending block under Upcoming (Bill, 2026-12-14):
     announced lowerings whose day has not been set yet. The whole
     block hides when nothing pending matches the active filter,
     and in day mode (a pending record belongs to no day). */
  function renderPending(dayMode) {
    var block = document.getElementById("pending-block");
    if (!block) return;
    var list = dayMode ? [] : (DATA.sections.pending || []).filter(matches);
    document.getElementById("list-pending-count").textContent =
      list.length ? "(" + list.length + ")" : "";
    block.hidden = !list.length;
    if (list.length) {
      document.getElementById("list-pending").innerHTML =
        list.map(function (e) { return eventCard(e, "pending"); }).join("");
    }
  }

  /* The header flag scene (Bill, 2026-12-12): the widget scene's
     markup and visual language (see generate.py's
     register_scene_html, which pre-renders this same structure
     for the default view) re-rendered for the active filter and
     day. The scene carries the day's lowerings INSIDE its frame,
     the way the widget's flag layout does: a details area under
     the visual listing EVERY event in the filtered set as a
     block link — honoree/title plus the card's own date line
     (windowText, with its assumed-end markers and time notes) —
     through the same matches() path as every section, no cap,
     no collapse, no "+N more" (that summary belongs to the
     embed widgets only). Two of Bill's same-day corrections
     shaped this: a collapsed scene summary named one New Jersey
     local lowering as the header's event in views it did not
     belong to; and stripping the details out of the scene
     entirely (the first fix's overcorrection) left the
     illustration reading as empty of events — "None are listed
     in the illustration" (Bill, 2026-12-12 10:34 CT). With no
     lowerings, the in-frame notice ("No lowerings in effect
     in …") sits in the visual instead, as in the widget. The
     flag is the selected place's NATION's flag (the widget
     pattern): the United States for U.S. scope, the selected
     country in international scope; a view with no single
     nation (international, no country picked) flies no flag
     image and shows the labeled block instead. The scene's
     information is real text: the heading, the status pill,
     the detail blocks, the notice, and the status sentence
     beside the scene (#scene-status). */
  function sceneHeading() {
    if (state.scope === "intl") {
      if (state.territory && state.territory !== "none") return state.territory + ", " + state.country;
      return state.country || "International";
    }
    /* The U.S. aggregate (no place picked) names itself "all
       states": it shows every state's and locality's records,
       and heading it plain "United States" made it
       indistinguishable from the Nationwide (national-level)
       view — the naming half of Bill's twice-reported bug
       (2026-12-12). Nationwide's own heading is placeName("US")
       = "Nationwide", unchanged. */
    return state.place ? placeName(state.place) : "United States (all states)";
  }
  function sceneNation(list) {
    if (state.scope === "us") return { nation: "United States", code: "us" };
    if (!state.country) return { nation: "", code: "" };
    var code = (DATA.meta.flagCodes || {})[state.country] || "";
    if (!code) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].countryCode) { code = String(list[i].countryCode).toLowerCase(); break; }
      }
    }
    return { nation: state.country, code: code };
  }
  /* Within-group record order — the announcements standard
     (Bill, 2026-12-11) at record granularity: highest
     authority first (the record's rank), then authority A–Z,
     then start date, then slug. Mirrors _scene_record_key()
     in generate.py. */
  function sceneRecordCompare(a, b) {
    var ra = a.rank != null ? a.rank : 4, rb = b.rank != null ? b.rank : 4;
    if (ra !== rb) return ra - rb;
    var na = (a.authority || "").toLowerCase(), nb = (b.authority || "").toLowerCase();
    if (na !== nb) return na < nb ? -1 : 1;
    var da = a.start || "", db = b.start || "";
    if (da !== db) return da < db ? -1 : 1;
    var sa = a.slug || "", sb = b.slug || "";
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  /* How the register's cards used to name a record's
     authority: the institution, with the officeholder after
     an em dash when the record names one. Superseded on the
     cards by the place label (Bill, 2026-12-18 — the cards
     show the place the order applies to); retained because
     the event pages still name authorities this way. */
  function sceneWho(ev) {
    return (ev.authority || "") + (ev.authorityName ? " — " + ev.authorityName : "");
  }
  function scenePlace(ev) {
    if (ev.scope === "us") return placeName(ev.place);
    return ev.country + (ev.territory ? " · " + ev.territory : "");
  }
  /* The place label for the INTERNATIONAL view (Bill,
     2026-12-18): the same place the U.S.-view label names,
     with its country after it — "Iowa, US", "Plainfield, NJ,
     US", "Ontario, Canada" — or just the country for a
     country-wide record abroad, never doubled. This fallback
     mirrors place_label_intl() in generate.py; the records
     themselves carry placeLabelIntl from that one derivation. */
  function scenePlaceIntl(ev) {
    if (ev.scope === "us") {
      return (ev.place && ev.place !== "US" ? placeName(ev.place) : "Nationwide") + ", US";
    }
    var p = ev.territory || "";
    return p && p !== ev.country ? p + ", " + ev.country : (ev.country || "");
  }
  /* The card's place line for the active view: the
     international label in international scope, the U.S.-view
     label otherwise, each with its computed-place fallback. */
  function cardPlaceLabel(v) {
    if (state.scope === "intl") return v.placeLabelIntl || scenePlaceIntl(v);
    return v.placeLabel || scenePlace(v);
  }

  /* Per-place presentation (Bill, 2026-12-16): a consolidated
     record credited to the selected state through a non-lead
     announcement presents THAT state's order in this view — its
     governor and its window — not the lead state's. (The merged
     Begay event showed "Governor of New Mexico, Dec 16–19" in
     the Arizona view, when Arizona's own order is Governor
     Hobbs, Dec 16 only.) Nationwide records keep the lead
     presentation everywhere: a presidential order is the
     President's in every state. Mirrors place_announcement()
     in generate.py. */
  function placeAnnouncement(ev) {
    if (!state || state.scope !== "us" || !state.place || state.place === "US") return null;
    if (!ev || ev.scope !== "us" || !ev.place || ev.place === "US" || ev.place === state.place) return null;
    var anns = ev.announcements || [];
    for (var i = 0; i < anns.length; i++) {
      if (anns[i].jurisdiction === state.place) return anns[i];
    }
    return null;
  }
  function announcementView(ev, a) {
    var v = {};
    for (var k in ev) v[k] = ev[k];
    v.authority = a.authority || "";
    v.authorityName = a.authorityName || null;
    v.place = a.jurisdiction || ev.place;
    v.placeLabel = a.placeLabel || ev.placeLabel;
    v.placeLabelIntl = a.placeLabelIntl || ev.placeLabelIntl;
    v.start = a.start; v.effEnd = a.end; v.end = a.endRaw;
    v.endAssumed = !!a.endAssumed; v.endUnconfirmed = !!a.endUnconfirmed;
    v.endOpenEnded = !!a.endOpenEnded; v.endInterment = false;
    v.startTime = a.startTime; v.endTime = a.endTime;
    v.startRecorded = a.start || ev.startRecorded;
    v.startUnstated = !a.start; v.pendingDate = false;
    v.scopeText = ""; v.appliesTo = "";
    v.sourceUrl = a.sourceUrl || ""; v.sourceType = a.sourceType || "";
    return v;
  }
  function presentedEvent(ev) {
    var a = placeAnnouncement(ev);
    return a ? announcementView(ev, a) : ev;
  }

  /* One in-scene detail block (the widget's .devent pattern):
     the honoree/title as a block link to the event's page, a
     place line naming the broadest place the order applies
     to the way the register's cards name it (Bill,
     2026-12-18; the authority line it replaces was Bill,
     2026-12-12), its
     date line exactly as the register's cards print it
     (windowText — assumed-end markers, open-ended notes, and
     time notes such as "12:00 (noon)" included), plus the
     record's scope line when the noon note lives only there. */
  function sceneDetail(ev) {
    var v = presentedEvent(ev);
    var dates = windowText(v);
    var noon = "";
    if (v.scopeText && /noon/i.test(v.scopeText) &&
        !/noon/i.test(dates.replace(/<[^>]*>/g, ""))) {
      noon = '<span class="rs-dscope">' + esc(v.scopeText) + "</span>";
    }
    return '<a class="rs-devent" data-ev="' + esc(ev.id) + '" href="event/' +
      esc(ev.slug) + '"><b>' + esc(ev.title || ev.name) +
      '</b><span class="rs-dauth">' + esc(cardPlaceLabel(v)) +
      '</span><span class="rs-ddates">' + dates + "</span>" + noon + "</a>";
  }

  /* A grouped in-scene card (Bill, 2026-12-12): records in
     one list that share a display title are ONE named event
     at different scopes, so they collapse into a single card —
     the shared name, the place the group's lead record
     applies to (Bill, 2026-12-18; the highest authority
     across the group stood here before), and a record count
     with a chevron. The toggle is a real button
     (aria-expanded); expanding it reveals each record as its
     own choice — place, dates — linking to that record's own
     event page. Mirrors _register_scene_group() in
     generate.py. */
  function sceneGroup(title, members, idx) {
    var sorted = members.slice().sort(sceneRecordCompare);
    var items = sorted.map(function (m) {
      var v = presentedEvent(m);
      return '<a class="rs-gitem" data-ev="' + esc(m.id) + '" href="event/' +
        esc(m.slug) + '"><span class="rs-gwho">' + esc(cardPlaceLabel(v)) +
        '</span><span class="rs-ddates">' + windowText(v) + "</span></a>";
    }).join("");
    var head = presentedEvent(sorted[0]);
    return '<div class="rs-devent rs-group">' +
      '<button type="button" class="rs-gtoggle" aria-expanded="false" aria-controls="rsg-' +
      idx + '"><b>' + esc(title) + '</b><span class="rs-dauth">' +
      esc(cardPlaceLabel(head)) + '</span><span class="rs-gcount">' + sorted.length +
      ' records <span class="rs-chev" aria-hidden="true">▾</span></span></button>' +
      '<div class="rs-glist" id="rsg-' + idx + '" hidden>' + items + "</div></div>";
  }

  /* The scene's detail blocks for one list: records grouped
     by display title (title, falling back to name), groups in
     the list's own order (first appearance). A one-record
     group is the plain block link; a multi-record group is a
     grouped card. Grouping is presentation only — every
     record in the list stays reachable. */
  function sceneDetails(list) {
    var order = [], byKey = {};
    list.forEach(function (e) {
      var k = e.title || e.name;
      if (!byKey[k]) { byKey[k] = []; order.push(k); }
      byKey[k].push(e);
    });
    var gi = 0;
    return order.map(function (k) {
      return byKey[k].length === 1 ? sceneDetail(byKey[k][0])
        : sceneGroup(k, byKey[k], ++gi);
    }).join("");
  }

  /* The scene list's order (Bill, 2026-12-12): TWO groups —
     national events first, then all other events, with NO
     authority ordering among the others — and within each
     group, start date newest to oldest, then name A–Z, then
     place A–Z. This orders only the in-scene listing —
     today's header scene and the day view alike; the register
     sections below keep their own date-first order. (The list
     previously inherited the sections' start-date-oldest-first
     order, which inside a single day put a months-old lowering
     on top and read as no order at all.) "National" is the
     register's own nationwide test: a U.S. record placed at
     the nation itself or announced under the nationwide
     jurisdiction; an international record carrying no
     territory. Mirrors _scene_list_sorted() in generate.py. */
  function sceneIsNational(ev) {
    if (ev.scope === "us") {
      return ev.place === "US" || (ev.announcements || []).some(function (a) {
        return a.jurisdiction === "US";
      });
    }
    return !ev.territory;
  }
  function sceneListCompare(a, b) {
    var na = sceneIsNational(a) ? 0 : 1, nb = sceneIsNational(b) ? 0 : 1;
    if (na !== nb) return na - nb;
    var da = a.start || "", db = b.start || "";
    if (da !== db) return da < db ? 1 : -1;
    var ta = (a.title || a.name || "").toLowerCase(),
        tb = (b.title || b.name || "").toLowerCase();
    if (ta !== tb) return ta < tb ? -1 : 1;
    var pa = scenePlace(a).toLowerCase(), pb = scenePlace(b).toLowerCase();
    if (pa !== pb) return pa < pb ? -1 : 1;
    var sa = a.slug || "", sb = b.slug || "";
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }

  function renderScene(list) {
    list = list.slice().sort(sceneListCompare);
    var heading = sceneHeading();
    var nat = sceneNation(list);
    var term = viewTerm();
    var full = term === "half-mast" ? "full mast" : "full staff";
    var half = list.length > 0;
    var inPlace = (heading === "United States" ||
      (state.scope === "us" && !state.place)) ? "the United States" : heading;
    var flagName = nat.nation
      ? "Flag of " + (nat.nation === "United States" ? "the United States" : nat.nation) : "";
    var alt = nat.nation ? flagName + " flying at " + (half ? term : full)
      : "Flag status for " + heading;
    var pill = '<div class="rs-spill' + (half ? " rs-spill-half" : " rs-spill-full") + '"><span>' +
      esc((half ? term : full).toUpperCase()) + "</span></div>";
    var notice = "";
    if (!half && !dayDate) {
      notice = '<div class="rs-fnotice"><p>No lowerings in effect in ' + esc(inPlace) +
        " — flags fly at <b>" + full + "</b>.</p></div>";
    } else if (!half && dayDate < DATA.meta.today) {
      notice = '<div class="rs-fnotice"><p>No lowerings recorded in ' + esc(inPlace) +
        " on this date — flags flew at <b>" + full + "</b>.</p></div>";
    } else if (!half) {
      notice = '<div class="rs-fnotice"><p>No lowerings announced in ' + esc(inPlace) +
        " for this date — flags are expected to fly at <b>" + full + "</b>.</p></div>";
    }
    var flagImg = nat.code
      ? '<img src="https://flagcdn.com/w320/' + esc(nat.code) + '.png" alt="' + esc(alt) +
        '" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">'
      : "";
    var flagFb = '<div class="rs-flagfb" role="img" aria-label="' + esc(alt) + '"' +
      (nat.code ? "" : ' style="display:flex"') + ">" + esc(nat.nation || heading) + "</div>";
    var details = "";
    if (half) {
      details = '<div class="rs-details">' + sceneDetails(list) + "</div>";
    }
    /* Flag-box fit (Bill, 2026-12-12): a flag taller than the
       standard 3:2 box (Nepal's portrait pennon, Belgium's
       near-square, …) narrows its wrap to the fitted width the
       generator baked into meta.flagFit from the shared
       flag-aspects.json — the same rule, the same numbers, as
       the widget scenes. Landscape flags carry no entry and
       render at the full box width, as always. */
    var fit = (DATA.meta.flagFit || {})[nat.code];
    var fitStyle = fit ? ' style="width:' + fit + '%"' : "";
    document.getElementById("flag-scene").innerHTML =
      '<div class="rs-scene"><div class="rs-visual">' +
      '<p class="rs-ftitle">Flag status — ' + esc(heading) + "</p>" + pill +
      '<div class="rs-pole" aria-hidden="true"></div>' +
      '<div class="rs-finial" aria-hidden="true"></div>' +
      '<div class="rs-flagwrap ' + (half ? "rs-flag-half" : "rs-flag-full") + '"' +
      fitStyle + ">" +
      flagImg + flagFb + "</div>" + notice +
      '<div class="rs-ground" aria-hidden="true"></div></div>' + details + "</div>";
    document.getElementById("h-flagstatus").textContent =
      "Flag status — " + heading + (dayDate ? " — " + fmtDateLong(dayDate) : "");
    var n = list.length;
    var countText = n === 0 ? "No lowerings" : n + (n === 1 ? " lowering" : " lowerings");
    var sentence;
    if (!dayDate) {
      sentence = half
        ? countText + " in effect in " + viewPlaceName() + " as of " + DATA.meta.generated + "."
        : "No lowerings in effect in " + viewPlaceName() + " as of " + DATA.meta.generated +
          " — flags fly at " + full + ".";
    } else if (dayDate < DATA.meta.today) {
      sentence = half
        ? "On " + fmtDateLong(dayDate) + ", " + countText.toLowerCase() +
          (n === 1 ? " was" : " were") + " in effect in " + viewPlaceName() + "."
        : "On " + fmtDateLong(dayDate) + ", no lowerings were in effect in " +
          viewPlaceName() + " — flags flew at " + full + ".";
    } else {
      sentence = half
        ? "For " + fmtDateLong(dayDate) + ", " + countText.toLowerCase() +
          (n === 1 ? " is" : " are") + " announced in " + viewPlaceName() + "."
        : "For " + fmtDateLong(dayDate) + ", no lowerings are announced in " +
          viewPlaceName() + " — flags are expected to fly at " + full + ".";
    }
    document.getElementById("scene-status").textContent = sentence;
  }

  /* The on-page chooser's window (Bill, 2026-12-12): today ± 7
     days. It binds ONLY the Prev/Next steppers — a ?date= link
     may land on any covered day, and on such a day the steppers
     simply disable (the viewed day is outside the chooser's
     window); Back to today is the way back into it. */
  function chooserMin() { return addDaysIso(DATA.meta.today, -7); }
  function chooserMax() { return addDaysIso(DATA.meta.today, 7); }
  function coverageMax() { return DATA.meta.dayCoverageMax || DATA.meta.dayMax; }

  /* Day view chrome (Bill, 2026-12-12): the banner above the
     data naming the viewed day — plainly "not today" for a past
     day, "as announced; may change" for a future one, plus the
     clamp notice when the requested date fell outside the
     register's records — and the day controls' state (the
     viewed day as text beside the steppers; the steppers stop
     at the chooser window's edges and disable outside it; Back
     to today shows only in day mode). */
  function renderDayChrome() {
    var banner = document.getElementById("day-banner");
    var base = dayDate || DATA.meta.today;
    var cur = document.getElementById("day-current");
    if (cur) {
      cur.textContent = dayDate ? fmtDateLong(dayDate) : "Today — " + fmtDateLong(DATA.meta.today);
    }
    var outside = base < chooserMin() || base > chooserMax();
    document.getElementById("day-prev").disabled = outside || base <= chooserMin();
    document.getElementById("day-next").disabled = outside || base >= chooserMax();
    document.getElementById("day-today").hidden = !dayDate;
    if (!dayDate) { banner.hidden = true; banner.innerHTML = ""; return; }
    var long = fmtDateLong(dayDate);
    var msg;
    if (dayDate < DATA.meta.today) {
      msg = "You&rsquo;re viewing <b>" + esc(long) + "</b> — this is not today. " +
        "The register below shows the lowerings in effect on that date.";
    } else {
      msg = "You&rsquo;re viewing <b>" + esc(long) + "</b> — a future date. " +
        "These lowerings are as announced; events may change before then.";
    }
    if (dayClampedFrom) {
      msg = "The date " + esc(fmtDateLong(dayClampedFrom)) + " is outside the register&rsquo;s " +
        "records, which run from " + esc(fmtDateLong(DATA.meta.dayMin)) + " to " +
        esc(fmtDateLong(coverageMax())) + " — showing the nearest covered day instead. " + msg;
    }
    banner.innerHTML = "<p>" + msg + "</p>";
    banner.hidden = false;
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
        authority: ev.authority, authorityName: ev.authorityName,
        authorityKind: ev.authorityKind, jurisdiction: ev.place,
        start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
      }];
      anns.forEach(function (a) {
        if (!announcementPasses(ev, a)) return;
        var key = a.jurisdiction || "";
        var g = byPlace[key];
        if (!g) {
          g = byPlace[key] = { place: key, records: 0, daySet: {}, events: {}, auth: {} };
        }
        g.records++;
        addDaysToSet(g.daySet, a.start, a.end);
        g.events[ev.id] = ev;
        /* Authorities nest under their place (Bill, 2026-12-12),
           in the generator's order: kind rank, then name. */
        var akey = a.authority || "";
        var ag = g.auth[akey];
        if (!ag) {
          ag = g.auth[akey] = { authority: akey,
            authorityName: a.authorityName || null,
            kind: a.authorityKind || "", records: 0, daySet: {}, events: {} };
        }
        ag.records++;
        addDaysToSet(ag.daySet, a.start, a.end);
        ag.events[ev.id] = ev;
      });
    });
    return Object.keys(byPlace).map(function (k) {
      var g = byPlace[k];
      var auths = Object.keys(g.auth).map(function (ak) {
        var ag = g.auth[ak];
        return { authority: ag.authority, authorityName: ag.authorityName,
          kind: ag.kind, records: ag.records,
          days: Object.keys(ag.daySet).length,
          events: sortEventsDesc(Object.keys(ag.events).map(function (id) { return ag.events[id]; })) };
      }).sort(function (x, y) {
        var rx = ANNOUNCE_KIND_RANK[x.kind] != null ? ANNOUNCE_KIND_RANK[x.kind] : 4;
        var ry = ANNOUNCE_KIND_RANK[y.kind] != null ? ANNOUNCE_KIND_RANK[y.kind] : 4;
        return (rx - ry) ||
          (x.authority.toLowerCase() < y.authority.toLowerCase() ? -1 : 1);
      });
      return { place: g.place, records: g.records, days: Object.keys(g.daySet).length,
        authorities: auths,
        events: sortEventsDesc(Object.keys(g.events).map(function (id) { return g.events[id]; })) };
    }).sort(function (a, b) {
      /* Nationwide first, then places A–Z (Bill, 2026-12-12). */
      if ((a.place === "US") !== (b.place === "US")) return a.place === "US" ? -1 : 1;
      var na = placeRowLabel(a.place).toLowerCase(),
          nb = placeRowLabel(b.place).toLowerCase();
      return na < nb ? -1 : na > nb ? 1 : 0;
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
    /* Crediting is per (territory, authority): authorities nest
       under their territory (Bill, 2026-12-12), so each group
       keeps its own tally and event set. */
    function credit(country, territory, authority, authorityName, kind, start, end, ev) {
      var c = countries[country];
      if (!c) c = countries[country] = { country: country, daySet: {}, groups: {} };
      var gkey = territory + "||" + authority;
      var g = c.groups[gkey];
      if (!g) {
        g = c.groups[gkey] = { territory: territory, authority: authority,
          authorityName: authorityName || null, kind: kind || "",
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
          authority: ev.authority, authorityName: ev.authorityName,
          authorityKind: ev.authorityKind, jurisdiction: ev.place,
          start: ev.start || ev.startRecorded, end: ev.effEnd || ev.end
        }];
        anns.forEach(function (a) {
          var terr = a.jurisdiction && a.jurisdiction !== "US" ? a.jurisdiction : "";
          if (state.territory && terr && terr !== state.territory) return;
          credit("United States", terr, a.authority || "",
            a.authorityName, a.authorityKind,
            a.start || ev.start || ev.startRecorded, a.end || ev.effEnd || ev.end, ev);
        });
      } else {
        var terr = ev.territory || "";
        if (state.territory && (ev.territories || []).indexOf(state.territory) !== -1) {
          terr = state.territory;
        }
        credit(ev.country, terr, ev.authority || "", ev.authorityName, "",
          ev.start || ev.startRecorded, ev.effEnd || ev.end, ev);
      }
    });
    return Object.keys(countries).map(function (name) {
      var c = countries[name];
      var terrMap = {};
      Object.keys(c.groups).forEach(function (gk) {
        var g = c.groups[gk];
        var t = terrMap[g.territory];
        if (!t) {
          t = terrMap[g.territory] = { territory: g.territory,
            label: g.label, daySet: {}, auth: [] };
        }
        Object.keys(g.daySet).forEach(function (d) { t.daySet[d] = 1; });
        t.auth.push({ authority: g.authority,
          authorityName: g.authorityName, kind: g.kind, count: g.records,
          days: Object.keys(g.daySet).length,
          events: sortEventsDesc(Object.keys(g.events).map(function (i) { return g.events[i]; })) });
      });
      var groups = Object.keys(terrMap).map(function (tk) {
        var t = terrMap[tk];
        var auths = t.auth.sort(function (x, y) {
          var rx = ANNOUNCE_KIND_RANK[x.kind] != null ? ANNOUNCE_KIND_RANK[x.kind] : 4;
          var ry = ANNOUNCE_KIND_RANK[y.kind] != null ? ANNOUNCE_KIND_RANK[y.kind] : 4;
          return (rx - ry) ||
            (x.authority.toLowerCase() < y.authority.toLowerCase() ? -1 : 1);
        });
        var evById = {};
        auths.forEach(function (a) {
          a.events.forEach(function (e) { evById[e.id] = e; });
        });
        return { territory: t.territory, label: t.label,
          count: auths.reduce(function (n, a) { return n + a.count; }, 0),
          days: Object.keys(t.daySet).length,
          authorities: auths,
          events: sortEventsDesc(Object.keys(evById).map(function (i) { return evById[i]; })) };
      }).sort(function (a, b) {
        /* Nationwide first, then territories A–Z (Bill, 2026-12-12). */
        return ((a.territory ? 1 : 0) - (b.territory ? 1 : 0)) ||
          (a.territory.toLowerCase() < b.territory.toLowerCase() ? -1 :
           a.territory.toLowerCase() > b.territory.toLowerCase() ? 1 : 0);
      });
      return { country: c.country, days: Object.keys(c.daySet).length, territories: groups,
        count: groups.reduce(function (n, g) { return n + g.count; }, 0) };
    }).sort(function (a, b) {
      return a.country.toLowerCase() < b.country.toLowerCase() ? -1 : 1;
    });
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

  /* An authority group nested under its place (Bill, 2026-12-12):
     the authority's name (with the officeholder, as the cards
     name it), its own tally line, and its credited events. An
     uncounted group — standing observances, which are never
     tallied — prints its name alone. */
  function authGroupHTML(a, count, unit, term, open) {
    var who = a.authority + (a.authorityName ? " — " + a.authorityName : "");
    var nums = a.uncounted ? "" :
      '<span class="r-nums">' + count + (count === 1 ? " " + unit[0] : " " + unit[1]) +
      " · " + a.days + " days at " + term + "</span>";
    return '<details class="rollup rollup-auth"' + (open ? " open" : "") + '><summary>' +
      '<span class="r-name">' + esc(who) + "</span>" + nums +
      '</summary><div class="drill">' + drillEvents(a.events) + "</div></details>";
  }

  function usRollupHTML(r, openPlace) {
    var open = openPlace !== null && (r.place || "") === openPlace;
    /* The authorities nest under the place when the payload
       carries them; a payload without them (an older cached
       copy paired with this newer script) falls back to the
       flat event list rather than rendering an empty drill. */
    var drill = (r.authorities && r.authorities.length)
      ? r.authorities.map(function (a) {
          return authGroupHTML(a, a.records, ["announcement", "announcements"],
            termFor("United States"), open);
        }).join("")
      : drillEvents(r.events);
    return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
      '<span class="r-name">' + esc(placeRowLabel(r.place)) + "</span>" +
      '<span class="r-nums">' + r.records + (r.records === 1 ? " announcement" : " announcements") + " · " + r.days + " days at " + termFor("United States") + "</span>" +
      "</summary>" + '<div class="drill">' + drill + "</div></details>";
  }

  function intlRollupHTML(c, openKey) {
    var groups = c.territories.map(function (t) {
      var open = openKey !== null && openKey === (c.country + "|" + (t.territory || ""));
      var drill = (t.authorities && t.authorities.length)
        ? t.authorities.map(function (a) {
            return authGroupHTML(a, a.count, ["event", "events"],
              termFor(c.country), open);
          }).join("")
        : drillEvents(t.events);
      return '<details class="rollup"' + (open ? " open" : "") + '><summary>' +
        '<span class="r-name">' + esc(t.label || t.territory || "Nationwide") + "</span>" +
        '<span class="r-nums">' + t.count + (t.count === 1 ? " event" : " events") + " · " + t.days + " days at " + termFor(c.country) + "</span>" +
        "</summary>" + '<div class="drill">' + drill + "</div></details>";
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
      if (state.territory === "none") {
        /* The Territory list's None entry: national-level
           records only. The United States' version of that
           view has its own feed (the nationwide one); other
           countries fall through to their country feed. */
        if (state.country === "United States") {
          var nonef = stateFeed("US", true);
          if (nonef) return { rss: nonef.rss, ics: nonef.ics, calname: nonef.calname, label: "United States · Nationwide" };
        }
      }
      if (state.country === "United States" && state.territory && state.territory !== "none") {
        var usf = stateFeed(state.territory, true);
        if (usf) return { rss: usf.rss, ics: usf.ics, calname: usf.calname, label: "United States · " + placeName(state.territory) };
      }
      if (state.country && state.territory && state.territory !== "none") {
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
    /* The viewed day rides in the URL beside the filters (Bill,
       2026-12-12) — and ONLY there: syncUrl is the one place it is
       written, and savePrefs never carries it. */
    if (dayDate) p.set("date", dayDate);
    var qs = p.toString();
    if (!first && window.history && window.history.replaceState) {
      window.history.replaceState(null, "", qs ? "?" + qs : window.location.pathname);
    }
    var view = viewPlaceName();
    var isDefault = !anyFilterActive();
    document.title = dayDate
      ? "Flag Register — " + view + " on " + fmtDateLong(dayDate)
      : (isDefault ? BASE_TITLE : "Flag Register — " + view);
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
      /* The widget picker's saved place must carry this exact
         U.S. selection (bug fix, Bill's report, 2026-12-18):
         setLocation's own widget sync can only name a state or
         the national widget, so a manual "All — all state
         events" pick landed the widget page on the national
         card ("None") — the opposite view. The widget page
         writes its exact place the same way (writeSharedSel);
         the register now does too: "US" (None) -> "us", a
         state/territory -> its lowercase code, "" (All) ->
         "us-all", the all-states aggregate widget. */
      window.FRPrefs.set({ widget: state.usPlace === "US" ? "us"
        : state.usPlace ? state.usPlace.toLowerCase() : "us-all" });
    } else if (state.country && window.FRGeo.nameToCode[state.country]) {
      window.FRPrefs.setLocation({
        country: window.FRGeo.nameToCode[state.country],
        usState: null, source: "manual" });
    }
  }

  function render(first) {
    state.place = state.scope === "us" ? state.usPlace : "";
    savePrefs();
    /* Day mode (Bill, 2026-12-12): the drill-down sections hide;
       the header scene renders from the same filtered list
       either way — its in-scene details area IS the list:
       today's active lowerings in the live view (the Current
       section's own semantics, uncapped), the day's covering
       records in day mode. */
    var dayMode = !!dayDate;
    document.getElementById("upcoming").hidden = dayMode;
    document.getElementById("recent").hidden = dayMode;
    document.getElementById("past-year").hidden = dayMode;
    var active;
    if (dayMode) {
      active = (DATA.dayEvents || []).filter(function (ev) {
        return matches(ev) && coversDate(ev, dayDate);
      });
      renderPending(true);
    } else {
      active = DATA.sections.current.filter(matches);
      renderSection("list-upcoming", DATA.sections.upcoming, "upcoming");
      renderSection("list-recent", DATA.sections.recent, "recent");
      renderPending(false);
      renderPastYear(pastYearRows());
    }
    renderScene(active);
    renderDayChrome();
    renderSubscribe();
    syncUrl(first);
  }

  /* Card actions: Copy notice and Add to calendar, wired by
     delegation so the pre-rendered cards work before any
     re-render. */
  function findEvent(id) {
    var pools = [DATA.sections.current, DATA.sections.upcoming, DATA.sections.recent,
      DATA.sections.pending || [], DATA.dayEvents || []];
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
    ["scope", "state", "country", "territory", "category", "q", "nat", "date"].forEach(function (k) {
      if (params.get(k) !== null) hadFilterParams = true;
    });
    /* The day view's date (Bill, 2026-12-12): a shared link's
       date reproduces its day exactly — the parameter is
       full-range across the register's coverage, the oldest
       record through the occurrence horizon, so historical
       days stay linkable from the blog and the stats; a date
       naming today is just the live view; a date outside the
       covered range clamps to the nearest covered day and the
       banner says so. The ± 7 chooser window binds only the
       on-page steppers, never this parameter. The date is read
       here and written only by syncUrl — it never enters the
       preference cookie. */
    var rawDate = params.get("date");
    if (rawDate && validIso(rawDate)) {
      if (rawDate < DATA.meta.dayMin) { dayDate = DATA.meta.dayMin; dayClampedFrom = rawDate; }
      else if (rawDate > coverageMax()) { dayDate = coverageMax(); dayClampedFrom = rawDate; }
      else if (rawDate !== DATA.meta.today) { dayDate = rawDate; }
    }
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
      /* The shared location governs geography — but a
         country-only U.S. location (usState null) carries no
         state, so a saved Nationwide selection (filters.place
         "US") survives it: Nationwide is a U.S.-level place,
         not a state, and letting the country-level location
         reset it to "" silently returned Bill to the all-states
         aggregate under a "United States" heading — his
         twice-reported "national view includes state
         proclamations" bug (2026-12-12). A location naming an
         actual state still governs, as before. */
      state.usPlace = prefs.usState || (saved.place === "US" ? "US" : "");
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
  /* Day controls (Bill, 2026-12-12): the Prev/Next steppers
     and Back to today live beside the header scene, on the
     register page only — never in the shared filter panel.
     There is no free-form date entry: the steppers roam only
     the ± 7 chooser window around today (renderDayChrome
     disables them at its edges and outside it), and reaching
     any other covered day takes a ?date= link. Stepping only
     changes dayDate and re-renders; syncUrl then mirrors the
     date into the URL (and out of it, for today). */
  function setDay(iso) {
    dayClampedFrom = "";
    dayDate = iso && iso !== DATA.meta.today ? iso : null;
    render();
  }
  function stepDay(n) {
    var base = dayDate || DATA.meta.today;
    if (base < chooserMin() || base > chooserMax()) return;
    var t = addDaysIso(base, n);
    if (t < chooserMin() || t > chooserMax()) return;
    dayClampedFrom = "";
    dayDate = t === DATA.meta.today ? null : t;
    render();
  }
  document.getElementById("day-prev").addEventListener("click", function () { stepDay(-1); });
  document.getElementById("day-next").addEventListener("click", function () { stepDay(1); });
  document.getElementById("day-today").addEventListener("click", function () { setDay(null); });
  /* Grouped-card expanders (Bill, 2026-12-12): one delegated
     listener on the scene container, which is stable —
     renderScene replaces only its innerHTML — so the same
     wiring serves the generator's baked markup and every
     client re-render. */
  document.getElementById("flag-scene").addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest(".rs-gtoggle") : null;
    if (!btn) return;
    var panel = document.getElementById(btn.getAttribute("aria-controls"));
    var open = btn.getAttribute("aria-expanded") === "true";
    btn.setAttribute("aria-expanded", open ? "false" : "true");
    if (panel) panel.hidden = open;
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
      while (p) {
        if (p.tagName === "DETAILS") p.open = true;
        /* A deep-linked record inside a collapsed grouped card:
           expand its group so the record is actually visible. */
        if (p.classList && p.classList.contains("rs-glist") && p.hidden) {
          p.hidden = false;
          var gb = p.previousElementSibling;
          if (gb && gb.classList.contains("rs-gtoggle")) gb.setAttribute("aria-expanded", "true");
        }
        p = p.parentElement;
      }
      if (el.classList) el.classList.add("deep-linked");
      if (el.scrollIntoView) el.scrollIntoView({ block: "center" });
    }
  }
})();
