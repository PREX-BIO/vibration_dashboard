import { useEffect, useRef, useState, type CSSProperties } from "react";
import uPlot from "uplot";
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
  phases: Phase[];
  duration: number;
  range: Range;
  onRange: (r: Range) => void;
};
export function Chart({
  sensor,
  data,
  mode,
  phases,
  duration,
  range,
  onRange,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    chart = useRef<uPlot | null>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState([true, true, true]);
  const unit = sensor === "accelerometer" ? "g" : "rad/s";
  const hasValues = data
    .slice(1)
    .some((column) => column.some((v) => v != null));
  useEffect(() => {
    const box = host.current;
    if (!box || !hasValues) return;
    const plot = new uPlot(
      {
        width: Math.max(1, box.clientWidth),
        height: 184,
        padding: [12, 16, 2, 0],
        scales: { x: { time: false } },
        legend: { show: false },
        cursor: {
          drag: { x: true, y: false, setScale: false, dist: 5 },
          bind: {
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
              }
            },
          ],
        },
      },
      data,
      box,
    );
    chart.current = plot;
    const observer = new ResizeObserver(() =>
      plot.setSize({ width: Math.max(1, box.clientWidth), height: 184 }),
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
      plot.destroy();
      chart.current = null;
      if (readout.current) readout.current.textContent = "";
    };
  }, [data, hasValues, mode, phases, duration, onRange]);
  useEffect(() => {
    const plot = chart.current;
    if (!plot) return;
    plot.batch(() => {
      visible.forEach((show, i) => {
        if (plot.series[i + 1].show !== show) plot.setSeries(i + 1, { show });
      });
      plot.setScale("x", { min: range[0], max: range[1] });
    });
  }, [data, visible, range]);
  const title = sensor === "accelerometer" ? "가속도" : "각속도";
  return (
    <section className="chart-card" aria-label={title + " 시계열"}>
      <div className="chart-head">
        <div className="chart-title">
          <h3>{title}</h3>
          <span className="unit">{unit}</span>
        </div>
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
        </div>
      </div>
      {hasValues ? (
        <div
          ref={host}
          className="canvas-host"
          aria-label={title + " 시간 그래프"}
        />
      ) : (
        <p className="no-data">
          이 기록에 축별 {mode === "rms" ? "AC RMS" : "원본"} 값이 없습니다.
        </p>
      )}
      <div className="chart-foot">
        <span>{mode === "raw" ? "수신 시각" : "분석 창 종료 시각"} (s)</span>
        <span ref={readout} className="readout" />
      </div>
    </section>
  );
}
