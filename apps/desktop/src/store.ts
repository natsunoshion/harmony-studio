import { create } from "zustand";
import { produce } from "immer";
import { projectSchema, type Project, type Snap } from "@harmony/core";
import { saveProject } from "./api";
type State = {
  project: Project | null;
  selected: string[];
  snap: Snap;
  past: Project[];
  future: Project[];
  saved: string;
  error: string;
  revision: number;
  open: (p: Project) => void;
  edit: (fn: (p: Project) => void) => void;
  select: (ids: string[]) => void;
  undo: () => void;
  redo: () => void;
};
let timer: ReturnType<typeof setTimeout>;
let queue = Promise.resolve();
function autosave() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const { project, revision } = useStore.getState();
    if (!project) return;
    queue = queue
      .catch(() => {})
      .then(async () => {
        try {
          await saveProject(project);
          if (useStore.getState().revision === revision)
            useStore.setState({ saved: "已自动保存", error: "" });
        } catch (e) {
          useStore.setState({ saved: "保存失败", error: String(e) });
        }
      });
  }, 500);
}
export async function flushSave() {
  clearTimeout(timer);
  await queue.catch(() => {});
  const { project: p, revision } = useStore.getState();
  if (!p) return;
  try {
    await saveProject(p);
    if (useStore.getState().revision === revision)
      useStore.setState({ saved: "已保存", error: "" });
  } catch (e) {
    if (useStore.getState().revision === revision)
      useStore.setState({ saved: "保存失败", error: String(e) });
    throw e;
  }
}
export const useStore = create<State>((set, get) => ({
  project: null,
  selected: [],
  snap: "Beat",
  past: [],
  future: [],
  saved: "已保存",
  error: "",
  revision: 0,
  open: (p) => {
    clearTimeout(timer);
    set({
      project: projectSchema.parse(p),
      past: [],
      future: [],
      selected: [],
      saved: "已保存",
      error: "",
      revision: get().revision + 1,
    });
  },
  edit: (fn) => {
    const old = get().project;
    if (!old) return;
    try {
      let next = produce(old, fn);
      if (next.grid !== old.grid) {
        next = {
          ...next,
          gridHistory: [
            ...(old.gridHistory ?? []),
            { savedAt: new Date().toISOString(), grid: old.grid },
          ].slice(-10),
        };
      }
      set({
        project: next,
        past: [...get().past.slice(-99), old],
        future: [],
        saved: "正在保存…",
        error: "",
        revision: get().revision + 1,
      });
      autosave();
    } catch (e) {
      set({ error: String(e) });
    }
  },
  select: (selected) => set({ selected }),
  undo: () => {
    const s = get();
    if (!s.past.length || !s.project) return;
    set({
      project: s.past.at(-1),
      past: s.past.slice(0, -1),
      future: [s.project, ...s.future],
      revision: s.revision + 1,
      saved: "正在保存…",
    });
    autosave();
  },
  redo: () => {
    const s = get();
    if (!s.future.length || !s.project) return;
    set({
      project: s.future[0],
      future: s.future.slice(1),
      past: [...s.past, s.project],
      revision: s.revision + 1,
      saved: "正在保存…",
    });
    autosave();
  },
}));
