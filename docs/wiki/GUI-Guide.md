# GUI Guide

The web GUI is the same engine as the CLI, in a browser. It runs locally only: it binds to `127.0.0.1` and has no login. Never expose it publicly.

## Start it

From the console, pick **GUI** from the menu or type `gui` at the prompt. Or start it directly:

```bash
canta gui
canta gui --port 7331
canta gui --app
```

Then open http://127.0.0.1:7331 in your browser. The `--app` flag opens the GUI in app mode instead of the browser.

### The GUI screen in the console

When you launch the GUI from the console, the menu turns into a GUI info screen. The banner, the info block, and the bottom bar stay in place. Only the menu text is replaced by the GUI info: the URL, the port, and the live status, plus four choices:

1. **Open in browser**: opens the GUI in your default browser.
2. **Open in PWA**: opens the GUI in app mode (a standalone window without browser chrome on desktop, or the installed PWA on mobile).
3. **Stop GUI**: stops the GUI server and returns to the main menu.
4. **Back to menu**: leaves the GUI server running and returns to the main menu.

The GUI server starts only when you open it. Before that, the status reads `stopped`. While the GUI runs, **Ctrl+C stops only the GUI server** and returns you to the main menu. If you stop the GUI from the web page, the console screen updates its status to `stopped` on its own.

## Pages

### Dashboard

Live stats (modules, wrappers, native, external tools ready), a usage chart, the most used modules, a Quick Run box, the persistent run output, and clickable history. A live clock (time and date) sits in the top bar.

The run output is never cleared when you switch pages. It is cleared only when you start another run or press Re-run. Clicking a History entry jumps straight to that run's log.

### Categories

A three panel browser. Pick a category on the left, see its modules in the middle with risk and kind badges, and see the external tools those modules use on the right with their ready status. The bottom bar shows the selected module, a target field, and a Run button.

On mobile the categories become an accordion: tap a category to expand its modules inline, tap again to collapse. All categories start collapsed except the selected one.

### All Modules

Every module in one searchable list with filters for category, risk, and kind, plus inline Run. Use this when you know the module name or want to compare modules across categories.

### Log

Every run as a row with the tool name, target, timestamp, status, duration, and findings, plus a **Detail** button. Long tool names scroll horizontally in the row and loop. Short names stay fully visible and static.

Filters cover status (All, Completed, Failed, Running), date, and free text search. Arrow keys move through the list like a normal page, and Enter opens the selected run. Auto refresh keeps the list current while runs are in flight.

### Log detail

Open a run to see the full detail: the tool name, the target, the timestamp, the duration, and the severity chips (low green, medium amber, high orange, critical red). The labels sit in the bottom right corner so long tool names can stretch freely.

Below that is the complete event timeline with millisecond timestamps, including the remediation notes on findings. Nothing is truncated: the log is the complete record of the run.

Actions: **Download Markdown**, **Download HTML**, **Re-run**, and **Copy log**. A **Back to Logs** button at the top left returns to the log list.

### Help

The built in help pages: what each page does and how the console commands map to the GUI.

### Settings

Version, workspace path, the update check toggle, Re-run doctor, and the sidebar preference.

### Stop GUI

Stops the server and returns you to the terminal. You can also stop it with Ctrl+C in the console, or by closing the terminal.

## Sidebar and search

The sidebar collapses to an icon rail so the content gets more room. The preference is remembered between visits. On narrow screens the sidebar becomes a slide in panel behind a hamburger button.

**Ctrl+K** opens a global search palette, the same idea as the `/` palette in the CLI. Type to filter across categories, modules, and commands, use the arrow keys to pick, and press Enter to jump.

## PWA install

The GUI is installable as a Progressive Web App.

- **On your phone (Brave, Chrome)**: open the GUI, open the browser menu, and choose **Add to Home screen**. Launch it from the home screen icon afterwards, like a real app: no browser top or bottom bars, and the layout follows the dynamic viewport height as the bars hide and show.
- **On desktop (Chrome, Edge)**: open the GUI and choose **Install** from the address bar or the browser menu.
- **From the console**: pick **Open in PWA** on the GUI screen, or run `canta gui --app`.

The Dashboard shows a small install hint while you run the GUI in a browser. When the GUI runs as an installed app, the hint disappears.

## Mobile

The GUI is built for phones first and desktops second. Panels stack, stat cards wrap to two columns, touch targets are 38 to 44 pixels, and nothing overflows horizontally.

To test it in Termux: install the package, run `canta gui`, and open http://127.0.0.1:7331 in the phone browser. The phone browser and the Termux server share the same `127.0.0.1`, so the address works as typed.

## Troubleshooting

- **The browser shows a JSON error instead of the GUI**: make sure you opened http://127.0.0.1:7331 exactly, and that the GUI server is running. The server only accepts connections from the same device.
- **Port 7331 is already in use**: another GUI is already running. Open http://127.0.0.1:7331 directly, or stop the old server first, or start with a different port: `canta gui --port 7332`.
- **A module run fails in the GUI**: the run log shows the exact error. The usual cause is a missing external tool. Run `canta doctor` in the terminal to see what is missing, install it, and re-run.
- **The page looks broken after an update**: hard refresh the browser (Ctrl+Shift+R on desktop) to drop the cached page.
