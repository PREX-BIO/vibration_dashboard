import { useState } from "react";
import { Chart } from "./Chart";
import {
  windowAt,
  type Mode,
  type Range,
  type RecordInfo,
  type Signals,
} from "./model";

export function Analysis({
  data,
  record,
}: {
  data: Signals;
  record: RecordInfo | null;
}) {
  const duration = record?.duration ?? 20;
  const [mode, setMode] = useState<Mode>(record ? "raw" : "rms");
  const [range, setRange] = useState<Range>([0, duration]);
  const [start, end] = range,
    span = end - start;
  const fmt = (n: number) => Number(n.toFixed(2));
  const full = start === 0 && end === duration;
  const zoom = (scale: number) =>
    setRange(windowAt((start + end) / 2, span * scale, duration));
  const pan = (direction: number) =>
    setRange(
      windowAt((start + end) / 2 + (direction * span) / 2, span, duration),
    );
  return (
    <>
      <div className="analysis-row">
        <h2>센서 신호</h2>
        <div className="switcher" aria-label="신호 종류">
          {(["raw", "rms"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "raw" ? "원본 신호" : "AC RMS"}
            </button>
          ))}
        </div>
      </div>
      <section className="timeline">
        <div className="time-head">
          <strong>측정 구간</strong>
          <span className="range">
            {fmt(start)} – {fmt(end)} s
          </span>
        </div>
        {data.phases.length > 0 && (
          <div className="phase-strip">
            {data.phases.map((p) => (
              <button
                key={p.id}
                className={p.motor ? "on" : ""}
                aria-pressed={start === p.range[0] && end === p.range[1]}
                style={{ flexGrow: p.range[1] - p.range[0] }}
                title={
                  p.title +
                  " · " +
                  fmt(p.range[0]) +
                  "–" +
                  fmt(p.range[1]) +
                  "초"
                }
                onClick={() => setRange(p.range)}
              >
                {p.title}
              </button>
            ))}
          </div>
        )}
        <div className="zoom-row">
          <span>그래프를 드래그하거나 구간을 선택해 확대하세요.</span>
          <div className="zoom-tools">
            <button
              aria-label="이전 시간 구간"
              title="이전 시간 구간"
              disabled={start <= 0}
              onClick={() => pan(-1)}
            >
              ‹
            </button>
            <button
              aria-label="축소"
              title="축소"
              disabled={full}
              onClick={() => zoom(2)}
            >
              −
            </button>
            <button
              aria-label="확대"
              title="확대"
              disabled={span <= 0.05}
              onClick={() => zoom(0.5)}
            >
              +
            </button>
            <button
              aria-label="다음 시간 구간"
              title="다음 시간 구간"
              disabled={end >= duration}
              onClick={() => pan(1)}
            >
              ›
            </button>
            <button disabled={full} onClick={() => setRange([0, duration])}>
              전체
            </button>
          </div>
        </div>
      </section>
      {(["accelerometer", "gyroscope"] as const).map((sensor) => (
        <Chart
          key={sensor}
          sensor={sensor}
          mode={mode}
          data={data[mode][sensor]}
          phases={data.phases}
          duration={duration}
          range={range}
          onRange={setRange}
        />
      ))}
    </>
  );
}
