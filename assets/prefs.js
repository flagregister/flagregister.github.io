/* Flag Register — shared preferences + location bootstrap
 * (Changes 3 & 4, as amended by Bill, 2026-12-10).
 *
 * ONE first-party cookie, `fr_prefs`, a small JSON object, ~180-day
 * expiry, path=/, SameSite=Lax, shared by every surface (register,
 * Flag Calendar, Flag Code, widget landing). Schema (v2):
 *
 *   country         country code: the covered set (us | ca | au |
 *                   gb | nz | nl | de | ie | in | ph | za | sg | tw | kr) plus,
 *                   since 2026-12-11, every other country with
 *                   register records (the generated extension
 *                   below)
 *   usState         U.S. state/territory code, or null
 *   source          how the location was set: geo | manual | inferred
 *   locateAttempted true once the one-time locate attempt has run
 *   filters         the register's last-used filter values
 *   widget          the widget picker's last place code
 *   notice          1 once the cookie notice has been dismissed
 *
 * The cookie stores ONLY place codes and preference values — never
 * raw latitude/longitude or anything else. No tracking, no
 * advertising; nothing is sent to third parties.
 *
 * LOCATION BOOTSTRAP — identical on every surface:
 *   1. An explicit URL query parameter beats everything (a shared
 *      link reproduces its view; surfaces implement this in their
 *      own init and the bootstrap never overrides a URL choice).
 *   2. A saved cookie location beats inference and is applied as-is.
 *   3. First visit (no cookie location yet): the bootstrap tries to
 *      locate the visitor — it writes locateAttempted to the cookie
 *      IMMEDIATELY, then calls the browser geolocation API (which
 *      prompts once; the flag means the prompt can only ever fire
 *      once per visitor, from whichever surface they land on first).
 *      On success the coordinates are resolved by bounding box to a
 *      country (and, for the U.S., a state) and saved with
 *      source "geo". On denial, timeout, or unavailability, the
 *      timezone-inferred country is saved as the soft default with
 *      source "inferred" (state unset), falling back to the United
 *      States when the timezone is outside the covered set.
 *   A resolved location is announced on window as a "fr-location"
 *   CustomEvent ({country, usState, source}); surfaces that have
 *   not been given a URL choice and have not been touched by the
 *   visitor apply it when it arrives.
 *
 * MANUAL CHANGES WIN EVERYWHERE: picking a place on the register,
 * a country on the calendar / flag-code switcher, or a place in the
 * widget picker all go through FRPrefs.setLocation(), which keeps
 * country + usState in sync (picking Illinois implies country US;
 * picking Canada clears the U.S. state), marks source "manual", and
 * syncs the register's saved filters and the widget picker's saved
 * place to the same location, so every other surface's next load
 * opens on it.
 */
(function () {
  "use strict";
  var COOKIE = "fr_prefs";
  var DAYS = 180;

  var COUNTRY_NAMES = { us: "United States", ca: "Canada", au: "Australia",
    gb: "United Kingdom", nz: "New Zealand", nl: "Netherlands", de: "Germany",
    ie: "Ireland", in: "India", ph: "Philippines", za: "South Africa",
    sg: "Singapore", tw: "Taiwan", kr: "South Korea" };
  var NAME_TO_CODE = { "United States": "us", "Canada": "ca", "Australia": "au",
    "United Kingdom": "gb", "New Zealand": "nz", "Netherlands": "nl",
    "Germany": "de", "Ireland": "ie", "India": "in", "Philippines": "ph",
    "South Africa": "za", "Singapore": "sg", "Taiwan": "tw",
    "South Korea": "kr" };
  var WIDGET_NATIONAL = { us: "us", ca: "canada", au: "australia",
    gb: "united-kingdom", nz: "new-zealand", nl: "netherlands", de: "germany",
    ie: "ireland", "in": "india", ph: "philippines", za: "south-africa",
    sg: "singapore", tw: "taiwan", kr: "south-korea" };
  var COUNTRY_CODES = ["us", "ca", "au", "gb", "nz", "nl", "de", "ie", "in",
    "ph", "za", "sg", "tw", "kr"];
  /* The four tables above carry the covered countries statically.
     generate.py replaces the marker below with Object.assign /
     push statements extending all four tables to every further
     country with register records (the widget extension, Bill,
     2026-12-11), derived from the same data as the widgets
     themselves — so a place picked for any country with records
     is honored by setLocation and by the bootstrap on every
     surface, and these tables can never lag the widget picker. */
    Object.assign(COUNTRY_NAMES, {"at": "Austria", "bs": "Bahamas", "bd": "Bangladesh", "bb": "Barbados", "be": "Belgium", "br": "Brazil", "cl": "Chile", "co": "Colombia", "cu": "Cuba", "cd": "Democratic Republic of the Congo", "dk": "Denmark", "do": "Dominican Republic", "et": "Ethiopia", "fm": "Federated States of Micronesia", "fi": "Finland", "fr": "France", "gh": "Ghana", "gr": "Greece", "gy": "Guyana", "ht": "Haiti", "id": "Indonesia", "it": "Italy", "jo": "Jordan", "ke": "Kenya", "kw": "Kuwait", "lb": "Lebanon", "mu": "Mauritius", "me": "Montenegro", "np": "Nepal", "ng": "Nigeria", "no": "Norway", "pk": "Pakistan", "pl": "Poland", "pt": "Portugal", "qa": "Qatar", "es": "Spain", "lk": "Sri Lanka", "se": "Sweden", "th": "Thailand", "ae": "United Arab Emirates", "ve": "Venezuela", "vn": "Vietnam"});
  Object.assign(NAME_TO_CODE, {"Austria": "at", "Bahamas": "bs", "Bangladesh": "bd", "Barbados": "bb", "Belgium": "be", "Brazil": "br", "Chile": "cl", "Colombia": "co", "Cuba": "cu", "Democratic Republic of the Congo": "cd", "Denmark": "dk", "Dominican Republic": "do", "Ethiopia": "et", "Federated States of Micronesia": "fm", "Finland": "fi", "France": "fr", "Ghana": "gh", "Greece": "gr", "Guyana": "gy", "Haiti": "ht", "Indonesia": "id", "Italy": "it", "Jordan": "jo", "Kenya": "ke", "Kuwait": "kw", "Lebanon": "lb", "Mauritius": "mu", "Montenegro": "me", "Nepal": "np", "Nigeria": "ng", "Norway": "no", "Pakistan": "pk", "Poland": "pl", "Portugal": "pt", "Qatar": "qa", "Spain": "es", "Sri Lanka": "lk", "Sweden": "se", "Thailand": "th", "United Arab Emirates": "ae", "Venezuela": "ve", "Vietnam": "vn"});
  Object.assign(WIDGET_NATIONAL, {"at": "austria", "bs": "bahamas", "bd": "bangladesh", "bb": "barbados", "be": "belgium", "br": "brazil", "cl": "chile", "co": "colombia", "cu": "cuba", "cd": "democratic-republic-of-the-congo", "dk": "denmark", "do": "dominican-republic", "et": "ethiopia", "fm": "federated-states-of-micronesia", "fi": "finland", "fr": "france", "gh": "ghana", "gr": "greece", "gy": "guyana", "ht": "haiti", "id": "indonesia", "it": "italy", "jo": "jordan", "ke": "kenya", "kw": "kuwait", "lb": "lebanon", "mu": "mauritius", "me": "montenegro", "np": "nepal", "ng": "nigeria", "no": "norway", "pk": "pakistan", "pl": "poland", "pt": "portugal", "qa": "qatar", "es": "spain", "lk": "sri-lanka", "se": "sweden", "th": "thailand", "ae": "united-arab-emirates", "ve": "venezuela", "vn": "vietnam"});
  COUNTRY_CODES.push("at", "bs", "bd", "bb", "be", "br", "cl", "co", "cu", "cd", "dk", "do", "et", "fm", "fi", "fr", "gh", "gr", "gy", "ht", "id", "it", "jo", "ke", "kw", "lb", "mu", "me", "np", "ng", "no", "pk", "pl", "pt", "qa", "es", "lk", "se", "th", "ae", "ve", "vn");

  function read() {
    try {
      var parts = document.cookie ? document.cookie.split(";") : [];
      for (var i = 0; i < parts.length; i++) {
        var kv = parts[i].split("=");
        if (kv[0].replace(/^\s+|\s+$/g, "") === COOKIE) {
          return JSON.parse(decodeURIComponent(kv.slice(1).join("="))) || {};
        }
      }
    } catch (e) { /* a malformed cookie reads as no preferences */ }
    return {};
  }

  function write(prefs) {
    try {
      var exp = new Date(Date.now() + DAYS * 86400000).toUTCString();
      document.cookie = COOKIE + "=" + encodeURIComponent(JSON.stringify(prefs)) +
        "; expires=" + exp + "; path=/; SameSite=Lax";
    } catch (e) { /* cookies unavailable — preferences simply don't persist */ }
  }

  var FRPrefs = {
    get: function () { return read(); },
    /* Merge a patch into the stored object and write it back. */
    set: function (patch) {
      var p = read();
      for (var k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) p[k] = patch[k];
      }
      p.v = 2;
      write(p);
      return p;
    },
    clear: function () {
      document.cookie = COOKIE + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax";
    },
    /* The one writer for location changes (bootstrap + every
       manual pick on every surface). loc: {country, usState,
       source}. Keeps the register's saved filters and the widget
       picker's saved place in sync with the location, unless
       opts.keepWidget is set (the change came from the widget
       picker itself, which records its exact place separately). */
    setLocation: function (loc, opts) {
      opts = opts || {};
      var p = read();
      p.country = loc.country;
      p.usState = loc.usState || null;
      p.source = loc.source;
      if (opts.attempted) p.locateAttempted = true;
      var f = p.filters || {};
      if (loc.country === "us") {
        f.scope = "us";
        /* A country-level U.S. write (usState null — the timezone
           inference, a country-switcher pick of "United States")
           carries no state, so it must not silently revoke the
           register's Nationwide selection (place "US"): that
           selection is a U.S.-level place, not a state, and
           losing it dropped the register back to the all-states
           aggregate while the page still called the view
           "United States" — Bill's twice-reported "national view
           includes state proclamations" bug, 2026-12-12. A write
           naming an actual state still governs, as before. */
        f.place = loc.usState || (f.place === "US" ? "US" : "");
        f.country = "";
        f.territory = "";
      } else {
        f.scope = "intl";
        f.place = "";
        /* A territory belongs to its country. Keep the saved
           territory when this write is for the country it belongs
           to — the register's savePrefs stores its territory pick
           in the filters immediately before calling setLocation,
           and clearing the territory unconditionally here wiped
           that pick before any surface (including the register
           itself, on reload) could read it back. A write for a
           DIFFERENT country clears it. */
        var cname = COUNTRY_NAMES[loc.country] || "";
        f.territory = (f.country === cname) ? (f.territory || "") : "";
        f.country = cname;
      }
      if (f.category === undefined) f.category = "";
      if (f.nat === undefined) f.nat = true;
      p.filters = f;
      if (!opts.keepWidget) {
        p.widget = loc.country === "us" && loc.usState
          ? loc.usState.toLowerCase()
          : (WIDGET_NATIONAL[loc.country] || "us");
      }
      p.v = 2;
      write(p);
      return p;
    }
  };
  window.FRPrefs = FRPrefs;

  /* ---- geography: timezone inference + bounding boxes ---- */
  var CA_TZ = ["America/Toronto", "America/Montreal", "America/Vancouver",
    "America/Winnipeg", "America/Edmonton", "America/Halifax", "America/St_Johns",
    "America/Regina", "America/Whitehorse", "America/Yellowknife", "America/Iqaluit",
    "America/Moncton", "America/Glace_Bay", "America/Goose_Bay", "America/Blanc-Sablon",
    "America/Creston", "America/Dawson", "America/Dawson_Creek", "America/Fort_Nelson",
    "America/Inuvik", "America/Rankin_Inlet", "America/Resolute", "America/Atikokan",
    "America/Pangnirtung", "America/Nipigon", "America/Thunder_Bay",
    "America/Cambridge_Bay", "America/Swift_Current",
    "Canada/Eastern", "Canada/Central", "Canada/Mountain", "Canada/Pacific",
    "Canada/Atlantic", "Canada/Newfoundland", "Canada/Saskatchewan", "Canada/Yukon"];
  var AU_TZ = ["Australia/Sydney", "Australia/Melbourne", "Australia/Brisbane",
    "Australia/Perth", "Australia/Adelaide", "Australia/Hobart", "Australia/Darwin",
    "Australia/Canberra", "Australia/Lord_Howe", "Australia/Broken_Hill",
    "Australia/Currie", "Australia/Eucla", "Australia/Lindeman",
    "Australia/ACT", "Australia/NSW", "Australia/Queensland", "Australia/South",
    "Australia/Tasmania", "Australia/Victoria", "Australia/West", "Australia/North",
    "Australia/Yancowinna"];

  function countryFromTimezone() {
    var tz = "";
    try { tz = (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone || ""; } catch (e) { tz = ""; }
    if (CA_TZ.indexOf(tz) !== -1) return "ca";
    if (AU_TZ.indexOf(tz) !== -1) return "au";
    if (tz === "Europe/London") return "gb";
    if (tz === "Pacific/Auckland" || tz === "Pacific/Chatham") return "nz";
    if (tz === "Europe/Amsterdam") return "nl";
    if (tz === "Europe/Berlin" || tz === "Europe/Busingen") return "de";
    if (tz === "Europe/Dublin") return "ie";
    if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") return "in";
    if (tz === "Asia/Manila") return "ph";
    if (tz === "Africa/Johannesburg") return "za";
    if (tz === "Asia/Singapore") return "sg";
    if (tz === "Asia/Taipei") return "tw";
    if (tz === "Asia/Seoul") return "kr";
    return "us";
  }

  /* U.S. state bounding boxes [latMin, latMax, lngMin, lngMax] —
     the canonical copy of the register's table (the register's own
     locate keeps a fallback copy and prefers this resolver). */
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
  /* Country bounding boxes, checked after the state boxes (a point
     in a U.S. state box is the U.S. by definition here) and before
     the broad U.S. box. Bounding boxes are approximate — the same
     limitation the register's locate has always carried. */
  var COUNTRY_BBOX = [
    ["ca", [41.7, 83.1, -141.0, -52.6]],
    ["au", [-43.6, -10.4, 113.0, 153.6]],
    ["gb", [49.9, 58.7, -8.2, 1.8]],
    ["nz", [-47.3, -34.4, 166.4, 178.6]],
    ["us", [24.4, 71.4, -180.0, -66.9]]
  ];
  function inBox(lat, lng, b) {
    return lat >= b[0] && lat <= b[1] && lng >= b[2] && lng <= b[3];
  }
  function resolveCoordinates(lat, lng) {
    var code = "";
    Object.keys(STATE_BBOX).forEach(function (c) {
      if (inBox(lat, lng, STATE_BBOX[c])) code = c;
    });
    if (code) return { country: "us", usState: code };
    for (var i = 0; i < COUNTRY_BBOX.length; i++) {
      if (inBox(lat, lng, COUNTRY_BBOX[i][1])) {
        return { country: COUNTRY_BBOX[i][0], usState: null };
      }
    }
    return null;
  }
  window.FRGeo = {
    countryFromTimezone: countryFromTimezone,
    resolveCoordinates: resolveCoordinates,
    countryNames: COUNTRY_NAMES,
    nameToCode: NAME_TO_CODE,
    widgetNational: WIDGET_NATIONAL
  };

  function announceLocation(loc) {
    try {
      window.dispatchEvent(new window.CustomEvent("fr-location", {
        detail: { country: loc.country, usState: loc.usState || null, source: loc.source }
      }));
    } catch (e) { /* older engines: surfaces fall back to the cookie on next load */ }
  }

  /* ---- the first-visit locate flow ---- */
  function softDefault() {
    var loc = { country: countryFromTimezone(), usState: null, source: "inferred" };
    FRPrefs.setLocation(loc);
    announceLocation(loc);
  }
  function firstVisitLocate() {
    /* The attempt flag is written FIRST, before the prompt can
       fire: whatever happens next — grant, denial, dismissal —
       the prompt can never fire again for this visitor. */
    FRPrefs.set({ locateAttempted: true });
    if (!("geolocation" in navigator) || !navigator.geolocation) {
      softDefault();
      return;
    }
    var settled = false;
    function fail() { if (!settled) { settled = true; softDefault(); } }
    try {
      navigator.geolocation.getCurrentPosition(function (pos) {
        if (settled) return;
        settled = true;
        var loc = resolveCoordinates(pos.coords.latitude, pos.coords.longitude);
        if (loc) {
          loc.source = "geo";
          FRPrefs.setLocation(loc);
          announceLocation(loc);
        } else {
          softDefault();
        }
      }, fail, { timeout: 8000, maximumAge: 600000 });
    } catch (e) { fail(); }
  }
  function bootstrapLocation() {
    var p = FRPrefs.get();
    if (p.country && COUNTRY_CODES.indexOf(p.country) !== -1) return; // cookie wins
    if (p.locateAttempted) { softDefault(); return; } // attempted once, nothing saved
    firstVisitLocate();
  }

  /* ---- cookie notice ----
   * Disclosure, not a consent wall: a slim bar shown on first visit
   * (until dismissed — the dismissal is remembered in the cookie
   * itself). The About link is resolved against this script's own
   * URL so it works from pages at any depth. */
  function siteRoot() {
    var s = document.currentScript;
    if (!s) {
      var all = document.querySelectorAll('script[src*="assets/prefs.js"]');
      s = all.length ? all[all.length - 1] : null;
    }
    if (s && s.src) {
      var i = s.src.indexOf("assets/prefs.js");
      if (i !== -1) return s.src.slice(0, i);
    }
    return "/";
  }
  function initNotice() {
    if (document.body && document.body.getAttribute("data-no-notice")) return;
    if (FRPrefs.get().notice) return;
    var bar = document.createElement("div");
    bar.className = "cookie-notice";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Cookie notice");
    bar.innerHTML = "<p>Flag Register uses <strong>one cookie</strong> to remember your " +
      "place and filters. Visits are counted with GoatCounter — no cookies, no personal data, no advertising. " +
      '<a href="' + siteRoot() + 'about.html#cookies">Cookies &amp; privacy</a></p>';
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mini-btn";
    btn.textContent = "Got it";
    btn.addEventListener("click", function () {
      FRPrefs.set({ notice: 1 });
      if (bar.parentElement) bar.parentElement.removeChild(bar);
    });
    bar.appendChild(btn);
    document.body.appendChild(bar);
  }

  /* ---- About page: "Clear my saved place & filters" ---- */
  function initClearButton() {
    var btn = document.getElementById("fr-clear-prefs");
    if (!btn) return;
    btn.addEventListener("click", function () {
      FRPrefs.clear();
      window.location.reload();
    });
  }

  function init() {
    /* The country switcher that used to live here moved to
       assets/placefilter.js (FRPlace.initCountrySwitcher) — it
       is the same shared place-selection code the register and
       widget dialogs run, and it still writes through
       FRPrefs.setLocation below. */
    initNotice();
    initClearButton();
    bootstrapLocation();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
