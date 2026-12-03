(function () {
  "use strict";

  /* header shadow */
  var head = document.querySelector(".site-head");
  var onScroll = function () {
    if (head) head.classList.toggle("is-stuck", window.scrollY > 4);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* gallery filter */
  var chips = Array.prototype.slice.call(document.querySelectorAll(".chip"));
  var shots = Array.prototype.slice.call(document.querySelectorAll("#gallery .shot"));

  function applyFilter(name) {
    chips.forEach(function (chip) {
      var on = chip.getAttribute("data-filter") === name;
      chip.classList.toggle("is-on", on);
      chip.setAttribute("aria-pressed", String(on));
    });
    shots.forEach(function (shot) {
      var show = name === "all" || shot.getAttribute("data-cat") === name;
      shot.classList.toggle("is-hidden", !show);
    });
  }

  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      applyFilter(chip.getAttribute("data-filter"));
    });
  });

  document.querySelectorAll("[data-jump]").forEach(function (link) {
    link.addEventListener("click", function () {
      applyFilter(link.getAttribute("data-jump"));
    });
  });

  /* lightbox */
  var box = document.getElementById("lightbox");
  var boxImg = box && box.querySelector("img");
  var boxCap = box && box.querySelector("figcaption");
  var lastFocus = null;
  var current = -1;

  function visibleButtons() {
    return Array.prototype.slice.call(document.querySelectorAll(".shot:not(.is-hidden) .shot__btn"));
  }

  function show(index) {
    var buttons = visibleButtons();
    if (!buttons.length) return;
    current = (index + buttons.length) % buttons.length;
    var btn = buttons[current];
    boxImg.src = btn.getAttribute("data-img");
    var inner = btn.querySelector("img");
    boxImg.alt = inner ? inner.alt : "";
    boxCap.textContent = btn.getAttribute("data-cap") || "";
  }

  function open(btn) {
    lastFocus = btn;
    show(visibleButtons().indexOf(btn));
    box.hidden = false;
    document.body.classList.add("is-locked");
    var close = box.querySelector(".lightbox__close");
    if (close) close.focus();
  }

  function close() {
    box.hidden = true;
    document.body.classList.remove("is-locked");
    if (lastFocus) lastFocus.focus();
  }

  if (box) {
    document.querySelectorAll(".shot__btn").forEach(function (btn) {
      btn.addEventListener("click", function () { open(btn); });
    });

    box.querySelector(".lightbox__close").addEventListener("click", close);
    box.querySelector(".lightbox__prev").addEventListener("click", function () { show(current - 1); });
    box.querySelector(".lightbox__next").addEventListener("click", function () { show(current + 1); });
    box.addEventListener("click", function (event) {
      if (event.target === box) close();
    });
    document.addEventListener("keydown", function (event) {
      if (box.hidden) return;
      if (event.key === "Escape") { close(); return; }
      if (event.key === "ArrowRight") { show(current + 1); return; }
      if (event.key === "ArrowLeft") { show(current - 1); }
    });
  }

  /* map fallback */
  var map = document.querySelector(".visit__map iframe");
  var fallback = document.querySelector(".visit__map .map__fallback");
  if (map && fallback) {
    var loaded = false;
    map.addEventListener("load", function () { loaded = true; });
    setTimeout(function () {
      if (loaded) return;
      var note = fallback.querySelector("span");
      if (note) note.textContent = "Map did not load — see the address above";
      fallback.removeAttribute("aria-hidden");
      fallback.setAttribute("role", "status");
    }, 8000);
  }

  /* year */
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* reveal on scroll */
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && "IntersectionObserver" in window) {
    var items = document.querySelectorAll(".head, .card, .shot, .steps li, .about__body, .visit__panel");
    items.forEach(function (el) { el.classList.add("reveal"); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    items.forEach(function (el) { io.observe(el); });
  }
})();