# CLI Guide

The `canta` command is the heart of Cantarella. It works two ways: as an interactive console and as a set of direct commands you can use in scripts.

## Interactive console

Run `canta` with no arguments. The console opens with a banner, an info block, and the main menu.

### The main menu

The menu lists all 22 module categories, then Help, Update, Settings, GUI, and Exit.

Navigation:

- **Arrow keys**: up and down always work. In two column grid mode, left and right move across columns too.
- **`j` and `k`**: move down and up, the same as the arrow keys.
- **Number keys**: jump straight to an item by its number.
- **Enter**: select the highlighted item.
- **Esc**: go back one level.
- **Ctrl+C** on the main menu: shows the GoodBye screen and exits the console.

The menu adapts to your terminal. On a wide terminal it shows a two column grid with full arrow key navigation. On a narrow terminal (for example Termux in portrait) it switches to a scrollable single column with a "more below" indicator, and left and right arrows are disabled automatically. Resizing the terminal re-renders the menu live and keeps your selection.

### The header

The top of the console shows the banner and an info block: the version, the author, the module totals with the wrappers and native split, the external tools readiness from the latest doctor check, the workspace, and the update status. The banner and header appear only on the main menu. They are served from a cache that refreshes when the module set changes or when you run `canta doctor`. The update check always runs in the background and never blocks startup or module runs.

### The `canta >` prompt

The prompt at the bottom of the console is a real command line. Type a command and press Enter. Press Esc at the prompt to go back to menu navigation.

| Command | What it does |
| --- | --- |
| `help` | Show the help screen |
| `doctor` | Check the local setup and external tools |
| `modules list` | List installed modules |
| `run <module> <target>` | Run a module on a target |
| `update core` | Update Cantarella itself from npm |
| `gui` | Open the GUI info screen |
| `settings` | Show workspace, cache, and version info |
| `exit` / `quit` | Leave the console |

Examples:

```text
run recon/subdomain-finder example.com
run web/nuclei https://example.com
doctor
gui
exit
```

Unknown commands print a short message instead of failing.

### The `/` command palette

Press `/` anywhere in the console to open the command palette. It is a filterable list of all 22 categories, all 186 modules (each with its name, one line description, and risk), and the built in commands (help, doctor, update, settings, exit, gui, modules list). Type to filter, use the arrow keys to pick, press Enter to jump, and press Esc to close.

### The GUI screen

Picking **GUI** from the menu, or typing `gui` at the prompt, opens the GUI info screen. The banner, the info block, and the bottom bar stay in place. Only the menu text is replaced by the GUI info: the URL, the port, and the live status, plus four choices:

1. **Open in browser**: opens the GUI in your default browser.
2. **Open in PWA**: opens the GUI in app mode (a standalone window without browser chrome on desktop, or the installed PWA on mobile).
3. **Stop GUI**: stops the GUI server and returns to the main menu.
4. **Back to menu**: leaves the GUI server running and returns to the main menu.

The GUI server starts only when you open it. Before that, the status reads `stopped`. While the GUI runs, **Ctrl+C stops only the GUI server** and returns you to the main menu; the console keeps running. If you stop the GUI from the web page instead, the console screen updates its status to `stopped` on its own. Quitting the console stops a still running GUI server.

### Doctor

`canta doctor` (or `doctor` at the prompt) checks the Node.js version, the workspace and cache directories, and every external tool declared by the wrapper modules. It reports how many of the 127 tools are ready and which are missing. Missing tools are normal. Install them through your system package manager, never through Cantarella.

## Direct commands

Every console action also exists as a direct command, so you can use Cantarella in scripts:

```bash
canta --version
canta help
canta modules list
canta modules info <id>
canta modules install <path>
canta modules install npm:<package>
canta modules verify [id]
canta modules create <id>
canta install [tool...]
canta install --category <category>
canta install --all
canta run <id> --target <target>
canta doctor
canta history
canta report [--format html] [--template pentest]
canta correlate
canta diff [older] [newer]
canta update tools
canta update core [--check]
canta gui [--port 7331] [--app]
```

### Modules

```bash
canta modules list
canta modules info web/nuclei
canta modules install ./path/to/module
canta modules install npm:some-cantarella-module
canta modules verify
canta modules verify recon/my-module
canta modules create recon/my-module --template python
```

### Install tools

`canta install` installs the external tools the wrapper modules need. `canta pkg` is the same command under a shorter name. You can also open the same picker from the main menu item **Install tools**. Every tool shows its exact install source before anything runs (for example `nuclei <- Go`, `nmap <- brew`), and every command is shown and confirmed first. Nothing is installed silently, and privileged steps are never run without explicit confirmation.

```bash
canta install                  # open the interactive picker
canta install nuclei httpx     # install tools by command name
canta install --category recon # install the tools of one category
canta install --all            # install all missing tools (can be large)
canta pkg nuclei               # same as canta install
```

Installs work on Linux, macOS, and Termux. On Windows, Cantarella installs inside WSL only: if WSL is missing it guides you to install WSL with Kali or Ubuntu first, and the install then runs inside WSL exactly like Linux. Tools that need real hardware (wifi tools), a GPU, a commercial license, or an API key say so in the picker before you install them. Wifi tools do not work in WSL, in a virtual machine, or in Termux, because they need direct access to a wifi adapter. Tools installed by `canta` are recorded in the workspace, so `canta update tools` knows what to update, and GitHub release binaries are verified against their published checksums where the project publishes them.

### Runs, history, and reports

```bash
canta run recon/subdomain-finder --target example.com
canta run network/nmap --target 127.0.0.1
canta history
canta report
canta report --format html
canta report --template pentest
canta correlate
canta diff <older-run> <newer-run>
```

`canta report` writes the report for the latest run. `canta correlate` merges run results into a target map. `canta diff` compares two runs and shows what changed between them. Report formats cover Markdown, HTML, CSV, DOCX, PDF, and SARIF.

### Update

```bash
canta update tools
canta update core
canta update core --check
```

`update tools` updates the tools installed by `canta install` through their recorded install source. `canta update tools --all` updates every detected tool that has a recipe. `update core` updates Cantarella itself from npm. `--check` only checks whether an update exists.

## Tips

- Use the palette (`/`) instead of scrolling when you know the module name.
- Use `canta run` directly when you want one result fast without opening the console.
- Run `canta doctor` after installing a new external tool to refresh the readiness count in the header.
- Results live under `.cantarella/runs/`. The raw output beside each result is your evidence. Keep it private.
