// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* Chip counts cover every match, but results arrive one page at a time. A
 * category whose matches all sit past the first page used to show "1" on its
 * chip and then an empty list when clicked, with nothing left on screen to
 * scroll and load the rest. */

const PAGE = 50;
const rows = Array.from({ length: 130 }, (_, i) => {
  const isDir = i === 120; // third page
  const filename = isDir ? "quarterly-folder" : `report-${i}.txt`;
  return {
    path: `/home/u/${filename}`, filename, snippet: null, score: 1, file_size: 1,
    modified: 1, is_dir: isDir, match_type: "FileName",
  };
});
const offsets: number[] = [];

vi.mock("react-i18next", () => {
  const t = (key: string) => key;
  const i18n = { language: "en", changeLanguage: () => Promise.resolve() };
  return { useTranslation: () => ({ t, i18n }), initReactI18next: { type: "3rdParty", init() {} } };
});
vi.mock("./hooks/useLanguage", () => ({ useLanguage: () => undefined }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => undefined) }));
vi.mock("@tauri-apps/api/app", () => ({ getVersion: () => Promise.resolve("1.0.0") }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (cmd: string, args?: { offset?: number }) => {
    if (cmd === "is_setup_complete") return true;
    if (cmd === "last_query") return "report";
    if (cmd === "search") {
      const offset = args?.offset ?? 0;
      offsets.push(offset);
      return {
        results: rows.slice(offset, offset + PAGE), seq: 0, active_filters: [], hints: [],
        search_time_ms: 1, total: rows.length, mode: "ranked", interpretation: [],
        facets: {
          all: rows.length, types: { doc: rows.length - 1, folder: 1 }, languages: {},
          places: {}, time: {}, size: {}, recent: 0,
        },
      };
    }
    if (cmd === "get_snippets") return [];
    return null;
  },
}));

import App from "./App";

/* One act per step, so each render's effects run before the next wait. */
const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
  }
};

describe("category chips", () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  window.matchMedia ??= (() => ({
    matches: false, addEventListener() {}, removeEventListener() {},
  })) as unknown as typeof window.matchMedia;

  let root: Root;
  let container: HTMLElement;

  beforeEach(async () => {
    offsets.length = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<App />));
    await settle();
  });

  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
  });

  const chip = (id: string) =>
    [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.startsWith(`categories.${id}`),
    ) as HTMLButtonElement;

  it("loads further pages until the chosen category has something to show", async () => {
    expect(chip("folder").textContent).toBe("categories.folder1");
    expect(container.textContent).not.toContain("quarterly-folder");

    act(() => chip("folder").click());
    await settle();

    expect(offsets).toEqual([0, 50, 100]);
    expect(container.textContent).toContain("quarterly-folder");
  });

  it("does not page through everything for a category without matches", async () => {
    act(() => chip("image").click());
    await settle();

    expect(offsets).toEqual([0]);
    expect(container.textContent).toContain("noResultsNothing");
  });
});
