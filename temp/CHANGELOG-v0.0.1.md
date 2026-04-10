# Find Find — Release Notes

## v0.0.1 (2026-04-10)

Initial release.

### Features

- **Multi-level pipeline search**: Chain up to N search rows; each row AND-filters or OR-merges the previous layer's results, all backed by VSCode's built-in ripgrep.
- **Include / Exclude per row**: Toggle between keeping lines that match (include, ✔) or removing lines that match (exclude, ⊘), equivalent to `grep` / `grep -v`.
- **File glob filter**: Single input field accepts glob patterns (e.g. `*.go`, `*_test*`) passed directly to ripgrep `--glob`.
- **Scope toggle**: Switch between searching the entire workspace or only the active file.
- **Per-row options**: Case-sensitive (`Aa`), whole-word (`ab`, underlined), and regex (`.*`) toggles embedded inside each query input box.
- **&&  /  || combinator**: Switch each row between AND (filter down) and OR (expand) mode.
- **Layer cache**: Each search layer is cached by its configuration key; only the changed layer and downstream layers are recomputed on input change.
- **Full dataset filtering**: The first-layer ripgrep search runs to completion (unbounded for include direction) before truncation, so AND/OR filtering always operates on the complete result set. Truncation to `maxResults` happens only at display time.
- **Collapse / expand**: Each file group can be individually collapsed; Expand All / Collapse All buttons in the status bar.
- **Click to jump**: Click any result line to open the file and position the cursor at that line.
- **Clear All**: Resets all rows to a single empty row and clears the file filter.

### Configuration

- `findFind.maxResults` (default: `1000`): Maximum number of result lines shown. Filtering is always performed on the full dataset.
