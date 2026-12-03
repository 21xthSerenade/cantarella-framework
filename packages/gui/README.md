# Cantarella GUI

Local web dashboard served by the core, sharing the same engine as the CLI.

```bash
node packages/cli/dist/cli.js gui
# Cantarella GUI: http://127.0.0.1:7331
```

The GUI only listens on 127.0.0.1, so only this machine can open it. There is no login.

## Layout

- Slim sidebar with Dashboard, Categories, All Modules, Log, Help, Settings and Stop GUI. The sidebar collapses to an icon-only rail with an expand arrow; the state persists across page switches. On narrow screens it becomes a slide-in panel behind a hamburger button.
- Top bar with a search field (Ctrl K opens a command palette that jumps to any module, category or page), version badge, update status pill, and a live clock with the current time and date.
- Dashboard with modest stat cards (Modules, Wrappers, Native, External tools ready, all counted live), a 7-day usage chart with the most used modules, a Quick Run box, a Run output panel and History.
- Categories with three panels side by side: the category list with counts, the modules in the selected category with risk and kind badges, and the external tools those modules use with ready or not found status. A bottom bar runs the selected module against a target.
- All Modules with search and filters by risk, kind and category, and a Run button per module.
- Log with filters by status and date, search, and one row per run (tool name, target, timestamp, status, duration, findings, Detail button). Long tool names scroll horizontally in a loop; short names stay still. Arrow keys move between rows, Enter opens the detail, and clicking a History entry opens that run's Log detail.
- Log detail with a Back to Logs button, the tool name free to stretch the full width, target, timestamp and duration, status and severity labels at the bottom right (low green, medium amber, high orange, critical red), Download Markdown and HTML, Re-run and Copy log buttons, and the complete event timeline with millisecond timestamps.
- The Dashboard run output is never cleared when switching menus. It is only cleared right before a new run starts.
- Settings shows the version and workspace path, an update check toggle, a Re-run doctor button, and the sidebar preference.

All user-facing text is in English.
