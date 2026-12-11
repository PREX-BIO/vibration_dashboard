import { useState } from "react";
import type { Folder, RecordInfo } from "./model";

export const ALL = "*";
export const recordDragType = "application/x-vibration-record";

export function folderPaths(folders: Folder[]) {
  const paths: { folder: Folder; path: string; depth: number }[] = [];
  function visit(parentId: string | null, parentPath: string, depth: number) {
    for (const f of folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, "ko"))) {
      const path = parentPath ? parentPath + " / " + f.name : f.name;
      paths.push({ folder: f, path, depth });
      visit(f.id, path, depth + 1);
    }
  }
  visit(null, "", 0);
  return paths;
}

interface Props {
  folders: Folder[];
  records: RecordInfo[];
  view: string | null;
  busy: boolean;
  onSelect: (id: string | null) => void;
  onSave: (
    name: string,
    parent: string | null,
    id?: string,
  ) => Promise<boolean>;
  onDelete: (folder: Folder) => void;
  onMove: (id: string, target: string | null) => void;
}
export function Folders({
  folders,
  records,
  view,
  busy,
  onSelect,
  onSave,
  onDelete,
  onMove,
}: Props) {
  const [form, setForm] = useState<"create" | "rename" | null>(null),
    [name, setName] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [over, setOver] = useState<string | null | undefined>();
  const selected = folders.find((f) => f.id === view);
  const choose = (id: string | null) => {
    setForm(null);
    onSelect(id);
  };
  const toggle = (id: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const expand = (id: string | null) => {
    if (id)
      setClosed((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
  };
  const counts = new Map<string | null, number>();
  for (const r of records)
    counts.set(r.folderId ?? null, (counts.get(r.folderId ?? null) ?? 0) + 1);
  function row(id: string | null, title: string, hasChildren = false) {
    return (
      <div
        className={
          "folder-row" +
          (view === id ? " active" : "") +
          (over === id ? " drop-target" : "")
        }
        onDragOver={(e) => {
          if (
            !busy &&
            id !== ALL &&
            e.dataTransfer.types.includes(recordDragType)
          ) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setOver(id);
          }
        }}
        onDragLeave={() => setOver(undefined)}
        onDrop={(e) => {
          if (id === ALL || !e.dataTransfer.types.includes(recordDragType))
            return;
          e.preventDefault();
          e.stopPropagation();
          setOver(undefined);
          const item = e.dataTransfer.getData(recordDragType);
          if (item && !busy) onMove(item, id);
        }}
      >
        {hasChildren && id ? (
          <button
            className="expander"
            aria-label={title + (closed.has(id) ? " 펼치기" : " 접기")}
            aria-expanded={!closed.has(id)}
            onClick={() => toggle(id)}
          >
            {closed.has(id) ? "▸" : "▾"}
          </button>
        ) : (
          <span className="expander-space" />
        )}
        <button
          className="folder-link"
          aria-current={view === id ? "true" : undefined}
          onClick={() => choose(id)}
        >
          <span className="folder-icon" aria-hidden="true" />
          <span>{title}</span>
          <small>{id === ALL ? records.length : (counts.get(id) ?? 0)}</small>
        </button>
      </div>
    );
  }
  function tree(parent: string | null) {
    const children = folders
      .filter((f) => f.parentId === parent)
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));
    if (!children.length) return null;
    return (
      <ul className="folder-tree">
        {children.map((f) => (
          <li key={f.id}>
            {row(
              f.id,
              f.name,
              folders.some((other) => other.parentId === f.id),
            )}
            {!closed.has(f.id) && tree(f.id)}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className="folder-pane" aria-label="폴더 관리">
      <div className="folder-heading">
        <strong>폴더</strong>
        <button
          disabled={busy}
          onClick={() => {
            setForm("create");
            setName("");
          }}
        >
          ＋ 새 폴더
        </button>
      </div>
      <div className="folder-list">
        {row(ALL, "전체 기록")}
        {row(null, "미분류")}
        {tree(null)}
      </div>
      {selected && (
        <div className="folder-actions">
          <button
            disabled={busy}
            onClick={() => {
              setForm("rename");
              setName(selected.name);
            }}
          >
            이름 변경
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setForm(null);
              onDelete(selected);
            }}
          >
            폴더 삭제
          </button>
        </div>
      )}
      {form && (
        <form
          className="folder-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const parent =
              form === "rename"
                ? (selected?.parentId ?? null)
                : (selected?.id ?? null);
            if (
              await onSave(
                name,
                parent,
                form === "rename" ? selected?.id : undefined,
              )
            ) {
              expand(parent);
              setForm(null);
            }
          }}
        >
          <label>
            {form === "rename"
              ? "새 이름"
              : selected
                ? selected.name + " 안에 만들기"
                : "최상위 폴더 만들기"}
            <input
              autoFocus
              required
              maxLength={100}
              aria-label="폴더 이름"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button disabled={busy || !name.trim()}>
            {form === "rename" ? "저장" : "만들기"}
          </button>
          <button type="button" onClick={() => setForm(null)}>
            취소
          </button>
        </form>
      )}
    </section>
  );
}
