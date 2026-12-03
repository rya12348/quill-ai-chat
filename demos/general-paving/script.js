const frames = document.querySelectorAll(".ph__frame");

if ("IntersectionObserver" in window) {
  for (const frame of frames) {
    const curtain = document.createElement("span");
    curtain.className = "curtain";
    curtain.setAttribute("aria-hidden", "true");
    frame.appendChild(curtain);
  }

  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
  );

  for (const el of document.querySelectorAll(".ph")) io.observe(el);
}
