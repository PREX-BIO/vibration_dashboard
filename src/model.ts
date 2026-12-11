export type Sensor = "accelerometer" | "gyroscope";
export type Mode = "raw" | "rms";
export type Range = [number, number];
export type Lines = [
  number[],
  (number | null)[],
  (number | null)[],
  (number | null)[],
];
export type Phase = {
  id: string;
  title: string;
  range: Range;
  motor: boolean | null;
};
export interface Folder {
  id: string;
  parentId: string | null;
  name: string;
}
export interface RecordInfo {
  folderId?: string | null;
  id: string;
  filename: string;
  device: string;
  alias: string;
  platform: string;
  protocol: string;
  kind: string;
  date: string;
  duration: number;
  status: string;
  participant: string;
  revision: string;
}
export interface Signals {
  phases: Phase[];
  raw: Record<Sensor, Lines>;
  rms: Record<Sensor, Lines>;
}
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v !== null && typeof v === "object" ? (v as Obj) : {};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const rows = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const blank = (): Lines => [[], [], [], []];

export function describe(input: unknown, filename: string): RecordInfo {
  const d = obj(input),
    s = obj(d.session),
    device = obj(d.device),
    raw = obj(d.raw);
  const duration = num(s.actual_duration_ms);
  if (
    !str(s.id) ||
    !str(d.protocol_version) ||
    duration === null ||
    duration < 0 ||
    (!Array.isArray(raw.accelerometer) && !Array.isArray(raw.gyroscope))
  ) {
    throw new Error("Vibration 앱에서 내보낸 측정 JSON을 선택해 주세요.");
  }
  const units = obj(raw.units);
  if (
    (units.accelerometer && units.accelerometer !== "g") ||
    (units.gyroscope && units.gyroscope !== "rad/s")
  )
    throw new Error("지원하지 않는 센서 단위입니다.");
  const protocol = str(d.protocol_version);
  const os = str(device.os);
  const platform =
    os === "ios" ? "iOS" : os === "android" ? "Android" : os || "OS 미기록";
  const kind = protocol.startsWith("vibration_only")
    ? "진동만 측정"
    : /pinch|gyro_z|paired|ramp/.test(protocol)
      ? "집기 측정"
      : "센서 측정";
  return {
    id: str(s.id),
    filename,
    device:
      str(device.detected_model) ||
      str(device.model) ||
      platform + " · 기종 미입력",
    alias: "",
    platform,
    protocol,
    kind,
    date: str(s.started_at_utc),
    duration: duration / 1000,
    status: str(s.status),
    participant: str(s.participant_name),
    revision: crypto.randomUUID(),
  };
}
function append(lines: Lines, t: number, x: unknown, y: unknown, z: unknown) {
  lines[0].push(t);
  lines[1].push(num(x));
  lines[2].push(num(y));
  lines[3].push(num(z));
}
function rawLines(
  samples: unknown[],
  maxSensorGap: number,
  maxReceiveGap: number,
) {
  const data = blank();
  let prevMs: number | null = null,
    prevStamp: number | null = null;
  for (const item of samples) {
    const s = obj(item),
      ms = num(s.t_receive_ms),
      stamp = num(s.sensor_timestamp_s);
    if (ms === null || (prevMs !== null && ms < prevMs)) continue;
    if (
      prevMs !== null &&
      ms > prevMs &&
      (ms - prevMs > maxReceiveGap ||
        stamp === null ||
        prevStamp === null ||
        stamp <= prevStamp ||
        (stamp - prevStamp) * 1000 > maxSensorGap + 1e-6)
    ) {
      append(data, (prevMs + ms) / 2000, null, null, null);
    }
    append(data, ms / 1000, s.x, s.y, s.z);
    prevMs = ms;
    prevStamp = stamp;
  }
  return data;
}
export function signals(input: unknown, duration: number): Signals {
  const d = obj(input),
    raw = obj(d.raw),
    config = obj(d.config);
  const rms = { accelerometer: blank(), gyroscope: blank() };
  for (const entry of rows(d.features)) {
    const f = obj(entry),
      ms = num(f.window_end_ms);
    if (ms === null) continue;
    const a = rows(obj(f.accel).axis_ac_rms_g),
      g = rows(obj(f.gyro).axis_ac_rms_rad_s);
    append(rms.accelerometer, ms / 1000, a[0], a[1], a[2]);
    append(rms.gyroscope, ms / 1000, g[0], g[1], g[2]);
  }
  const phases: Phase[] = [];
  for (const entry of rows(d.phases)) {
    const p = obj(entry),
      start = num(p.actual_start_ms),
      end = Math.min(
        duration,
        (num(p.actual_end_ms) ?? duration * 1000) / 1000,
      );
    if (start === null || end <= start / 1000) continue;
    const names: Record<string, string> = {
      contact_quiet: "무진동 접촉",
      contact_ref: "단순 접촉",
      low: "약하게",
      medium: "중간",
      high: "강하게",
    };
    phases.push({
      id: str(p.phase_id),
      title: names[str(p.phase_id)] || str(p.cue) || str(p.phase_id),
      range: [start / 1000, end],
      motor: typeof p.motor_on === "boolean" ? p.motor_on : null,
    });
  }
  const read = (sensor: Sensor) =>
    rawLines(
      rows(raw[sensor]),
      num(config.max_sensor_gap_ms) ?? Infinity,
      num(config.max_receive_gap_ms) ?? Infinity,
    );
  return {
    raw: { accelerometer: read("accelerometer"), gyroscope: read("gyroscope") },
    rms,
    phases,
  };
}
export const groupName = (r: RecordInfo) => r.alias || r.device;
export function windowAt(
  center: number,
  width: number,
  duration: number,
): Range {
  const size = Math.min(duration, Math.max(0.05, width));
  const start = Math.max(0, Math.min(duration - size, center - size / 2));
  return [start, start + size];
}
