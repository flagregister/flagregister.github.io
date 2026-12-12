/* Flag Register — the ONE place-selection implementation
 * (Bill, 2026-12-10: the filter dialog is edited once and the
 * edit lands on every page that offers place selection).
 *
 * This module owns place/country selection state for every
 * surface:
 *
 *   - createFilter() — the full filter dialog. The register
 *     page's filter panel and the widget page's place selector
 *     are the SAME component: both pages render the one
 *     generator partial (templates/filter-panel.html, via
 *     filter_panel_html() in generate.py) and run this code.
 *     The widget page's variant omits the "More filters" drawer
 *     (Bill's stated exception) and the two controls that filter
 *     the register's event list rather than choose a place —
 *     the national-events toggle and the Subscribe popover;
 *     every other control (Scope switch, Place select, Territory
 *     cascade, Use my location, Reset, the locate note, and the
 *     "Now showing" line) is the register's own, behaving the
 *     register's way.
 *
 *   - initCountrySwitcher() — the Calendar and Flag Code pages'
 *     country switcher: a country-only binding over the same
 *     core state functions and the same persistence writer
 *     (FRPrefs.setLocation). Its UI is unchanged — five country
 *     links and per-country sections — and its precedence is
 *     unchanged: URL ?country= first, then the saved cookie
 *     location, then the timezone-inferred country.
 *
 * Selection state lives in ONE vocabulary everywhere:
 *   scope     "us" | "intl"
 *   usPlace   U.S. jurisdiction code ("IL"); the two U.S.-level
 *             values lead the Place list as explicit entries on
 *             every surface (Bill, 2026-12-12): "US" = "None —
 *             no state events" (the nationwide place, national-
 *             scope records only) and "" = "All — all state
 *             events" (the all-states aggregate). The widget
 *             page's default is "US"; an "" pick there resolves
 *             to its national widget, the one card it can show
 *             for a U.S.-level selection.
 *   country   a country name ("Canada"), "" = all (register)
 *   territory within the country: "" = "All — all territory
 *             events" (the all-territories aggregate — the
 *             value it has always carried), "none" = "None —
 *             no territory events" (the country/national-level
 *             records only), or a territory name. The two
 *             explicit entries lead the Territory list just as
 *             None / All lead the U.S. state list (Bill,
 *             2026-12-12).
 *
 * THE GOVERNING RECONCILIATION RULE (Bill, 2026-12-10) is
 * implemented here and in FRPrefs.setLocation, nowhere else:
 * U.S. scope ⇒ the territory control is hidden and emptied and
 * no territory value rides along in the saved state; a
 * territory belongs to its country — changing country clears
 * it in the same transition; a resolved location carries no
 * territory, so landing anywhere (Use my location, the shared
 * bootstrap's fr-location event) resets the territory to the
 * resolved country's national view and clears the other
 * scope's fields. The register's per-scope memory is preserved:
 * switching scope by hand keeps each scope's last selection in
 * the page state (the cookie, via setLocation, always carries
 * the reconciled values for the ACTIVE scope).
 *
 * Persistence goes through assets/prefs.js: FRPrefs.setLocation
 * is the one writer of the shared location, and each page's own
 * onChange handler writes its filter/widget keys from the same
 * state object, so a selection made anywhere is the selection
 * every other page opens on.
 *
 * COUNTRY-LIST ORDERING (Bill, 2026-12-10) is likewise owned
 * here, once, for every country selector on the site — the
 * dialog's International place list and the Calendar / Flag
 * Code dropdown alike: alphabetical by country name, except
 * that the viewer's own country, when the shared location
 * model knows it (the saved fr_prefs location, a resolved
 * fr-location, or the timezone inference the pages already
 * use), sits at the TOP of the list and the rest stay
 * alphabetical below it. With no known country the list is
 * purely alphabetical — which is also the order the generator
 * bakes into the dropdown's options, so no-JS and
 * pre-resolution rendering are already correct. Reordering is
 * presentation only: it never changes the current selection,
 * never fires a change event, and never writes saved state;
 * it re-runs whenever a location becomes known or changes.
 */
(function () {
  "use strict";

  function blankState() {
    return { scope: "us", usPlace: "", country: "", territory: "",
      category: "", q: "", includeNational: true };
  }

  /* ---- country-list ordering (Bill, 2026-12-10) ----
   * The viewer's country code, as the shared location model
   * knows it: the freshest fr-location resolution wins (the
   * listener below records it), then the saved fr_prefs
   * location, then the timezone inference the pages already
   * use. Null when none of them names a covered country — the
   * list then stays purely alphabetical. */
  var resolvedViewerCode = null;
  window.addEventListener("fr-location", function (e) {
    var c = e && e.detail && e.detail.country;
    if (c && window.FRGeo && window.FRGeo.countryNames[c]) {
      resolvedViewerCode = c;
    }
  });
  function viewerCountryCode() {
    if (resolvedViewerCode && window.FRGeo &&
        window.FRGeo.countryNames[resolvedViewerCode]) {
      return resolvedViewerCode;
    }
    if (window.FRPrefs && window.FRGeo) {
      var saved = window.FRPrefs.get().country;
      if (saved && window.FRGeo.countryNames[saved]) return saved;
    }
    if (window.FRGeo && window.FRGeo.countryFromTimezone) {
      var tz = window.FRGeo.countryFromTimezone();
      if (tz && window.FRGeo.countryNames[tz]) return tz;
    }
    return null;
  }
  /* Country display names in Bill's order: alphabetical, with
   * the viewer's country (when known and present in the list)
   * moved to the top. */
  function orderCountryNames(names) {
    var sorted = names.slice().sort(function (a, b) {
      return a < b ? -1 : a > b ? 1 : 0;
    });
    var code = viewerCountryCode();
    var vname = code && window.FRGeo ? window.FRGeo.countryNames[code] : "";
    if (vname) {
      var i = sorted.indexOf(vname);
      if (i > 0) { sorted.splice(i, 1); sorted.unshift(vname); }
    }
    return sorted;
  }
  /* The same order applied to a country <select>'s options in
   * place (the Calendar / Flag Code dropdown): alphabetical by
   * label, the viewer's country first. Re-appending an option
   * moves it; the current value is restored afterwards and no
   * change event fires. */
  function sortSelectOptions(sel, viewerCode) {
    var opts = [];
    for (var i = 0; i < sel.options.length; i++) opts.push(sel.options[i]);
    if (opts.length < 2) return;
    var cur = sel.value;
    opts.sort(function (a, b) {
      return a.text < b.text ? -1 : a.text > b.text ? 1 : 0;
    });
    if (viewerCode) {
      for (var j = 0; j < opts.length; j++) {
        if (opts[j].value === viewerCode && j > 0) {
          opts.unshift(opts.splice(j, 1)[0]);
          break;
        }
      }
    }
    opts.forEach(function (o) { sel.appendChild(o); });
    sel.value = cur;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* The single transition for a resolved location, shared by
     every surface that applies one (the dialog's Use-my-location
     button and fr-location handlers): scope, the U.S. place,
     the international country, AND the territory move together;
     a location carries no territory, so the territory resets
     to the resolved country's national view and the other
     scope's fields are cleared. Returns false when the location
     names no covered country. (This is the transition whose
     absence in the register's old geo path left a stale
     territory standing — Bill's 2026-12-10 bug.) */
  function applyLocationToState(state, loc, defaultUsPlace) {
    if (!loc || !loc.country) return false;
    /* A location this transition accepts is the viewer's
       country for ordering purposes from here on. */
    if (window.FRGeo && window.FRGeo.countryNames[loc.country]) {
      resolvedViewerCode = loc.country;
    }
    if (loc.country === "us") {
      state.scope = "us";
      /* A country-only U.S. resolution (usState null — timezone
         inference, a country-level pick) carries no state, so it
         does not demote a Nationwide selection (usPlace "US") to
         the surface's default place: Nationwide is a U.S.-level
         place, and silently replacing it with the all-states
         aggregate was half of Bill's twice-reported "national
         view includes state proclamations" bug (2026-12-12).
         A resolution naming an actual state still governs. */
      state.usPlace = loc.usState ||
        (state.usPlace === "US" ? "US" : defaultUsPlace);
      state.country = "";
      state.territory = "";
    } else if (window.FRGeo && window.FRGeo.countryNames[loc.country]) {
      state.scope = "intl";
      state.country = window.FRGeo.countryNames[loc.country];
      state.territory = "";
    } else {
      return false;
    }
    return true;
  }

  /* U.S. state bounding boxes [latMin, latMax, lngMin, lngMax] —
     the fallback resolver for Use my location; the canonical
     resolver is FRGeo.resolveCoordinates in assets/prefs.js,
     which this code always prefers. */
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

  /* ================= the full filter dialog =================
   *
   * config:
   *   places: { us: [{code, name}], intlCountries: [names],
   *             territoriesByCountry: { name: [names] } }
   *   features: { nat, more, subscribe } — which of the
   *     register's list controls this page's panel carries
   *   allowAllUs / allowAllIntl — how fill() reconciles a
   *     place value outside the surface's own list: the register
   *     (true) appends an unknown U.S. jurisdiction so it can be
   *     shown selected, and offers the "" "All countries" option
   *     under International; the widget page (false) falls back
   *     to its default U.S. place and always names one country.
   *     (The U.S. "" value — "All — all state events" — is one
   *     of the component's two top entries on every surface
   *     since 2026-12-12; it is not gated by this flag.)
   *   defaultUsPlace — the U.S. place a reset / a country-level
   *     location lands on ("" register, "US" widget)
   *   initial — the state object to adopt (the page resolves
   *     URL / cookie / deep-link precedence into it first)
   *   placeName(code), categoryLabel(key) — display lookups
   *   onChange(state, reason, extra) — reason is "manual",
   *     "reset", "locate" (extra.loc is the resolved location),
   *     "location" (applyLocation), or "program" (setSelection);
   *     the page renders and persists from it.
   */
  function createFilter(config) {
    var state = config.initial || blankState();
    if (state.scope !== "intl") state.scope = "us";
    ["usPlace", "country", "territory", "category", "q"].forEach(function (k) {
      if (typeof state[k] !== "string") state[k] = "";
    });
    if (typeof state.includeNational !== "boolean") state.includeNational = true;
    var features = config.features || {};
    var places = config.places || { us: [], intlCountries: [], territoriesByCountry: {} };
    var defaultUsPlace = config.defaultUsPlace || "";
    var touched = false;

    function el(id) { return document.getElementById(id); }
    function territoriesFor(country) {
      return (places.territoriesByCountry || {})[country] || [];
    }
    function usCodes() { return places.us.map(function (p) { return p.code; }); }
    function emit(reason, extra) {
      if (config.onChange) config.onChange(state, reason, extra);
    }

    /* Fill the controls from the state — the register's own
       fill, shared verbatim: one Place selector serves both
       scopes (jurisdiction codes under United States; country
       names under International), with the cascading Territory
       selector under the country. Under U.S. scope the
       territory control is hidden AND emptied, so it can never
       hold a stale territory from the other scope; it is
       rebuilt from the state if the scope switches back. */
    function fill() {
      var placeSel = el("f-place");
      el("f-place-label").textContent =
        state.scope === "intl" ? "Country / Territory" : "State / Territory";
      if (state.scope === "intl") {
        /* Bill's ordering: alphabetical, the viewer's own
           country first when the location model knows it. */
        var countries = orderCountryNames(places.intlCountries);
        if (!state.country || countries.indexOf(state.country) === -1) {
          /* The register's "" (all countries) is a real option;
             a page that must name one place (the widget) lands
             on its first country instead — the old widget picker
             opened International on Canada the same way. */
          state.country = config.allowAllIntl ? "" : (countries[0] || "");
        }
        placeSel.innerHTML = (config.allowAllIntl ? '<option value="">All countries</option>' : "") +
          countries.map(function (p) {
            return "<option" + (state.country === p ? " selected" : "") +
              ' value="' + esc(p) + '">' + esc(p) + "</option>";
          }).join("");
        placeSel.value = state.country;
      } else {
        /* The two U.S.-level choices lead the list as explicit
           entries, in Bill's terms (2026-12-12): "None — no
           state events" is the nationwide place (value "US" —
           national-scope records only) and "All — all state
           events" is the all-states aggregate (value ""). The
           bare "US" entry that used to sit in the code list was
           genuinely ambiguous there — a state among states —
           so "US" no longer appears as a list entry of its own;
           the individual states follow below, unchanged. The
           stored values are untouched ("US" still means None,
           "" still means All), so saved cookies and ?state=
           links resolve exactly as before. */
        var codes = usCodes().filter(function (c) { return c !== "US"; });
        var cur = state.usPlace || "";
        if (cur && cur !== "US" && codes.indexOf(cur) === -1) {
          /* A jurisdiction with no records yet — reachable via
             location or a shared link: the register appends it
             so it can still be shown selected instead of
             leaving the control stale; the widget page, which
             names one of its own places, falls back to its
             default instead. */
          if (config.allowAllUs) codes = codes.concat([cur]);
          else { cur = defaultUsPlace; state.usPlace = cur; }
        }
        placeSel.innerHTML =
          '<option value="US"' + (cur === "US" ? " selected" : "") + ">None — no state events</option>" +
          '<option value=""' + (cur === "" ? " selected" : "") + ">All — all state events</option>" +
          codes.map(function (p) {
            return "<option" + (cur === p ? " selected" : "") +
              ' value="' + esc(p) + '">' + esc(p) + "</option>";
          }).join("");
        placeSel.value = cur;
      }
      var terrWrap = el("terr-wrap");
      var terrSel = el("f-territory");
      if (state.scope === "intl") {
        terrWrap.hidden = false;
        var terrs = territoriesFor(state.country);
        /* "none" is the None entry's value, not a territory
           name, so it is exempt from this reconciliation. */
        if (state.territory && state.territory !== "none" &&
            terrs.indexOf(state.territory) === -1) state.territory = "";
        if (!terrs.length) {
          /* No territories in the record for this country (or
             no country picked yet): there is no territory
             choice to offer — None and All would be the same
             set — so the select says so and disables, as
             before. */
          terrSel.disabled = true;
          terrSel.innerHTML = '<option value="">' +
            (state.country ? "No territories in the record" : "Select a country first") +
            "</option>";
        } else {
          /* The Territory list leads with the same two
             explicit entries as the U.S. state list (Bill,
             2026-12-12): "None — no territory events" (value
             "none" — the country/national-level records only)
             and "All — all territory events" (value "" — the
             all-territories aggregate, the value it has always
             carried), then the individual territories. One
             rendering for both pages — the widget page's old
             "<Country> — national" label for the "" option is
             retired with the rest of the ambiguous naming. */
          terrSel.disabled = false;
          terrSel.innerHTML =
            '<option value="none"' + (state.territory === "none" ? " selected" : "") + ">None — no territory events</option>" +
            '<option value=""' + (state.territory === "" ? " selected" : "") + ">All — all territory events</option>" +
            terrs.map(function (t) {
              return "<option" + (state.territory === t ? " selected" : "") +
                ' value="' + esc(t) + '">' + esc(t) + "</option>";
            }).join("");
        }
        terrSel.value = state.territory;
      } else {
        terrWrap.hidden = true;
        terrSel.innerHTML = "";
        terrSel.value = "";
      }
      el("btn-locate").style.display = state.scope === "us" ? "" : "none";
      Array.prototype.forEach.call(document.querySelectorAll(".scope-switch button[data-scope]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-scope") === state.scope ? "true" : "false");
      });
      if (features.more) {
        el("f-category").value = state.category;
        el("f-q").value = state.q;
      }
      if (features.nat) el("f-nat").checked = state.includeNational;
      chrome();
    }

    function anyFilterActive() {
      return state.scope !== "us" ||
        state.usPlace !== defaultUsPlace ||
        !!state.country || !!state.territory ||
        (features.more && (!!state.category || !!state.q)) ||
        (features.nat && !state.includeNational);
    }

    /* The panel's chrome: the "Now showing" line, the Reset
       button's visibility, and the national-events row's
       visibility — one rendering of the state, both pages. */
    function chrome() {
      var bits = [state.scope === "intl" ? "International (United States included)" : "United States"];
      /* The U.S. aggregate (no place picked) names itself: it
         shows every state's records, so the summary says "all
         states" rather than letting the view pass as the
         national-level one — Nationwide is the national view
         (Bill's report, 2026-12-12). The widget picker can
         carry "" too since the None/All entries landed
         (2026-12-12); its summary names the aggregate the
         same way. */
      if (state.scope === "us" && !state.usPlace) bits.push("all states");
      if (state.scope === "intl" && state.country) bits.push(esc(state.country));
      if (state.scope === "intl" && state.territory) {
        bits.push(state.territory === "none" ? "no territory events" : esc(state.territory));
      }
      if (state.scope === "us" && state.usPlace) {
        bits.push(state.usPlace === "US" ? "nationwide"
          : esc(config.placeName(state.usPlace)) +
            (features.nat
              ? (state.includeNational ? " (including national events)" : " (state orders only)")
              : ""));
      }
      if (features.more && state.category) bits.push(esc(config.categoryLabel(state.category)));
      if (features.more && state.q) bits.push('search &ldquo;' + esc(state.q) + "&rdquo;");
      el("view-summary").innerHTML = "<strong>Now showing:</strong> " + bits.join(" · ") + ".";
      el("btn-reset").hidden = !anyFilterActive();
      if (features.nat) {
        el("nat-wrap").hidden = !(state.scope === "us" && state.usPlace &&
          state.usPlace !== "US" && usCodes().indexOf(state.usPlace) !== -1);
      }
    }

    function reset() {
      touched = true;
      state.scope = "us";
      state.usPlace = defaultUsPlace;
      state.country = "";
      state.territory = "";
      state.category = "";
      state.q = "";
      state.includeNational = true;
      fill();
      emit("reset");
    }

    /* Apply a whole selection at once (a page's own resolution
       of the shared state — the widget picker's opening pick,
       an fr-location follow). The territory is reconciled
       against the country in the same transition. */
    function setSelection(sel, reason) {
      if (!sel) return false;
      state.scope = sel.scope === "intl" ? "intl" : "us";
      if (typeof sel.usPlace === "string") state.usPlace = sel.usPlace;
      if (typeof sel.country === "string") state.country = sel.country;
      if (typeof sel.territory === "string") state.territory = sel.territory;
      fill();
      emit(reason || "program");
      return true;
    }

    function applyLocation(loc) {
      if (!applyLocationToState(state, loc, defaultUsPlace)) return false;
      fill();
      emit("location", { loc: loc });
      return true;
    }

    /* "Use my location": browser geolocation matched
       approximately against bounding boxes, client-side. It
       only sets the Place selection; a denial, an unavailable
       fix, or a point outside the covered record produces a
       small inline note and never blocks the page. */
    function locate() {
      var note = el("locate-note");
      function say(msg) { note.textContent = msg; note.hidden = false; }
      if (!("geolocation" in navigator)) {
        say("Location is not available in this browser — pick a state from the list.");
        return;
      }
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude, lng = pos.coords.longitude;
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
        if (!resolved || !applyLocationToState(state, resolved, defaultUsPlace)) {
          say("That location is outside the United States in the record — pick a state from the list.");
          return;
        }
        touched = true;
        fill();
        say("Showing " + (resolved.country === "us" && resolved.usState
          ? config.placeName(resolved.usState)
          : (window.FRGeo ? window.FRGeo.countryNames[resolved.country] : resolved.country)) +
          " — set from your approximate location.");
        emit("locate", { loc: resolved });
      }, function () {
        say("Location was not shared — pick a state from the list.");
      }, { timeout: 8000 });
    }

    /* ---- wiring ---- */
    /* Only the component's own scope buttons — the ones carrying
       data-scope — are wired and synced here. Other controls on a
       page may reuse the .scope-switch styling without being scope
       buttons (the widget picker's layout/theme switches do, with
       data-layout / data-theme instead); binding by the class
       alone once read their missing data-scope as a scope change
       to null, which fill() reconciles to "us" — flipping an
       international selection back to the United States whenever
       a layout or theme button was clicked (Bill's bug report,
       2026-12-11). */
    Array.prototype.forEach.call(document.querySelectorAll(".scope-switch button[data-scope]"), function (btn) {
      btn.addEventListener("click", function () {
        if (state.scope !== btn.getAttribute("data-scope")) {
          touched = true;
          state.scope = btn.getAttribute("data-scope");
          fill();
          emit("manual");
        }
      });
    });
    el("f-place").addEventListener("change", function (e) {
      touched = true;
      if (state.scope === "intl") { state.country = e.target.value; state.territory = ""; }
      else { state.usPlace = e.target.value; }
      fill();
      emit("manual");
    });
    el("f-territory").addEventListener("change", function (e) {
      touched = true;
      state.territory = e.target.value;
      chrome();
      emit("manual");
    });
    if (features.nat) {
      el("f-nat").addEventListener("change", function (e) {
        touched = true;
        state.includeNational = e.target.checked;
        chrome();
        emit("manual");
      });
    }
    if (features.more) {
      el("f-category").addEventListener("change", function (e) {
        touched = true;
        state.category = e.target.value;
        chrome();
        emit("manual");
      });
      el("f-q").addEventListener("input", function (e) {
        touched = true;
        state.q = e.target.value;
        chrome();
        emit("manual");
      });
      el("btn-more").addEventListener("click", function () {
        var d = el("more-drawer");
        var open = d.hidden;
        d.hidden = !open;
        this.setAttribute("aria-expanded", open ? "true" : "false");
      });
      if (state.category || state.q) {
        el("more-drawer").hidden = false;
        el("btn-more").setAttribute("aria-expanded", "true");
      }
    }
    if (features.subscribe) {
      el("btn-subscribe").addEventListener("click", function () {
        var p = el("sub-popover");
        var open = p.hidden;
        p.hidden = !open;
        this.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
    el("btn-reset").addEventListener("click", reset);
    el("btn-locate").addEventListener("click", locate);
    /* When a location becomes known or changes after this
       dialog was built, the country list re-sorts around it —
       presentation only, the selection untouched. (The page's
       own fr-location handling still applies the location
       itself; only the International list carries countries.) */
    window.addEventListener("fr-location", function () {
      if (state.scope === "intl") fill();
    });

    fill();

    return {
      state: state,
      fill: fill,
      chrome: chrome,
      reset: reset,
      locate: locate,
      applyLocation: applyLocation,
      setSelection: setSelection,
      isTouched: function () { return touched; },
      markTouched: function () { touched = true; }
    };
  }

  /* ============ the country-only picker ============
   * Calendar & Flag Code pages: the dialog's filter block
   * simplified to one control — a labeled Country dropdown,
   * <select data-country-select> inside the shared filter-panel
   * markup — over sections marked [data-country-section]. The
   * country list is read from the dropdown's own options, which
   * the generator builds from the same country data as the
   * sections, so a newly covered country needs no code change
   * here. Resolution: ?country= param -> cookie -> timezone
   * (provisional, until the bootstrap's geo result arrives) ->
   * the first option. A manual change applies immediately and
   * goes through the shared writer, FRPrefs.setLocation
   * (source "manual") — which is where the territory rule is
   * enforced for the saved state: the register's territory
   * survives only while the saved country is unchanged — and
   * updates the URL (?country=, via replaceState) immediately.
   * Without JavaScript every section simply stays visible. */
  function initCountrySwitcher() {
    if (!window.FRPrefs || !window.FRGeo) return;
    var sel = document.querySelector("[data-country-select]");
    var sections = document.querySelectorAll("[data-country-section]");
    if (!sel || !sections.length) return;
    var COUNTRY_CODES = [];
    for (var i = 0; i < sel.options.length; i++) {
      COUNTRY_CODES.push(sel.options[i].value);
    }
    if (!COUNTRY_CODES.length) return;
    var manual = false;
    var urlCountry = "";
    try {
      var q = new URLSearchParams(window.location.search || "").get("country");
      if (q && COUNTRY_CODES.indexOf(q) !== -1) urlCountry = q;
    } catch (e) { urlCountry = ""; }
    var chosen = urlCountry || "";
    if (!chosen) {
      var saved = window.FRPrefs.get().country;
      if (saved && COUNTRY_CODES.indexOf(saved) !== -1) chosen = saved;
    }
    if (!chosen) chosen = window.FRGeo.countryFromTimezone();
    if (COUNTRY_CODES.indexOf(chosen) === -1) chosen = COUNTRY_CODES[0];
    /* Bill's country ordering: the options the generator baked
       in are alphabetical; move the viewer's own country (when
       the location model knows it — saved location first, then
       the timezone inference) to the top. A ?country= view is a
       shared link's choice, not the viewer's location, so it
       never drives the order. */
    sortSelectOptions(sel, viewerCountryCode());
    function apply(code, push) {
      sections.forEach(function (s) {
        s.hidden = s.getAttribute("data-country-section") !== code;
      });
      sel.value = code;
      if (push && window.history && window.history.replaceState) {
        var p = new URLSearchParams(window.location.search || "");
        p.set("country", code);
        window.history.replaceState(null, "", "?" + p.toString());
      }
    }
    sel.addEventListener("change", function () {
      manual = true;
      var code = sel.value;
      var cur = window.FRPrefs.get();
      window.FRPrefs.setLocation({
        country: code,
        usState: code === "us" ? (cur.usState || null) : null,
        source: "manual"
      });
      apply(code, true);
    });
    window.addEventListener("fr-location", function (e) {
      /* A newly resolved location re-sorts the list around the
         viewer's country even when the view itself is pinned
         (manual pick or a ?country= link) — order is
         presentation only and never disturbs the selection. */
      var vc = e.detail && e.detail.country;
      if (vc && COUNTRY_CODES.indexOf(vc) !== -1) sortSelectOptions(sel, vc);
      if (manual || urlCountry) return;
      var c = e.detail && e.detail.country;
      if (c && COUNTRY_CODES.indexOf(c) !== -1) apply(c, false);
    });
    apply(chosen, false);
  }

  window.FRPlace = {
    createFilter: createFilter,
    initCountrySwitcher: initCountrySwitcher,
    applyLocationToState: applyLocationToState,
    blankState: blankState,
    orderCountryNames: orderCountryNames,
    viewerCountryCode: viewerCountryCode
  };

  /* The country switcher auto-runs on the pages that carry it
     (Calendar, Flag Code); the dialog pages create their filter
     explicitly. */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCountrySwitcher);
  } else {
    initCountrySwitcher();
  }
})();
