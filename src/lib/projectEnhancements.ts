function initBackButton() {
  const btn = document.getElementById("back-btn") as HTMLAnchorElement | null;
  if (!btn) return;

  // Avoid double-initializing
  if (btn.dataset.init === "1") return;
  btn.dataset.init = "1";

  const url = new URL(window.location.href);
  const from = url.searchParams.get("from") || url.searchParams.get("back");

  if (from) {
    btn.setAttribute("href", "/#" + from);
  } else {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      window.history.back();
    });
  }
}

function initDragScroll(el: Element) {
  const htmlEl = el as HTMLElement;

  // Guard: only desktop
  if (window.innerWidth < 1024) return;

  // Guard: already initialized
  if (htmlEl.dataset.dragInit === "1") return;

  // Guard: not horizontally scrollable
  if (htmlEl.scrollWidth <= htmlEl.clientWidth) {
    htmlEl.dataset.dragInit = "1";
    return;
  }

  htmlEl.dataset.dragInit = "1";

  let down = false;
  let startX = 0;
  let startLeft = 0;
  let dragged = false;

  let raf = 0;
  let pendingLeft: number | null = null;

  const setLeft = (value: number) => {
    pendingLeft = value;
    if (!raf) {
      raf = requestAnimationFrame(() => {
        if (pendingLeft !== null) {
          htmlEl.scrollLeft = pendingLeft;
        }
        pendingLeft = null;
        raf = 0;
      });
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;

    down = true;
    dragged = false;
    startX = e.clientX;
    startLeft = htmlEl.scrollLeft;

    htmlEl.classList.add("dragging");
    try {
      htmlEl.setPointerCapture(e.pointerId);
    } catch {}
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!down) return;
    e.preventDefault();

    const dx = e.clientX - startX;
    if (!dragged && Math.abs(dx) > 2) dragged = true;

    setLeft(startLeft - dx);
  };

  const endDrag = (e: PointerEvent | null) => {
    if (!down) return;
    down = false;
    htmlEl.classList.remove("dragging");
    try {
      e && htmlEl.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const onClickCapture = (e: MouseEvent) => {
    if (dragged) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  htmlEl.addEventListener("pointerdown", onPointerDown as EventListener, {
    passive: true,
  });
  htmlEl.addEventListener("pointermove", onPointerMove as EventListener, {
    passive: false,
  });
  htmlEl.addEventListener("pointerup", endDrag as EventListener, {
    passive: true,
  });
  htmlEl.addEventListener("pointerleave", endDrag as EventListener, {
    passive: true,
  });
  htmlEl.addEventListener("pointercancel", endDrag as EventListener, {
    passive: true,
  });
  htmlEl.addEventListener("click", onClickCapture as EventListener, true);
}


// Arrows for horizontal scrollers. A mouse wheel on Windows scrolls only vertically and the
// scrollbars are hidden, so without them a visitor cannot move a carousel or a flow sideways.
const ARROW_SVG =
  '<svg width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden="true"><path d="M8.31398 0L9.22732 0.886667L2.75398 7.36667H21.6673V8.63333H2.75398L9.22732 15.12L8.31398 16L0.333984 8L8.31398 0Z" fill="currentColor"/></svg>';

function initArrows(el: Element) {
  const scroller = el as HTMLElement;
  if (scroller.dataset.arrowsInit === "1") return;
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  scroller.dataset.arrowsInit = "1";

  const bar = document.createElement("div");
  bar.className = "hscroll-arrows";
  const make = (dir: -1 | 1, label: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hscroll-arrow" + (dir > 0 ? " hscroll-arrow--next" : "");
    b.setAttribute("aria-label", label);
    b.innerHTML = ARROW_SVG;
    b.addEventListener("click", () =>
      scroller.scrollBy({ left: dir * scroller.clientWidth * 0.8, behavior: "smooth" }),
    );
    bar.appendChild(b);
    return b;
  };
  const prev = make(-1, "Scroll left");
  const next = make(1, "Scroll right");
  scroller.before(bar);

  const update = () => {
    const max = scroller.scrollWidth - scroller.clientWidth;
    bar.hidden = max <= 2;
    prev.disabled = scroller.scrollLeft <= 2;
    next.disabled = scroller.scrollLeft >= max - 2;
  };
  scroller.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(scroller);
  scroller.querySelectorAll("img").forEach((img) => img.addEventListener("load", update));
  update();
}

function initAll() {
  // back button
  initBackButton();

  // drag scroll: only elements not yet initialized
  const scrollElements = document.querySelectorAll(
    ".no-scrollbar:not([data-drag-init='1'])",
  );
  scrollElements.forEach((el) => initDragScroll(el));

  document
    .querySelectorAll("[data-hscroll]:not([data-arrows-init='1'])")
    .forEach((el) => initArrows(el));
}

/** Call this once per page-load/swap. */
export function setupProjectEnhancements() {
  initAll();
}

// Auto-wire for Astro SPA lifecycle if you prefer “drop-in” usage:
export function attachAstroLifecycle() {
  const run = () => setupProjectEnhancements();

  document.addEventListener("astro:page-load", run);
  document.addEventListener("DOMContentLoaded", run);
  document.addEventListener("astro:after-swap", run);
}
