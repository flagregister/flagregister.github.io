/* Flag Register — Copy notice / Add to calendar for a single
 * event page (Bill, 2026-12-10: the two actions the listing cards
 * carry, repeated on the event's own page). The page embeds its
 * record as window.FR_EVENT — the same record shape the register's
 * data.js carries — plus window.FR_PLACE_NAME, the resolved U.S.
 * place name for that record. noticeText / calMenuHTML / icsFor
 * below are the register's own implementations (templates/app.js),
 * carried over unchanged so the notice text, the calendar links,
 * and the .ics payload are identical wherever the actions appear;
 * only the event lookup differs — one page, one event. */
(function () {
  "use strict";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function fmtDate(iso) {
    if (!iso) return "";
    var p = String(iso).split("-");
    return MONTHS[parseInt(p[1], 10) - 1] + " " + parseInt(p[2], 10) + ", " + p[0];
  }
  function placeName(code) {
    return window.FR_PLACE_NAME || code;
  }

  /* Terminology (Bill, 2026-12-10): the covered Commonwealth
     countries officially say "half-mast"; everything else defaults
     to "half-staff", the Flag Code's term. Mirrors the generator's
     term_for() and app.js's termFor(). */
  var HALF_MAST_COUNTRIES = ["Canada", "Australia", "United Kingdom", "New Zealand",
    "Netherlands", "Germany", "Ireland", "India", "Philippines", "South Africa",
    "Singapore"];
  function termFor(country) {
    return HALF_MAST_COUNTRIES.indexOf(country || "") !== -1 ? "half-mast" : "half-staff";
  }

  function findEvent(id) {
    var ev = window.FR_EVENT;
    return ev && ev.id === id ? ev : null;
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
    var evId = btn.getAttribute("data-ev") || "";
    if (!evId && act === "ics") {
      /* The menu's Download .ics anchor carries no data-ev of its
         own; resolve the event from the Add to calendar button in
         the same action row (the register's fix in app.js). */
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

  /* Escape closes an open Add-to-calendar menu and returns focus
     to its button (mirrors the register's handling in app.js). */
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" && e.key !== "Esc") return;
    var menu = document.querySelector(".cal-menu:not([hidden])");
    if (menu) {
      var mbtn = menu.parentElement.querySelector('[data-act="cal"]');
      menu.hidden = true;
      if (mbtn) { mbtn.setAttribute("aria-expanded", "false"); mbtn.focus(); }
    }
  });
})();
