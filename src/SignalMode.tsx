import type { Mode } from "./model";
export function SignalMode({
  mode,
  onMode,
}: {
  mode: Mode;
  onMode: (mode: Mode) => void;
}) {
  return (
    <div className="switcher" aria-label="신호 종류">
      {(["raw", "rms"] as const).map((m) => (
        <button key={m} aria-pressed={mode === m} onClick={() => onMode(m)}>
          {m === "raw" ? "원본 신호" : "AC RMS"}
        </button>
      ))}
    </div>
  );
}
