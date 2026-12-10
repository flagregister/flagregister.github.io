/* Flag Register — shared visitor preferences (Changes 3 & 4,
 * Bill, 2026-12-10).
 *
 * One first-party cookie, `fr_prefs`, a small JSON object, ~180-day
 * expiry, path=/, SameSite=Lax. It stores ONLY preference values:
 * the register's last-used filters, the Calendar / Flag Code country
 * selection, the widget picker's place, the visitor's resolved home
 * place (state / country / territory codes, set by "Use my location"
 * or a manual place pick), and whether the cookie notice has been
 * dismissed. NEVER raw latitude/longitude or anything else. There is
 * no tracking and no advertising; nothing is sent to third parties.
 *
 * Precedence everywhere: explicit URL query params (shared links)
 * beat the cookie; the cookie beats first-visit inference (the
 * timezone country below); any manual change updates the cookie
 * immediately.
 *
 * The timezone inference preselects a covered country WITHOUT any
 * geolocation permission prompt: Intl.DateTimeFormat's resolved
 * timezone is mapped to a country for the covered set (United
 * States, Canada, Australia, United Kingdom, New Zealand), falling
 * back to the United States for any other zone. The register's
 * "Use my location" button remains the only prompted flow.
 */
(function () {
  "use strict";
  var COOKIE = "fr_prefs";
  var DAYS = 180;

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
      p.v = 1;
      write(p);
      return p;
    },
    clear: function () {
      document.cookie = COOKIE + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax";
    }
  };
  window.FRPrefs = FRPrefs;

  /* ---- timezone -> country (covered set) ---- */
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
    return "us";
  }
  window.FRGeo = { countryFromTimezone: countryFromTimezone };

  /* ---- country switcher (Calendar & Flag Code pages) ----
   * Markup convention: links/buttons with [data-country-btn="us|ca|
   * au|gb|nz"] and sections with [data-country-section="<code>"].
   * Resolution: ?country= param -> cookie -> timezone -> "us".
   * A manual switch updates the cookie and the URL (?country=, via
   * replaceState) immediately. Without JavaScript every section
   * simply stays visible. */
  var COUNTRY_CODES = ["us", "ca", "au", "gb", "nz"];
  function initSwitcher() {
    var btns = document.querySelectorAll("[data-country-btn]");
    var sections = document.querySelectorAll("[data-country-section]");
    if (!btns.length || !sections.length) return;
    var chosen = "";
    try {
      var q = new URLSearchParams(window.location.search || "").get("country");
      if (q && COUNTRY_CODES.indexOf(q) !== -1) chosen = q;
    } catch (e) { chosen = ""; }
    if (!chosen) {
      var saved = FRPrefs.get().country;
      if (saved && COUNTRY_CODES.indexOf(saved) !== -1) chosen = saved;
    }
    if (!chosen) chosen = countryFromTimezone();
    function apply(code, push) {
      sections.forEach(function (s) {
        s.hidden = s.getAttribute("data-country-section") !== code;
      });
      btns.forEach(function (b) {
        /* Links, not toggle buttons: the active country is marked
           with aria-current (aria-pressed is not allowed on links —
           axe aria-allowed-attr, 2026-12-10). */
        var on = b.getAttribute("data-country-btn") === code;
        if (on) b.setAttribute("aria-current", "true");
        else b.removeAttribute("aria-current");
      });
      FRPrefs.set({ country: code });
      if (push && window.history && window.history.replaceState) {
        var p = new URLSearchParams(window.location.search || "");
        p.set("country", code);
        window.history.replaceState(null, "", "?" + p.toString());
      }
    }
    btns.forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault();
        apply(b.getAttribute("data-country-btn"), true);
      });
    });
    apply(chosen, false);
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
      "place and filters — nothing else. No tracking, no advertising. " +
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
    initSwitcher();
    initNotice();
    initClearButton();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
