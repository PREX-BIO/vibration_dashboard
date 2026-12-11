import type uPlot from "uplot";
import { windowAt, type Range } from "./model";

// Read the current shared range on each gesture; dragging keeps its starting scale.
export function bindNavigation(
  plot: uPlot,
  duration: number,
  getRange: () => Range,
  onRange: (range: Range) => void,
) {
  const area = plot.over;
  let drag: { id: number; x: number; range: Range; width: number } | null =
    null;
  let pending: Range | null = null,
    frame = 0;
  function publish(next: Range) {
    pending = next;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (pending) onRange(pending);
        pending = null;
      });
  }
  function wheel(e: WheelEvent) {
    if (duration <= 0) return;
    const r = pending ?? getRange(),
      span = r[1] - r[0];
    const horizontal = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
    if (horizontal && span >= duration) return;
    const box = area.getBoundingClientRect();
    if (!box.width) return;
    e.preventDefault();
    const deltaUnit =
      e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.width : 1;
    if (horizontal) {
      const dx = (e.deltaX || e.deltaY) * deltaUnit;
      publish(
        windowAt((r[0] + r[1]) / 2 + (dx * span) / box.width, span, duration),
      );
      return;
    }
    const anchor = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    const width = Math.min(
      duration,
      Math.max(
        0.05,
        span *
          Math.exp(Math.max(-2, Math.min(2, e.deltaY * deltaUnit * 0.006))),
      ),
    );
    publish(
      windowAt(r[0] + anchor * span + (0.5 - anchor) * width, width, duration),
    );
  }
  function down(e: PointerEvent) {
    const r = getRange();
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.shiftKey ||
      r[1] - r[0] >= duration ||
      !area.clientWidth
    )
      return;
    drag = { id: e.pointerId, x: e.clientX, range: r, width: area.clientWidth };
    area.setPointerCapture(e.pointerId);
    area.classList.add("panning");
    e.preventDefault();
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const [a, b] = drag.range;
    publish(
      windowAt(
        (a + b) / 2 - ((e.clientX - drag.x) * (b - a)) / drag.width,
        b - a,
        duration,
      ),
    );
  }
  function stop(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    area.classList.remove("panning");
    if (area.hasPointerCapture(e.pointerId))
      area.releasePointerCapture(e.pointerId);
  }
  area.addEventListener("wheel", wheel, { passive: false });
  area.addEventListener("pointerdown", down);
  area.addEventListener("pointermove", move);
  area.addEventListener("pointerup", stop);
  area.addEventListener("pointercancel", stop);
  area.addEventListener("lostpointercapture", stop);
  return () => {
    cancelAnimationFrame(frame);
    area.removeEventListener("wheel", wheel);
    area.removeEventListener("pointerdown", down);
    area.removeEventListener("pointermove", move);
    area.removeEventListener("pointerup", stop);
    area.removeEventListener("pointercancel", stop);
    area.removeEventListener("lostpointercapture", stop);
  };
}
