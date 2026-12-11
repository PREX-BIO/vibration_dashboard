import { useState } from "react";
import { SignalMode } from "./SignalMode";
import { Chart } from "./Chart";
import { type Mode, type Range, type RecordInfo, type Signals } from "./model";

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
  return (
    <>
      <div className="analysis-row">
        <h2>센서 신호</h2>
        <SignalMode mode={mode} onMode={setMode} />
      </div>
      {(["accelerometer", "gyroscope"] as const).map((sensor) => (
        <Chart
          key={sensor}
          sensor={sensor}
          mode={mode}
          onMode={setMode}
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
