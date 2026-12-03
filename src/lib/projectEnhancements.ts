import Panzoom from "@panzoom/panzoom";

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

  };

  const onPointerMove = (e: PointerEvent) => {
    if (!down) return;
    e.preventDefault();

    const dx = e.clientX - startX;
    if (!dragged && Math.abs(dx) > 2) {
      // Capture only once it is a drag: capturing on pointerdown sends the click to
      // the scroller instead of a link inside it, so the link never opened.
      dragged = true;
      htmlEl.classList.add("dragging");
      try {
        htmlEl.setPointerCapture(e.pointerId);
      } catch {}
    }
    if (!dragged) return;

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
  htmlEl.addEventListener("dragstart", (e) => e.preventDefault());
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

// A big flow map opens over the page: drag to move around it (like Figma or Miro),
// scroll or pinch to zoom, double-click to zoom in there, Esc or ✕ to close.
const CLOSE_SVG =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1 1l14 14M15 1L1 15" stroke="currentColor" stroke-width="1.4"/></svg>';

function openZoom(href: string, alt: string) {
  const overlay = document.createElement("div");
  overlay.className = "zoom-view";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", alt);
  overlay.innerHTML = `
    <img class="zoom-view__img" alt="" draggable="false" />
    <div class="zoom-view__bar">
      <button type="button" class="hscroll-arrow" data-act="out" aria-label="Zoom out">−</button>
      <button type="button" class="hscroll-arrow" data-act="in" aria-label="Zoom in">+</button>
      <button type="button" class="hscroll-arrow" data-act="close" aria-label="Close">${CLOSE_SVG}</button>
    </div>
    <p class="zoom-view__hint">Drag to move · scroll to zoom · Esc to close</p>`;
  const img = overlay.querySelector<HTMLImageElement>(".zoom-view__img")!;
  img.alt = alt;
  document.body.appendChild(overlay);
  const pageOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = "hidden";

  let panzoom: ReturnType<typeof Panzoom> | null = null;
  const onWheel = (e: WheelEvent) => panzoom?.zoomWithWheel(e);
  const onDblClick = (e: MouseEvent) =>
    panzoom?.zoomToPoint(Math.min(panzoom.getScale() * 2.5, 1.5), e, { animate: true });

  const close = () => {
    panzoom?.destroy();
    overlay.removeEventListener("wheel", onWheel);
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    document.documentElement.style.overflow = pageOverflow;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", onKey);

  overlay.querySelector(".zoom-view__bar")!.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest("button")?.dataset.act;
    if (act === "close") close();
    else if (act === "in") panzoom?.zoomIn({ animate: true });
    else if (act === "out") panzoom?.zoomOut({ animate: true });
  });

  img.addEventListener("load", () => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const fit = Math.min((innerWidth * 0.94) / w, (innerHeight * 0.86) / h);
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    panzoom = Panzoom(img, {
      startScale: fit,
      // the transform origin is the image centre: put that centre in the middle of the screen
      startX: (innerWidth - w) / 2 / fit,
      startY: (innerHeight - h) / 2 / fit,
      minScale: fit * 0.8,
      maxScale: 1.5,
      step: 0.4,
      cursor: "grab",
    });
    img.classList.add("is-ready");
    overlay.addEventListener("wheel", onWheel, { passive: false });
    img.addEventListener("dblclick", onDblClick);
  });
  img.src = href;
}

function initZoomLinks() {
  document.querySelectorAll<HTMLAnchorElement>("a[data-zoom]:not([data-zoom-init='1'])").forEach((link) => {
    link.dataset.zoomInit = "1";
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      openZoom(link.href, link.querySelector("img")?.alt || "");
    });
  });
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

  initZoomLinks();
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
