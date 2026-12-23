# Tampilan Minimal dengan Rona Tipis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the Nesaia chrome to the approved "Minimal, rona tipis" look: charcoal tinted by the Space color, one accent color per Space, outline-style sidebar parts. App RAM must not change.

**Architecture:**
- The colors come from the existing `Theme` presets through two pure functions in `browser_core::theme`.
- Each view keeps its structure and changes only `CALayer` properties.
- The style rules that can be tested (row look, address split, Space pill widths) are pure functions with unit tests.
- A debug-only `debug_ui` action `chrome_colors` reads the colors back from the live layers for end-to-end checks.

**Tech Stack:** Rust, objc2 (AppKit, QuartzCore), WKWebView; cargo test; control socket driver (Python) for e2e.

**Spec:** `docs/superpowers/specs/2026-12-23-minimal-chrome-design.md`

## Global Constraints

- Only `CALayer` properties: background color, border color and width, `cornerRadius`, and `CAGradientLayer`.
  - No `drawRect`.
  - No new view that needs its own bitmap.
  - No extra blur.
  - No animation that runs all the time.
- Text contrast must be at least 4.5:1 (WCAG AA) on every preset, including Private.
- Unchanged:
  - the orange "Claude can interact" outline and label;
  - traffic lights and toolbar icons;
  - the page card shape;
  - the Theme menu.
- Reduce Motion, Reduce Transparency and Increase Contrast must behave as `backdrop.rs` does today.
- Code comments are in Indonesian, like the rest of the repo.
- Build environment:
  - Cargo is not on `PATH`: run `export PATH="$HOME/.cargo/bin:$PATH"` first.
  - Test instances use a temporary `HOME` and `MYBROWSER_DATA_DIR` under the scratchpad.
  - Never quit the user's running `/Applications/Nesaia.app`. Kill test instances by pid only.
- Commits:
  - repo-local noreply email;
  - message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`;
  - on branch `feat/minimal-chrome`, no push.

## Review Focus

1. **Space switch and theme change:** the backdrop, accent strip, rows, Space footer and card accent all update at once, without a restart.
   - Task 6 e2e: `switch_space`, then `chrome_colors`.
   - Both paths go through `state.rs:547` (`self.ui.set_theme`).
2. **Private window:** it uses the PRIVATE tint and the accent `#a78bfa`. The footer still shows "Private".
   - Task 6 e2e: `menu newPrivateWindow:`, then `chrome_colors`.
3. **Many Spaces in a narrow sidebar:** the active name truncates, dots shrink to at least 18 pt, and the `+` button stays visible.
   - Task 5: unit test `many_spaces_shrink_dots_but_not_below_18`.
4. **Overlay (auto-hide) sidebar over a white website:** the strip and rows stay visible and readable.
   - Task 7: overlay screenshot.
5. **Increase Contrast and Reduce Transparency:** the backdrop is solid `tinted_stops[0]` and the text stays readable.
   - Task 1: the contrast unit test covers the colors.
   - The reviewer reads the backdrop code path, because system settings must not be changed.

---

### Task 1: Tinted colors in core

**Files:**
- Modify: `crates/core/src/theme.rs` (new consts and fns after `blend`; tests in its `mod tests`)

**Interfaces:**
- Produces:
  - `pub const CHARCOAL: [Rgb; 3] = [[0x12,0x12,0x16], [0x15,0x15,0x1a], [0x18,0x17,0x1d]];`
  - `pub const TINT: f64 = 0.08;`
  - `pub fn tinted_stops(t: &Theme) -> [Rgb; 3]`: stop `i` is `blend(t.dot, CHARCOAL[i], TINT)`.
  - `pub fn accent(t: &Theme) -> Rgb`: returns `t.dot`.

- [ ] **Step 1: Write the failing tests**

```rust
#[test]
fn tinted_stops_blend_the_dot_into_charcoal() {
    assert_eq!(tinted_stops(&PERSONAL), [[0x1d, 0x19, 0x29], [0x20, 0x1c, 0x2c], [0x22, 0x1e, 0x2f]]);
}

#[test]
fn every_tinted_stop_passes_for_text_and_secondary_text() {
    for t in PRESETS.iter().chain([&PRIVATE]) {
        for stop in tinted_stops(t) {
            assert!(contrast_ratio(WHITE, stop) >= 4.5, "{} {:?}", t.id, stop);
            assert!(contrast_ratio(blend(WHITE, stop, SECONDARY_ALPHA), stop) >= 4.5, "{} {:?}", t.id, stop);
        }
    }
}

#[test]
fn personal_and_work_tints_differ() {
    assert_ne!(tinted_stops(&PERSONAL), tinted_stops(&WORK));
}

#[test]
fn accent_is_the_space_dot() {
    for t in PRESETS.iter().chain([&PRIVATE]) {
        assert_eq!(accent(t), t.dot);
    }
}
```

- [ ] **Step 2: Run them to verify they fail.**
  - Run: `cargo test -p nesaia-core theme::`.
  - Expected: compile error, because `tinted_stops` and `accent` are not defined.
- [ ] **Step 3: Implement `CHARCOAL`, `TINT`, `tinted_stops` and `accent` as in Interfaces.** Add an Indonesian doc comment on each.
- [ ] **Step 4: Run the tests again.**
  - Run: `cargo test -p nesaia-core theme::`
  - Expected: all theme tests PASS, including the 4 new ones.
- [ ] **Step 5: Commit** `feat(theme): warna latar arang berona dan aksen per Space`

### Task 2: Backdrop tint, accent strip, `chrome_colors` hook

**Files:**
- Modify:
  - `crates/app/src/paint.rs`: add `srgb`.
  - `crates/app/src/backdrop.rs`: remove the private `color()` and use `srgb`; use tinted stops; make `theme()` non-debug.
  - `crates/app/src/window.rs`: `MainWindow::theme`, plus an accessor for the debug hook.
  - `crates/app/src/sidebar.rs`: `accent_strip`.
  - `crates/app/src/debug_ui.rs`: action `chrome_colors`.

**Interfaces:**
- Consumes: `theme::tinted_stops` and `theme::accent` (Task 1).
- Produces:
  - `pub fn srgb(c: Rgb, alpha: f64) -> Retained<NSColor>` in `paint.rs`.
  - `pub fn theme(&self) -> &'static Theme` on `Backdrop` and on `MainWindow`, in all builds.
  - `Sidebar::accent(&self) -> Rgb`: the current accent, stored in `accent: Cell<Rgb>`, set in `build` and `set_theme`.
  - `debug_ui` action `chrome_colors` returns JSON with lowercase `#rrggbb` strings read back from the live layers (for example through `NSColor::colorWithCGColor`):
    - `backdrop`: the 3 colors of the window backdrop gradient;
    - `strip`: the color of the strip layer.
  - Tasks 5 and 6 add keys to this JSON.
- E2E driver: a scratchpad script, `chrome_check.py`, using the existing scratchpad `drv.py` class `App(name, binary)`.
  - It launches `target/debug/nesaia` with a temporary `HOME`.
  - It sends `{"cmd":"debug_ui","action":"chrome_colors"}` and prints the `ok` JSON.
  - It accepts optional pre-actions, for example `switch_space`, `menu`, or `command_bar_open`.

- [ ] **Step 1: Add the `chrome_colors` action**, reporting only `backdrop` for now. Write `chrome_check.py`.
- [ ] **Step 2: Run it on the unchanged look.**
  - Run: `cargo build -p nesaia && python3 $S/chrome_check.py`
  - Expected: `backdrop` is `["#161333","#261c4d","#3d2045"]`. These are the old PERSONAL stops, which is RED against the spec.
- [ ] **Step 3: Change `Backdrop::apply_theme`** to use `theme::tinted_stops(theme)`. Increase Contrast uses a solid `tinted_stops[0]`. Alpha, fade and accessibility handling stay as they are. Move `color()` to `paint::srgb`, and use it for the sidebar dot colors too.
- [ ] **Step 4: Add `accent_strip`** to the sidebar.
  - It is a `PaintView::fill(srgb(accent, 0.9), 1.0)`, 2 pt high.
  - Place it just below the traffic-light and toolbar row, above the address box, spanning the inner sidebar width (`PAD` insets). Exact y is the builder's call; it must not overlap the address box.
  - `set_theme` sets its color with `set_fill`.
  - Add `strip` to `chrome_colors`.
- [ ] **Step 5: Run the e2e check again.**
  - Run: `cargo build -p nesaia && python3 $S/chrome_check.py`
  - Expected: `backdrop` is `["#1d1929","#201c2c","#221e2f"]` and `strip` is `"#9b6bff"`.
- [ ] **Step 6: Commit** `feat(chrome): latar arang berona dan garis aksen sidebar`

### Task 3: Tab rows and favorite tiles

**Files:**
- Modify:
  - `crates/app/src/sidebar_row.rs`: `RowLook`, `row_look`, `update_layer`, accent dot, `set_accent`; tests in a new `#[cfg(test)] mod tests`.
  - `crates/app/src/sidebar.rs`: pass the accent to rows and tiles, and re-apply it in `set_theme`.
  - `crates/app/src/layout.rs`: `TILE_HEIGHT` 34.0, and fix any layout test that hard-codes 40.

**Interfaces:**
- Consumes: `Sidebar::accent()` and `paint::srgb` (Task 2).
- Produces:
  - `pub struct RowLook { pub fill: f64, pub border: f64, pub accent_border: bool, pub accent_dot: bool }`
  - `pub fn row_look(style: RowStyle, active: bool, hover: bool) -> RowLook`. Active wins over hover.
  - `pub fn set_accent(&self, accent: Rgb)` on `TabRowView`.
    - It stores the accent and colors the 4×4 pt dot: a `PaintView::fill` with radius 2, 3 pt from the left edge, vertically centered. The dot is visible only when `accent_dot` is set.
    - It also triggers a layer update.

| style | state | fill | border | accent_border | accent_dot |
|---|---|---|---|---|---|
| Row | active | 0.07 | 0.0 | false | true |
| Row | hover | 0.04 | 0.0 | false | false |
| Row | idle | 0.0 | 0.0 | false | false |
| Tile | active | 0.07 | 0.6 | true | false |
| Tile | hover | 0.05 | 0.16 | false | false |
| Tile | idle | 0.0 | 0.10 | false | false |

A border with `accent_border` uses `srgb(accent, border)`. Any other border uses white at that alpha. Text alphas are unchanged.

- [ ] **Step 1: Write the failing tests.** Add one test per table row, plus `active_wins_over_hover`. For example:

```rust
#[test]
fn active_row_is_faint_fill_with_accent_dot() {
    let l = row_look(RowStyle::Row, true, false);
    assert_eq!((l.fill, l.border, l.accent_border, l.accent_dot), (0.07, 0.0, false, true));
}
#[test]
fn active_tile_has_accent_border() {
    let l = row_look(RowStyle::Tile, true, false);
    assert_eq!((l.fill, l.border, l.accent_border, l.accent_dot), (0.07, 0.6, true, false));
}
#[test]
fn active_wins_over_hover() {
    assert_eq!(row_look(RowStyle::Row, true, true), row_look(RowStyle::Row, true, false));
}
```

  `RowLook` derives `Debug` and `PartialEq`.
- [ ] **Step 2: Run them to verify they fail.**
  - Run: `cargo test -p nesaia sidebar_row::`
  - Expected: compile error, because `row_look` is not defined.
- [ ] **Step 3: Implement the pieces.**
  - Add `row_look` from the table.
  - Rewrite `update_layer` to use it.
  - Add the accent dot and `set_accent`.
  - Call `set_accent(self.accent.get())` on every row and tile the sidebar builds.
  - Re-apply the accent to shown rows and tiles in `Sidebar::set_theme`.
  - Set `TILE_HEIGHT = 34.0`.
- [ ] **Step 4: Run the tests again.**
  - Run: `cargo test -p nesaia`
  - Expected: PASS, including the layout tests updated for 34 pt.
- [ ] **Step 5: Commit** `feat(sidebar): baris tab dan ubin favorit bergaya garis tipis`

### Task 4: Address field

**Files:**
- Modify: `crates/app/src/sidebar.rs`: `address_parts`, address box style, attributed title. Tests go in a new `#[cfg(test)] mod tests` there.

**Interfaces:**
- Produces `fn address_parts(shown: &str) -> (&str, &str, &str)`, returning `(prefix, host, rest)`.
  - `prefix` is the `scheme://` part, if present.
  - `host` runs up to the first `/`, `?` or `#` after the prefix.
  - `rest` is the remainder.
  - The input is the output of the existing `compact_address`, called only when the URL is non-empty.

- [ ] **Step 1: Write the failing tests.**

```rust
#[test]
fn address_parts_splits_host_from_path() {
    assert_eq!(address_parts("github.com/deryfebriantara"), ("", "github.com", "/deryfebriantara"));
    assert_eq!(address_parts("example.com"), ("", "example.com", ""));
    assert_eq!(address_parts("http://example.com/a"), ("http://", "example.com", "/a"));
    assert_eq!(address_parts("localhost:5173/app"), ("", "localhost:5173", "/app"));
    assert_eq!(address_parts("example.com?q=1"), ("", "example.com", "?q=1"));
    assert_eq!(address_parts("file:///Users/x/a.html"), ("file://", "", "/Users/x/a.html"));
}
```

- [ ] **Step 2: Run them to verify they fail.**
  - Run: `cargo test -p nesaia sidebar::tests`
  - Expected: compile error, because `address_parts` is not defined.
- [ ] **Step 3: Implement the address field.**
  - Add `address_parts`.
  - The address box gets a clear fill and a clear border.
  - Add `address_underline`: a 1 pt `PaintView::fill` in white at 0.10, along the bottom edge of the box.
  - On hover, the box fill becomes white at 0.05; it is clear otherwise.
  - The title is set with `setAttributedTitle`, 13 pt:
    - `prefix` and `rest`: regular, white at 0.6;
    - `host`: semibold, white at 1.0.
  - The placeholder "Search or enter address" is regular, white at 0.6.
  - Remove `setAlphaValue(0.85)`.
- [ ] **Step 4: Run the tests again.**
  - Run: `cargo test -p nesaia`
  - Expected: PASS.
- [ ] **Step 5: Commit** `feat(sidebar): kolom alamat bergaris bawah dengan host tebal`

### Task 5: Space switcher

**Files:**
- Modify:
  - `crates/app/src/layout.rs`: `space_pill_widths` and its tests. Move `SPACE_COLLAPSED_W` (26.0) and `SPACE_GAP` (4.0) here as `pub const`.
  - `crates/app/src/sidebar.rs`: `relayout_spaces` uses `space_pill_widths`; pill styling; `expanded_space_width` loses the hint argument.
  - `crates/app/src/icons.rs`: `pill_container` hover alpha 0.14 → 0.06. Its only caller is the Space pill.
  - `crates/app/src/debug_ui.rs`: `chrome_colors` gains `spaces`, an array of `{ "name": str|null, "dot": "#rrggbb", "dot_alpha": f, "label": "#rrggbb"|null }` per shown pill.

**Interfaces:**
- Consumes: `Sidebar::accent()` and `paint::srgb`.
- Produces `pub fn space_pill_widths(active_w: f64, n: usize, active_idx: usize, avail: f64) -> Vec<(f64, bool)>`.
  - It returns `(width, collapsed)` per Space, and the inactive Spaces are always collapsed.
  - The algorithm is the current `collapse_inactive` branch of `relayout_spaces`, which now always applies: dot width `SPACE_COLLAPSED_W`, shrunk to fit but never below 18; the active pill gets the rest up to `active_w`, and is collapsed when its width is at most `SPACE_COLLAPSED_W + 2`.

- [ ] **Step 1: Write the failing tests.**

```rust
#[test]
fn inactive_spaces_are_always_dots() {
    assert_eq!(space_pill_widths(90.0, 3, 0, 300.0), vec![(90.0, false), (26.0, true), (26.0, true)]);
}
#[test]
fn single_space_is_just_the_active_pill() {
    assert_eq!(space_pill_widths(90.0, 1, 0, 300.0), vec![(90.0, false)]);
}
#[test]
fn active_pill_shrinks_to_fit() {
    // 2 dots (52) + 2 gaps (8) leave 60 for the active pill.
    assert_eq!(space_pill_widths(90.0, 3, 1, 120.0), vec![(26.0, true), (60.0, false), (26.0, true)]);
}
#[test]
fn many_spaces_shrink_dots_but_not_below_18() {
    let w = space_pill_widths(90.0, 10, 0, 160.0);
    assert!(w[1..].iter().all(|&(d, c)| c && d >= 18.0));
}
```

- [ ] **Step 2: Run them to verify they fail.**
  - Run: `cargo test -p nesaia layout::`
  - Expected: compile error, because `space_pill_widths` is not defined.
- [ ] **Step 3: Implement the switcher.**
  - Add `space_pill_widths` and use it in `relayout_spaces`.
  - Active pill: no toggled fill (`set_toggled(true, None)`); the dot is `srgb(accent, 1.0)`; the name is 12 pt medium in `srgb(accent, 1.0)`, truncating.
  - Inactive pills: a dot only, in `srgb(preset.dot, 0.5)`.
  - Remove the ⌃N hint label. The tooltips stay as they are.
  - The private window keeps its current "Private" pill.
  - Add `spaces` to `chrome_colors`.
- [ ] **Step 4: Run the unit tests and the e2e check.**
  - Run: `cargo test -p nesaia && cargo build -p nesaia && python3 $S/chrome_check.py`
  - Expected: tests PASS, and `spaces` is `[{"name":"Personal","dot":"#9b6bff","dot_alpha":1.0,"label":"#9b6bff"}, {"name":null,"dot":"#38b2ac","dot_alpha":0.5,"label":null}]`.
- [ ] **Step 5: Commit** `feat(sidebar): pemilih Space berupa titik dengan nama Space aktif`

### Task 6: Command bar selection and card accent

**Files:**
- Modify:
  - `crates/app/src/command_bar.rs`: `accent: Cell<Rgb>` set in `open`, and the selection style.
  - `crates/app/src/card.rs`: `set_accent`; `ProgressFill` and the empty badge and icon use it.
  - `crates/app/src/window.rs`: `set_theme` and window construction call `card.set_accent`.
  - `crates/app/src/debug_ui.rs`: `chrome_colors` gains `card_accent` and `command_highlight`.

**Interfaces:**
- Consumes: `MainWindow::theme()`, `theme::accent` and `paint::srgb`.
- Produces `pub fn set_accent(&self, accent: Rgb)` on `Card`.
  - It replaces every `NSColor::controlAccentColor()` in `card.rs`, keeping the same alpha and blend values: progress gradient start = accent; tip = accent blended 38% with white; badge fill 0.14 and border 0.24; icon tint 1.0.
  - It also reapplies the progress colors.
- Command bar:
  - In `open(state, mode)`, store `theme::accent(state.ui.theme())`.
  - The selected row highlight fill becomes white at 0.06 instead of `selectedContentBackgroundColor`.
  - Add a 2 pt wide bar in `srgb(accent, 1.0)` at the highlight's left edge, full row height, radius 1.
  - Selected detail text becomes white at 0.7.
- `chrome_colors` additions:
  - `card_accent`: `#rrggbb` from the progress layer's first color.
  - `command_highlight`: `null` when the bar is closed; otherwise `{ "fill_alpha": f, "bar": "#rrggbb" }`.

- [ ] **Step 1: Add the two keys to `chrome_colors` and run them on the current code.**
  - Run: `python3 $S/chrome_check.py --pre command_bar_open`
  - Expected (RED): `card_accent` is the system accent (blue, for example `#007aff`), and `command_highlight.bar` is missing.
- [ ] **Step 2: Implement `Card::set_accent`, the window wiring, and the command bar accent and selection style.**
- [ ] **Step 3: Run the e2e checks for Review Focus 1 and 2.**
  - Run: `python3 $S/chrome_check.py --pre command_bar_open`
    - Expected: `card_accent` is `"#9b6bff"`; `command_highlight` is `{"fill_alpha":0.06,"bar":"#9b6bff"}`.
  - Run: `python3 $S/chrome_check.py --pre "switch_space:Work"`
    - Expected: `backdrop` is `["#151f22",…]`, and `strip`, `card_accent` and the active `spaces` label are all `"#38b2ac"`.
  - Run: `python3 $S/chrome_check.py --pre "menu:newPrivateWindow:"`
    - Expected: `strip` and `card_accent` are `"#a78bfa"`, and the backdrop comes from the PRIVATE tint.
  - Compute the expected Work and Private backdrop hex values with `tinted_stops` in a test print, and record them in the ledger.
- [ ] **Step 4: Run the full test suite.**
  - Run: `cargo test --workspace`
  - Expected: PASS.
- [ ] **Step 5: Commit** `feat(chrome): aksen Space di command bar, progres, dan empty state`

### Task 7: Visual, memory, and full checks

**Files:** none (verification only). The results go in the ledger and the final message.

- [ ] **Step 1: Take screenshots with the debug build.**
  - Use `debug_ui window_size 1500x1000`, then `screenshot`, then save the images to the scratchpad.
  - Personal (example.com open), Work, the command bar open, and the overlay sidebar (`sidebar_hover_edge`) over `https://example.com` and over a white page.
  - Compare them with option 2 of `.superpowers/brainstorm/*/content/minimal-space.html`.
  - Expected: the look matches; the strip, rows and text are readable in overlay. Set `TINT` within ±0.02 only if the tint reads too faint or too strong, and ledger the ruling. If `TINT` changes, update the Task 1 expected values.
- [ ] **Step 2: Measure memory.**
  - Build release binaries of `main` (in a scratch worktree) and of this branch.
  - Copy them to `$S/nesaia-base` and `$S/nesaia-mini`, so each has its own process name.
  - Launch each with a temporary `HOME`, navigate to `https://example.com`, and wait 15 s.
  - Run: `scripts/measure-memory.sh --detail nesaia-base nesaia-mini`, then `footprint <pid>` for each app pid.
  - Expected: the app-process-only footprint differs by at most 1 MB, and IOSurface is the same for both.
- [ ] **Step 3: Run the full checks.**
  - Run: `scripts/check.sh`
  - Expected: `All checks passed.`
- [ ] **Step 4: Check the commit for secrets.**
  - Run: `gitleaks git --log-opts="main..HEAD"`
  - Expected: no leaks.
