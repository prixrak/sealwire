// Colours and report styles, shared by the page (scripts/build.mjs puts them in front of
// web/style.css) and by the saved report.html, which has to carry its own copy.
export const REPORT_CSS = `:root { color-scheme: light dark; --bg: #f6f7fc; --ink: #141a3a; --muted: #4a5274; --line: #c9cfe4; --solid: #2f3d8f; --on-solid: #fff; --link: #2f3d8f; --lit: #f3ba2f; --on-lit: #141a3a; --bad: #b3261e; --on-bad: #fff; }
@media (prefers-color-scheme: dark) { :root { --bg: #0f1330; --ink: #eef0ff; --muted: #adb5da; --line: #343c6e; --solid: #4454bb; --on-solid: #fff; --link: #b3beff; --bad: #ff9d94; --on-bad: #141a3a; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 system-ui, sans-serif; }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .92em; overflow-wrap: anywhere; }
.verdict { border-left: 6px solid var(--lit); padding: 2px 0 2px 14px; margin: 14px 0; }
.verdict.bad { border-color: var(--bad); }
.verdict.open { border-color: var(--muted); }
.verdict > :first-child { font-size: 23px; line-height: 1.25; letter-spacing: -.01em; margin: 0 0 6px; overflow-wrap: anywhere; }
.verdict p { margin: 0; color: var(--muted); }
.numbers { list-style: none; margin: 18px 0; padding: 0; }
.numbers li { display: grid; grid-template-columns: minmax(100px, max-content) 1fr; gap: 12px; align-items: baseline; padding: 8px 0; border-top: 1px solid var(--line); color: var(--muted); font-size: 15px; line-height: 1.4; }
.numbers strong { color: var(--ink); font-size: 21px; line-height: 1.2; white-space: nowrap; font-variant-numeric: tabular-nums; }
.fold { border-top: 1px solid var(--line); }
.fold:last-of-type { border-bottom: 1px solid var(--line); }
.fold > summary { cursor: pointer; padding: 8px 0; }
.keep { white-space: nowrap; }
.fold > summary > :first-child { display: inline; font-size: 16px; margin: 0; }
.fold > summary > span { display: block; padding-left: 17px; color: var(--muted); font-size: 14px; }
.fold[open] { padding-bottom: 14px; }
.fold p { margin: 4px 0; font-size: 14px; overflow-wrap: break-word; }
.fold table { border-collapse: collapse; width: 100%; font-size: 14px; line-height: 1.4; margin-top: 8px; }
.fold td, .fold th { padding: 7px 14px 7px 0; border-top: 1px solid var(--line); text-align: left; vertical-align: top; overflow-wrap: break-word; }
.fold thead th { border: 0; color: var(--muted); font-weight: 500; }
.fold .group th { padding-top: 18px; font-size: 15px; }
.fold td.long { overflow-wrap: anywhere; }
@media (min-width: 701px) { .numbers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; } .numbers li { display: block; } .numbers strong { display: block; font-size: 28px; } }
/* On a phone each row is a short card: the first cell is its title, the rest follow in line. */
@media (max-width: 700px) {
  .fold table, .fold tbody, .fold tr, .fold td, .fold .group th { display: block; }
  .fold thead { display: none; }
  .fold tr { border-top: 1px solid var(--line); padding: 8px 0; }
  .fold td, .fold th { border: 0; padding: 0; }
  .fold .group { padding: 16px 0 6px; border: 0; }
  .fold .group th { padding: 0; }
  .fold td:first-child { font-weight: 600; }
  .fold td + td { color: var(--muted); }
  .fold td + td::before { content: attr(data-label) ": "; }
  .fold .short td + td { display: inline-block; margin-right: 14px; }
}
`;
