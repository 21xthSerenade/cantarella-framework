# Cantarella Framework Wiki

Welcome to the Cantarella Framework wiki. Cantarella is a modular security framework with an interactive terminal console and a local web GUI that share one engine. It ships 186 modules across 22 categories: 127 wrappers around mature external tools and 59 native modules written for Cantarella.

> **One framework, many branches.**
>
> *Satu framework, banyak cabang. Elegan di luar, berbahaya di dalam.*

## Start here

- [Getting Started](Getting-Started.md): install Cantarella, run your first module, and understand where results go.
- [CLI Guide](CLI-Guide.md): the interactive console, the prompt, the command palette, and every direct command.
- [GUI Guide](GUI-Guide.md): the local web GUI, its pages, the PWA install, and mobile use.
- [Modules](Modules.md): all 22 categories, wrappers versus native modules, and third party modules.
- [Writing Modules](Writing-Modules.md): the module contract and how to build your own module.
- [FAQ](FAQ.md): the questions everyone asks first.

## Quick facts

- **Version**: 1.22.2
- **Modules**: 186 (127 wrappers, 59 native)
- **Categories**: 22
- **License**: Apache 2.0
- **Requires**: Node.js 22 or newer
- **Install**: `npm install -g cantarella-framework`
- **Console**: `canta`
- **GUI**: `canta gui`, then open http://127.0.0.1:7331
- **Author**: [21xthSerenade](https://github.com/21xthSerenade)

## Main docs

The wiki is the friendly guide. The reference docs live in the repo under `docs/`:

- [Installation](../docs/installation.md)
- [Module contract](../docs/module-contract.md)
- [Writing modules](../docs/writing-modules.md)
- [Module ecosystem](../docs/module-ecosystem.md)
- [Security model](../docs/security-model.md)
- [Releasing](../docs/releasing.md) (maintainers)

## A note on safety

Cantarella is a workbench, not a weapon. Use it only on systems you own or are authorized to test. Every category and module carries a risk label so you know what it can do before you run it. The GUI binds to `127.0.0.1` only and has no login, so never expose it publicly.
