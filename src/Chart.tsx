import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import uPlot from "uplot";
import { SignalMode } from "./SignalMode";
import { bindNavigation } from "./chartNavigation";
import "uplot/dist/uPlot.min.css";
import {
  windowAt,
  type Lines,
  type Mode,
  type Phase,
  type Range,
  type Sensor,
} from "./model";

const palette = ["#3657d5", "#cb6426", "#148278"];
const axes = ["X", "Y", "Z"];
type Props = {
  sensor: Sensor;
  data: Lines;
  mode: Mode;
  onMode: (mode: Mode) => void;
  phases: Phase[];
  duration: number;
  range: Range;
  onRange: (r: Range) => void;
};
export function Chart({
  sensor,
  data,
  mode,
  onMode,
  phases,
  duration,
  range,
  onRange,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    chart = useRef<uPlot | null>(null);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    sizeButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null),
    previousHeight = useRef(0);
  useLayoutEffect(() => {
    if (!dialog.current) return;
    if (expanded) {
      dialog.current.showModal();
      sizeButton.current?.focus();
    } else if (dialog.current.open) {
      dialog.current.close();
      sizeButton.current?.focus({ preventScroll: true });
    }
  }, [expanded]);
  const readout = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState([true, true, true]);
  const unit = sensor === "accelerometer" ? "g" : "rad/s";
  const hasValues = useMemo(
    () => data.slice(1).some((column) => column.some((v) => v != null)),
    [data],
  );
  const [start, end] = range,
    span = end - start,
    full = span >= duration;
  const currentRange = useRef(range);
  useLayoutEffect(() => {
    currentRange.current = range;
  }, [range]);
  useEffect(() => {
    const box = host.current;
    if (!box || !hasValues) return;
    const measure = () => ({
      width: Math.max(1, box.clientWidth),
      height: Math.max(1, box.clientHeight),
    });
    const plot = new uPlot(
      {
        ...measure(),
        padding: [12, 16, 2, 0],
        scales: { x: { time: false } },
        legend: { show: false },
        cursor: {
          drag: { x: true, y: false, setScale: false, dist: 5 },
          bind: {
            mousedown: (_u, _target, handler) => (e) => {
              const [a, b] = currentRange.current;
              return b - a >= duration || e.shiftKey ? handler(e) : null;
            },
            dblclick: () => () => {
              onRange([0, duration]);
              return null;
            },
          },
        },
        axes: [
          {
            stroke: "#6a7588",
            size: 28,
            font: "11px system-ui",
            grid: { show: false },
            ticks: { show: false },
            values: (_u, ticks) => ticks.map((t) => Number(t.toFixed(3)) + "s"),
          },
          {
            stroke: "#6a7588",
            size: 65,
            font: "11px system-ui",
            grid: { stroke: "#e6e9ef", width: 1 },
            ticks: { show: false },
          },
        ],
        series: [
          {},
          ...axes.map((label, i) => ({
            label,
            stroke: palette[i],
            width: 1.35,
            spanGaps: false,
            points: { show: mode === "rms", size: 3 },
          })),
        ],
        hooks: {
          setSelect: [
            (u) => {
              if (u.select.width < 4) return;
              const start = u.posToVal(u.select.left, "x"),
                end = u.posToVal(u.select.left + u.select.width, "x");
              u.setSelect({ left: 0, top: 0, width: 0, height: 0 }, false);
              onRange(windowAt((start + end) / 2, end - start, duration));
            },
          ],
          setCursor: [
            (u) => {
              if (!readout.current) return;
              const idx = u.cursor.idx;
              readout.current.textContent =
                idx == null || (u.cursor.left ?? -1) < 0
                  ? ""
                  : [
                      phases.find(
                        (p) =>
                          p.range[0] <= data[0][idx] &&
                          data[0][idx] < p.range[1],
                      )?.title ?? "",
                      data[0][idx]?.toFixed(3) + " s",
                      ...axes.flatMap((axis, i) => {
                        const v = data[i + 1][idx];
                        return u.series[i + 1].show
                          ? [
                              axis +
                                " " +
                                (v == null ? "—" : Number(v.toPrecision(4))),
                            ]
                          : [];
                      }),
                    ].join("   ");
            },
          ],
          drawClear: [
            (u) => {
              const { left, top, width, height } = u.bbox;
              for (const p of phases) {
                const start = Math.max(left, u.valToPos(p.range[0], "x", true));
                const end = Math.min(
                  left + width,
                  u.valToPos(p.range[1], "x", true),
                );
                if (end <= start) continue;
                u.ctx.fillStyle = p.motor ? "#f2f5ff" : "#f8f9fb";
                u.ctx.fillRect(start, top, end - start, height);
                u.ctx.fillStyle = "#cfd6e1";
                u.ctx.fillRect(start, top, 1, height);
                const dpi = u.ctx.canvas.width / u.width;
                u.ctx.save();
                u.ctx.font = `${10 * dpi}px system-ui`;
                u.ctx.textAlign = "left";
                u.ctx.textBaseline = "top";
                if (end - start > u.ctx.measureText(p.title).width + 12 * dpi) {
                  u.ctx.fillStyle = "#657389";
                  u.ctx.fillText(p.title, start + 6 * dpi, top + 3 * dpi);
                }
                u.ctx.restore();
              }
            },
          ],
        },
      },
      data,
      box,
    );
    chart.current = plot;
    const unbind = bindNavigation(
      plot,
      duration,
      () => currentRange.current,
      onRange,
    );
    const observer = new ResizeObserver(() => plot.setSize(measure()));
    observer.observe(box);
    return () => {
      unbind();
      observer.disconnect();
      plot.destroy();
      chart.current = null;
      if (readout.current) readout.current.textContent = "";
    };
  }, [data, hasValues, mode, phases, duration, onRange, expanded]);
  useEffect(() => {
    const plot = chart.current;
    if (!plot) return;
    plot.batch(() => {
      visible.forEach((show, i) => {
        if (plot.series[i + 1].show !== show) plot.setSeries(i + 1, { show });
      });
      plot.setScale("x", { min: range[0], max: range[1] });
    });
  }, [data, visible, range, expanded]);
  const title = sensor === "accelerometer" ? "가속도" : "각속도";
  const content = (
    <section ref={card} className="chart-card" aria-label={title + " 시계열"}>
      <div className="chart-head">
        <div className="chart-title">
          <h3>{title}</h3>
          <span className="unit">{unit}</span>
        </div>
        {expanded && <SignalMode mode={mode} onMode={onMode} />}
        <div className="axes" aria-label={title + " 표시 축"}>
          {axes.map((axis, i) => (
            <button
              key={axis}
              aria-label={title + " " + axis + "축"}
              aria-pressed={visible[i]}
              style={{ "--series": palette[i] } as CSSProperties}
              onClick={() =>
                setVisible((prev) => prev.map((v, j) => (j === i ? !v : v)))
              }
            >
              <i />
              {axis}
            </button>
          ))}
          <button
            ref={sizeButton}
            className="size-button"
            aria-label={title + (expanded ? " 크게 보기 닫기" : " 크게 보기")}
            title={expanded ? "원래 크기 (Esc)" : "현재 창에서 크게 보기"}
            onClick={() => {
              if (!expanded)
                previousHeight.current = card.current?.offsetHeight ?? 0;
              setExpanded(!expanded);
            }}
          >
            {expanded ? "닫기 (Esc)" : "크게 보기"}
          </button>
        </div>
      </div>
      {hasValues ? (
        <div
          ref={host}
          className={"canvas-host" + (full ? "" : " zoomed")}
          title="휠로 확대·축소하고, 확대 후 좌우로 드래그해 이동하세요."
          aria-label={title + " 시간 그래프"}
        />
      ) : (
        <p className="no-data">
          이 기록에 축별 {mode === "rms" ? "AC RMS" : "원본"} 값이 없습니다.
        </p>
      )}
      {hasValues && (
        <div
          className="chart-nav"
          role="group"
          aria-label={title + " 그래프 탐색"}
        >
          <output>
            {Number(start.toFixed(3))} – {Number(end.toFixed(3))} s
          </output>
          <input
            type="range"
            aria-label={title + " 시간 이동"}
            aria-valuetext={
              Number(start.toFixed(3)) +
              "초부터 " +
              Number(end.toFixed(3)) +
              "초까지"
            }
            min={0}
            max={Math.max(0, duration - span)}
            step={0.001}
            value={start}
            disabled={full}
            onChange={(e) =>
              onRange(
                windowAt(Number(e.target.value) + span / 2, span, duration),
              )
            }
          />
          <button
            aria-label={title + " 축소"}
            disabled={full}
            onClick={() =>
              onRange(windowAt((start + end) / 2, span * 2, duration))
            }
          >
            −
          </button>
          <button
            aria-label={title + " 확대"}
            disabled={span <= 0.050000001}
            onClick={() =>
              onRange(windowAt((start + end) / 2, span / 2, duration))
            }
          >
            ＋
          </button>
          <button
            aria-label={title + " 전체 범위"}
            disabled={full}
            onClick={() => onRange([0, duration])}
          >
            전체
          </button>
        </div>
      )}
      <div className="chart-foot">
        <span>{mode === "raw" ? "수신 시각" : "분석 창 종료 시각"} (s)</span>
        <span ref={readout} className="readout" />
      </div>
    </section>
  );
  return (
    <>
      <div
        className="chart-slot"
        style={expanded ? { minHeight: previousHeight.current } : undefined}
      >
        {expanded ? null : content}
      </div>
      <dialog
        className="chart-dialog"
        ref={dialog}
        aria-label={title + " 크게 보기"}
        onCancel={(e) => {
          e.preventDefault();
          setExpanded(false);
        }}
      >
        {expanded ? content : null}
      </dialog>
    </>
  );
}
