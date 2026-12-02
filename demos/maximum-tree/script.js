(function () {
  "use strict";

  var head = document.querySelector(".head");
  function onScroll() {
    if (head) head.classList.toggle("is-stuck", window.scrollY > 6);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  /* lightbox */
  var box = document.getElementById("lb");
  if (box) {
    var boxImg = box.querySelector("img");
    var boxCap = box.querySelector("figcaption");
    var lastFocus = null;

    function open(btn) {
      lastFocus = btn;
      boxImg.src = btn.getAttribute("data-img");
      var inner = btn.querySelector("img");
      boxImg.alt = inner ? inner.alt : "";
      boxCap.textContent = btn.getAttribute("data-cap") || "";
      box.hidden = false;
      document.body.style.overflow = "hidden";
      box.querySelector(".lb__x").focus();
    }
    function close() {
      box.hidden = true;
      document.body.style.overflow = "";
      if (lastFocus) lastFocus.focus();
    }

    document.querySelectorAll(".shot button").forEach(function (btn) {
      btn.addEventListener("click", function () { open(btn); });
    });
    box.querySelector(".lb__x").addEventListener("click", close);
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    document.addEventListener("keydown", function (e) {
      if (box.hidden) return;
      if (e.key === "Escape") close();
    });
  }

  /* reveal */
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduce && "IntersectionObserver" in window) {
    var items = document.querySelectorAll(".head-row, .list li, .rig__copy, .rig__media, .shot, .cred__grid, .area__grid, .contact__grid");
    items.forEach(function (el) { el.classList.add("reveal"); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.04 });
    items.forEach(function (el) { io.observe(el); });
  }
})();
