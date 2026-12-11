import { useEffect, useMemo, useRef, useState } from "react";
import { Analysis } from "./Analysis";
import { example } from "./demo";
import { groupName, type Folder, type RecordInfo, type Signals } from "./model";
import {
  deleteRecord,
  listLibrary,
  original,
  renameDevice,
  saveFolder,
  deleteFolder,
  moveRecord,
  type Library,
} from "./storage";
import { ALL, Folders, folderPaths, recordDragType } from "./Folders";
import { importFile, loadSignals } from "./worker";

const message = (err: unknown) =>
  err instanceof Error ? err.message : String(err);
const dateOf = (s: string) =>
  Number.isFinite(Date.parse(s))
    ? new Intl.DateTimeFormat("ko-KR", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(s))
    : "일시 미기록";
const latestId = (records: RecordInfo[]) =>
  [...records].sort((a, b) => b.date.localeCompare(a.date))[0]?.id ?? "";
function grouped(records: RecordInfo[]) {
  const groups = new Map<string, RecordInfo[]>();
  for (const r of records) {
    const name = groupName(r);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(r);
  }
  for (const list of groups.values())
    list.sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );
  return groups;
}

export default function App() {
  const [{ records, folders }, setLibrary] = useState<Library>({
      records: [],
      folders: [],
    }),
    [folderView, setFolderView] = useState<string | null>(ALL),
    [id, setId] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [ready, setReady] = useState(false),
    [query, setQuery] = useState("");
  const [importing, setImporting] = useState(""),
    [changingRecord, setChangingRecord] = useState(false),
    [notice, setNotice] = useState(""),
    [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false),
    [editing, setEditing] = useState(false),
    [alias, setAlias] = useState("");
  const [activeData, setActiveData] = useState<{
    revision: string;
    data: Signals;
  } | null>(null);
  const [loadError, setLoadError] = useState(""),
    [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    libraryLock = useRef(false),
    dragDepth = useRef(0);
  const busy = !!importing || changingRecord;
  const demo = useMemo(example, []);
  const groups = useMemo(() => grouped(records), [records]);
  const paths = useMemo(() => folderPaths(folders), [folders]);
  const folderTitle =
    folderView === ALL
      ? "전체 기록"
      : (paths.find((p) => p.folder.id === folderView)?.path ?? "미분류");
  const members = useMemo(
    () =>
      folderView === ALL
        ? records
        : records.filter((r) => (r.folderId ?? null) === folderView),
    [records, folderView],
  );
  const defaultId = useMemo(() => latestId(members), [members]);
  const record =
    members.find((r) => r.id === id) ??
    members.find((r) => r.id === defaultId) ??
    null;
  const activeId = record?.id;
  const emptyFolder = !record && (folderView !== ALL || records.length > 0);
  const revision = record?.revision,
    duration = record?.duration;
  const data = record
    ? activeData?.revision === revision
      ? activeData?.data
      : null
    : demo;
  useEffect(() => {
    let alive = true;
    listLibrary()
      .then((items) => {
        if (!alive) return;
        setLibrary(items);
      })
      .catch((err) => {
        if (alive) setErrors([message(err)]);
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    setActiveData(null);
    setLoadError("");
    if (activeId && revision && duration !== undefined) {
      loadSignals(activeId, duration)
        .then((data) => {
          if (alive) setActiveData({ revision, data });
        })
        .catch((err) => {
          if (alive) setLoadError(message(err));
        });
    }
    return () => {
      alive = false;
    };
  }, [activeId, revision, duration, retry]);
  async function importFiles(files: File[]) {
    if (libraryLock.current || !ready || !files.length) return;
    libraryLock.current = true;
    setErrors([]);
    setNotice("");
    const issues: string[] = [],
      ids: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        setImporting("불러오는 중 " + (i + 1) + "/" + files.length);
        try {
          ids.push(
            await importFile(files[i], folderView === ALL ? null : folderView),
          );
        } catch (err) {
          issues.push(files[i].name + " · " + message(err));
        }
      }
      const library = await listLibrary();
      setLibrary(library);
      if (ids.length) {
        setId(ids[0]);
        if (folderView !== ALL)
          setFolderView(
            library.records.find((r) => r.id === ids[0])?.folderId ?? null,
          );
        setEditing(false);
        setQuery("");
        setNotice("파일 " + ids.length + "개를 보관했습니다.");
      }
    } catch (err) {
      issues.push(message(err));
    } finally {
      setErrors(issues);
      setImporting("");
      libraryLock.current = false;
    }
  }
  function selectFolder(next: string | null) {
    setFolderView(next);
    setEditing(false);
    setQuery("");
  }
  async function changeLibrary(
    work: () => Promise<void>,
    onSuccess: () => void,
  ) {
    if (libraryLock.current) return false;
    libraryLock.current = true;
    setChangingRecord(true);
    setErrors([]);
    try {
      await work();
      setLibrary(await listLibrary());
      onSuccess();
      return true;
    } catch (err) {
      setErrors([message(err)]);
      return false;
    } finally {
      libraryLock.current = false;
      setChangingRecord(false);
    }
  }
  async function updateRecord(action: "rename" | "delete") {
    if (!record || libraryLock.current) return;
    if (
      action === "delete" &&
      !window.confirm(`${groupName(record)} · ${record.kind} ${run}회차
${record.filename}

이 기록을 브라우저 보관함에서 삭제할까요?`)
    )
      return;
    await changeLibrary(
      () =>
        action === "delete"
          ? deleteRecord(record.id)
          : renameDevice(record.id, alias),
      () => {
        if (action === "delete")
          setNotice("선택한 기록을 보관함에서 삭제했습니다.");
        setEditing(false);
      },
    );
  }
  async function saveDirectory(
    name: string,
    parent: string | null,
    folderId?: string,
  ) {
    let saved: string;
    return changeLibrary(
      async () => {
        saved = await saveFolder(name, parent, folderId);
      },
      () => selectFolder(saved),
    );
  }
  function removeDirectory(folder: Folder) {
    if (
      !window.confirm(
        `‘${folder.name}’ 폴더와 하위 폴더를 삭제할까요? 포함된 기록은 미분류로 이동합니다.`,
      )
    )
      return;
    void changeLibrary(
      () => deleteFolder(folder.id),
      () => {
        selectFolder(null);
        setNotice("폴더를 삭제했습니다. 포함된 기록은 미분류에 보관했습니다.");
      },
    );
  }
  function relocate(recordId: string, target: string | null) {
    void changeLibrary(
      () => moveRecord(recordId, target),
      () => {
        selectFolder(target);
        setId(recordId);
        setNotice("기록을 이동했습니다.");
      },
    );
  }
  async function download() {
    if (!record) return;
    try {
      const file = await original(record.id),
        url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = record.filename;
      document.body.append(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setErrors([message(err)]);
    }
  }
  const group = record ? groupName(record) : "";
  const run = record
    ? groups.get(group)!.findIndex((r) => r.id === record.id) + 1
    : 0;
  const needle = query.trim().toLocaleLowerCase();
  const sections = Array.from(groups, ([name, items]) => {
    const rows = items
      .map((r, i) => ({ r, run: i + 1 }))
      .reverse()
      .filter(
        ({ r, run }) =>
          (folderView === ALL || (r.folderId ?? null) === folderView) &&
          [
            name,
            r.device,
            r.kind,
            r.filename,
            r.participant,
            dateOf(r.date),
            run + "회차",
          ]
            .join(" ")
            .toLocaleLowerCase()
            .includes(needle),
      );
    return { name, rows };
  })
    .filter((g) => g.rows.length)
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));

  return (
    <div
      className="app"
      onDragEnter={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        if (!e.dataTransfer.types.includes("Files")) return;
        if (--dragDepth.current <= 0) {
          dragDepth.current = 0;
          setDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        void importFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header className="top">
        <div className="brand">
          <span className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          Vibration Lab
        </div>
        <button
          className="sidebar-toggle"
          aria-controls="record-library"
          aria-expanded={sidebarOpen}
          onClick={() => setSidebarOpen((open) => !open)}
        >
          {sidebarOpen ? "보관함 접기" : "보관함 펼치기"}
        </button>
        <span className="app-name">측정 대시보드</span>
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          multiple
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            void importFiles(files);
          }}
        />
        <button
          className="primary"
          disabled={busy || !ready}
          onClick={() => input.current?.click()}
        >
          <b aria-hidden="true">＋</b>
          {importing || "JSON 가져오기"}
        </button>
      </header>
      <div className={"layout" + (sidebarOpen ? "" : " sidebar-closed")}>
        <aside className="library" id="record-library" hidden={!sidebarOpen}>
          <div className="library-head">
            <h2>기록 보관함</h2>
            <span className="count">{records.length}</span>
          </div>
          <Folders
            folders={folders}
            records={records}
            view={folderView}
            busy={busy || !ready}
            onSelect={selectFolder}
            onSave={saveDirectory}
            onDelete={removeDirectory}
            onMove={relocate}
          />
          <label className="search">
            <span className="glass" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="기종·회차 검색"
              aria-label="기종 및 회차 검색"
            />
          </label>
          <nav aria-label="측정 기록">
            {!members.length && (
              <div className="empty-lib">
                <strong>{ready ? "기록 가져오기" : "보관함 여는 중…"}</strong>
                <p>측정 JSON을 창에 놓아 기록을 추가하세요.</p>
              </div>
            )}
            {members.length > 0 && !sections.length && (
              <p className="muted">일치하는 기록이 없습니다.</p>
            )}
            {sections.map(({ name, rows }) => (
              <section className="device-group" key={name}>
                <h3>
                  <span className="device-icon" aria-hidden="true" />
                  {name}
                </h3>
                {rows.map(({ r, run }) => (
                  <button
                    key={r.id}
                    className="record"
                    draggable={!busy}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(recordDragType, r.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    aria-current={r.id === activeId ? "true" : undefined}
                    onClick={() => {
                      setId(r.id);
                      setEditing(false);
                    }}
                  >
                    <span>
                      <strong>{r.kind}</strong>
                      <small>{run}회차</small>
                    </span>
                    <time>{dateOf(r.date)}</time>
                  </button>
                ))}
              </section>
            ))}
          </nav>
          <p className="local">
            <i />이 브라우저에 저장
          </p>
        </aside>
        <main>
          {notice && (
            <div role="status" className="notice">
              {notice}
              <button aria-label="알림 닫기" onClick={() => setNotice("")}>
                ×
              </button>
            </div>
          )}
          {!!errors.length && (
            <div className="errors" role="alert">
              {errors.map((s, i) => (
                <p key={i}>{s}</p>
              ))}
              <button onClick={() => setErrors([])}>닫기</button>
            </div>
          )}
          {emptyFolder ? (
            <section className="empty-folder">
              <h1>{folderTitle}</h1>
              <p>이 폴더에 보관된 기록이 없습니다.</p>
              <button
                disabled={busy || !ready}
                onClick={() => input.current?.click()}
              >
                JSON 가져오기
              </button>
            </section>
          ) : (
            <>
              <div className="session-head">
                <div>
                  <div className="breadcrumb">
                    기록 보관함 <b>/</b>{" "}
                    {record
                      ? (paths.find((p) => p.folder.id === record.folderId)
                          ?.path ?? "미분류") +
                        " / " +
                        group
                      : "합성 예시"}
                  </div>
                  <h1>
                    {record?.kind ?? "진동만 측정"}{" "}
                    <span>{record ? run + "회차" : "예시"}</span>
                  </h1>
                  <div className="metadata">
                    {record ? (
                      <>
                        <span>{record.platform}</span>
                        <span>{dateOf(record.date)}</span>
                        <span>{Number(record.duration.toFixed(2))}초</span>
                        {record.participant && (
                          <span>{record.participant}</span>
                        )}
                        {record.status === "aborted" && <span>부분 기록</span>}
                      </>
                    ) : (
                      <span>
                        그래프 조작을 위한 합성 데이터 · 진동 ON 10초 / OFF 10초
                      </span>
                    )}
                  </div>
                </div>
                {record && (
                  <div className="record-actions">
                    <label className="move-label">
                      폴더 이동
                      <select
                        aria-label="기록 이동 폴더"
                        disabled={busy}
                        value={record.folderId ?? ""}
                        onChange={(e) =>
                          relocate(record.id, e.target.value || null)
                        }
                      >
                        <option value="">미분류</option>
                        {paths.map((p) => (
                          <option key={p.folder.id} value={p.folder.id}>
                            {p.path}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      disabled={busy}
                      onClick={() => {
                        setAlias(record.alias || "");
                        setEditing(!editing);
                      }}
                    >
                      기종명 편집
                    </button>
                    <button onClick={() => void download()}>원본 JSON ↓</button>
                    <button
                      disabled={busy}
                      onClick={() => void updateRecord("delete")}
                    >
                      기록 삭제
                    </button>
                  </div>
                )}
              </div>
              {editing && record && (
                <form
                  className="edit"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void updateRecord("rename");
                  }}
                >
                  <label>
                    이 기록의 기종명
                    <input
                      autoFocus
                      value={alias}
                      onChange={(e) => setAlias(e.target.value)}
                      maxLength={100}
                      placeholder={record.device}
                    />
                  </label>
                  <button type="submit" disabled={busy}>
                    저장
                  </button>
                  <button type="button" onClick={() => setEditing(false)}>
                    취소
                  </button>
                </form>
              )}
              {loadError ? (
                <p role="alert">
                  {loadError}{" "}
                  <button onClick={() => setRetry((v) => v + 1)}>
                    다시 읽기
                  </button>
                </p>
              ) : data ? (
                <Analysis
                  key={revision || "demo"}
                  data={data}
                  record={record}
                />
              ) : (
                <p aria-live="polite">센서 데이터 읽는 중…</p>
              )}
            </>
          )}
        </main>
      </div>
      {dragging && (
        <div className="drop-overlay">측정 JSON을 여기에 놓으세요</div>
      )}
    </div>
  );
}
