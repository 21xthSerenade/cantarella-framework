# Security Model

Cantarella runs modules as local child processes. A module receives one JSON run request on stdin and emits JSON Lines events on stdout. Modules are code: only install modules you trust, and verify installed checksums with `canta modules verify`.

External tools are detected on the user's system and are never bundled or updated by Cantarella. Internal tools update through the Update Tools flow; the core updates only when the core itself changes.

The GUI is local-only: it binds to `127.0.0.1` and rejects non-local Host headers, cross-origin requests, and non-JSON run requests, so a website the user visits cannot trigger module runs through the browser. Do not expose or deploy the GUI publicly.

Risk labels and banners are informative. They tell the user what a category or module can do without adding blocking steps.

Use Cantarella only on systems you own or are authorized to test. Keep run results and raw evidence private; they can contain sensitive target data.
