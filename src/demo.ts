import { blank, type Signals } from "./model";

// A generated preview stays separate from imported measurements. RMS uses the same samples.
export function example(): Signals {
  const raw = { accelerometer: blank(), gyroscope: blank() };
  const rms = { accelerometer: blank(), gyroscope: blank() };
  for (const sensor of ["accelerometer", "gyroscope"] as const) {
    const trace = raw[sensor],
      windows = rms[sensor];
    const gain = sensor === "accelerometer" ? 0.003 : 0.05;
    for (let i = 0; i < 2000; i++) {
      const t = i / 100;
      trace[0].push(t);
      for (let axis = 1; axis <= 3; axis++) {
        const background =
          0.12 * Math.sin(t * 19 + axis) + 0.06 * Math.cos(i * axis);
        const tone =
          t < 10
            ? (0.65 + 0.2 * Math.sin(t * 2)) *
              Math.sin(2 * Math.PI * 17 * t + axis)
            : 0;
        trace[axis].push(
          (background + tone) * gain * axis +
            (axis === 3 && sensor === "accelerometer" ? -0.99 : 0),
        );
      }
    }
    for (let end = 200; end <= 2000; end += 50) {
      windows[0].push(end / 100);
      for (let axis = 1; axis <= 3; axis++) {
        const y = trace[axis].slice(end - 200, end) as number[];
        const mean = y.reduce((a, b) => a + b, 0) / y.length;
        windows[axis].push(
          Math.sqrt(y.reduce((a, b) => a + (b - mean) ** 2, 0) / y.length),
        );
      }
    }
  }
  return {
    raw,
    rms,
    phases: [
      { id: "on", title: "진동 ON", range: [0, 10], motor: true },
      { id: "off", title: "진동 OFF", range: [10, 20], motor: false },
    ],
  };
}
