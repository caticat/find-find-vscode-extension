# Find Find UI Improvements — Design Spec

Date: 2026-04-09

## Overview

Five targeted UI improvements to the Find Find VSCode extension.

---

## 1. Clear All resets to single row

**Current behavior:** "Clear All" only empties query inputs, leaves extra rows intact.

**New behavior:** Remove all rows except the first, clear the first row's query input, then call `updateRemoveButtons()` and `updateFirstRowCombinator()`.

**Files:** `media/main.js` — `btn-clear` click handler only.

---

## 2. File name glob filter

**New UI:** A single input field added below the toolbar (above the rows), full width, placeholder `File filter (e.g. *.go, *name*)`.

**Behavior:**
- Sends `fileFilter: string` alongside `rows` and `scope` in the `search` message.
- Extension passes it to `searchWithRipgrep` as an additional `--glob` argument (include pattern).
- Empty string = no filter (no extra `--glob` added).
- Only applies to the first rg call (layer 0 and OR layers). AND filter layers operate in memory and are unaffected.

**Types change:** `WebviewMessage` search variant adds `fileFilter: string`.

**Files:** `media/index.html`, `media/main.js`, `media/style.css`, `src/types.ts`, `src/searchEngine.ts` (add `fileFilter` param to `searchWithRipgrep`), `src/inputViewProvider.ts` (pass through).

---

## 3. Aa / ab / .* buttons embedded inside input box

**Layout change:** Wrap the text input in a `position: relative` div. Buttons are `position: absolute`, right-aligned inside the wrapper. Input gets `padding-right` sized to fit three buttons.

**Visual result:**
```
[Include] [AND] [  query text...    Aa ab .* ] [+] [−]
```

Buttons remain functional toggles; only layout changes.

**Files:** `media/main.js` (createRow restructure), `media/style.css` (new `.input-wrap`, `.inner-toggles` styles).

---

## 4. Debounce delay increase

300ms → 600ms in `media/main.js` (`triggerSearch` function).

Reduces spurious mid-typing searches that cause the "No results" flash.

**Files:** `media/main.js` — one line change.

---

## 5. All UI text in English

| Current (Chinese) | New (English) |
|---|---|
| 正向 | Include |
| 反向 | Exclude |
| 工作区 | Workspace |
| 当前文件 | Current File |
| 清空全部 | Clear All |
| 搜索中... | Searching... |
| 无匹配结果 | No results |
| 找到 N 处匹配，共 M 个文件 | N matches in M files |
| （已截断，仅显示前 N 条） | (truncated, showing first N) |
| 展开 | Expand All |
| 折叠 | Collapse All |
| 在下方添加一行 | Add row below |
| 删除此行 | Remove row |
| 大小写敏感 | Case sensitive |
| 全词匹配 | Whole word |
| 正则表达式 | Use regex |
| File filter placeholder | `File filter (e.g. *.go, *name*)` |

**Files:** `media/main.js`, `media/index.html`.

---

## Files Changed Summary

| File | Changes |
|---|---|
| `media/index.html` | Add file filter input row |
| `media/main.js` | Clear fix, file filter, input wrap restructure, debounce, English strings |
| `media/style.css` | Input wrap + inner toggle styles, file filter input style |
| `src/types.ts` | Add `fileFilter` to search message type |
| `src/searchEngine.ts` | Add `fileFilter` param to `searchWithRipgrep` |
| `src/inputViewProvider.ts` | Pass `fileFilter` through to search call |
