(function () {
  "use strict";

  var OPEN_HOUR = 8 * 60 + 30;   // 8:30
  var CLOSE_HOUR = 17 * 60 + 30; // 5:30
  var OPEN_DAYS = [2, 3, 4, 5, 6]; // Tue–Sat
  var DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function shopClock() {
    var parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(new Date());

    var map = {};
    parts.forEach(function (p) { map[p.type] = p.value; });

    var hours = parseInt(map.hour, 10) % 24;
    var minutes = parseInt(map.minute, 10);
    var day = DAY_SHORT.indexOf(map.weekday);

    return { day: day, minutes: hours * 60 + minutes };
  }

  function clockLabel(minutes) {
    var h = Math.floor(minutes / 60);
    var m = minutes % 60;
    var suffix = h >= 12 ? "pm" : "am";
    var hour12 = h % 12 === 0 ? 12 : h % 12;
    return hour12 + ":" + String(m).padStart(2, "0") + suffix;
  }

  function nextOpenDay(fromDay) {
    for (var i = 1; i <= 7; i++) {
      var d = (fromDay + i) % 7;
      if (OPEN_DAYS.indexOf(d) !== -1) return d;
    }
    return 2;
  }

  function markToday(now) {
    var rows = document.querySelectorAll(".hours tr[data-day]");
    var today = now.day;

    rows.forEach(function (row) {
      var isToday = Number(row.getAttribute("data-day")) === today;
      var th = row.querySelector("th");
      var tag = th && th.querySelector(".today-tag");

      if (isToday) {
        row.setAttribute("data-today", "");
        if (th && !tag) {
          tag = document.createElement("span");
          tag.className = "today-tag";
          tag.textContent = "today";
          th.appendChild(document.createTextNode(" "));
          th.appendChild(tag);
        }
        return;
      }

      row.removeAttribute("data-today");
      if (tag) tag.remove();
    });
  }

  function renderStatus() {
    var el = document.getElementById("status");
    var text = document.getElementById("status-text");
    if (!el || !text) return;

    var now = shopClock();
    markToday(now);
    var isOpenDay = OPEN_DAYS.indexOf(now.day) !== -1;
    var isOpen = isOpenDay && now.minutes >= OPEN_HOUR && now.minutes < CLOSE_HOUR;

    if (isOpen) {
      el.dataset.state = "open";
      text.textContent = "Open now · closes " + clockLabel(CLOSE_HOUR);
      return;
    }

    el.dataset.state = "closed";

    if (isOpenDay && now.minutes < OPEN_HOUR) {
      text.textContent = "Closed · opens " + clockLabel(OPEN_HOUR) + " today";
      return;
    }

    var next = nextOpenDay(now.day);
    var label = (next === now.day + 1) ? "tomorrow" : DAY_NAMES[next];
    text.textContent = "Closed · opens " + label + " at " + clockLabel(OPEN_HOUR);
  }

  function setupCopy() {
    var buttons = document.querySelectorAll("[data-copy]");
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        var value = button.getAttribute("data-copy");
        var label = button.querySelector("span");
        var original = label ? label.textContent : "";

        var done = function () {
          if (!label) return;
          label.textContent = "Copied";
          setTimeout(function () { label.textContent = original; }, 1600);
        };

        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(value).then(done, fallback);
        } else {
          fallback();
        }

        function fallback() {
          var area = document.createElement("textarea");
          area.value = value;
          area.setAttribute("readonly", "");
          area.style.position = "fixed";
          area.style.opacity = "0";
          document.body.appendChild(area);
          area.select();
          try { document.execCommand("copy"); done(); } catch (e) { /* nothing to do */ }
          document.body.removeChild(area);
        }
      });
    });
  }

  function setupMapFallback() {
    var frame = document.querySelector(".visit__map iframe");
    var fallback = document.querySelector(".visit__map .map__fallback");
    var note = document.querySelector(".visit__map .map__fallback span");
    if (!frame || !note || !fallback) return;

    var loaded = false;
    frame.addEventListener("load", function () { loaded = true; });

    setTimeout(function () {
      if (loaded) return;
      note.textContent = "Map did not load — open it in Google Maps";
      fallback.removeAttribute("aria-hidden");
      fallback.setAttribute("role", "status");
    }, 8000);
  }

  function stampYear() {
    var year = document.getElementById("year");
    if (year) year.textContent = String(new Date().getFullYear());
  }

  renderStatus();
  setupCopy();
  setupMapFallback();
  stampYear();

  // Keep the status honest if the tab stays open across a closing time.
  setInterval(renderStatus, 60000);
})();
