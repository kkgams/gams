---
title: Native
status: reference
---

# Native

Edit a Project on your computer using its configured Views and tools.

## Open a Project

From the directory containing your `gams.json`, run:

```sh
gams --runtime native
```

You can also set `GAMS_RUNTIME=native` and run `gams`. Use the
[[runtime#arguments-and-environment|shared arguments and environment variables]] to choose a Project,
config file, Unit storage directory or plugin cache.

| Task | What to do |
| --- | --- |
| Edit content | Open the appropriate View and use its tools. |
| Apply an action to a selection | Choose the View containing that selection. |
| Work across Views | Choose a group, or explicitly select all Views you want to affect. |
| Automate editing | Connect your terminal or agent to the open workspace through [[runtime-rpc|RPC]]. |

## Arguments and environment

Use the [[runtime#arguments-and-environment|shared runtime options]] plus:

| Argument | Environment variable | Values / default | Description |
| --- | --- | --- | --- |
| `--devtools` | `GAMS_DEVTOOLS` | `true`, `false`; default: `false`. The bare flag means `true`. | Enable the Native window's developer tools to inspect and debug the interface. |
| `--rpc` | `GAMS_RPC` | `json`, `human`, `false`; default: `false`. The bare flag means `json`; `true` is a compatibility alias for `json`. | Enable local socket/pipe calls and choose their response format. |

These commands both enable developer tools:

```sh
gams --runtime native --devtools
GAMS_RUNTIME=native GAMS_DEVTOOLS=true gams
```

Use `--devtools=false` to disable them even when `GAMS_DEVTOOLS=true` is set.
This option is available only in Native.

## Custom title bar (macOS)

GAMS uses the themeable title bar by default on macOS. To restore native window
decorations, launch with `gams --custom-titlebar=false`, or run
`GAMS_CUSTOM_TITLEBAR=false make open` from the Host source checkout. The native
application menu is unchanged, and Windows and Linux still use native decorations.

The Project theme can style `#gams-titlebar` and its
`[data-window-action="minimize"]`, `[data-window-action="maximize"]`, and
`[data-window-action="close"]` buttons. `--gams-titlebar-height` sets the
minimum height (32 CSS px by default). GAMS sizes the workspace using the
bar's rendered height, including padding and borders. Keep the drag area and
all three buttons visible and usable.

```css
@layer theme {
    #gams-titlebar {
        --gams-titlebar-height: 48px;
        background: var(--surface);
        border-block-end: 2px solid var(--accent);
    }
}
```

## Use external tools

Enable local connections when starting Native:

```sh
gams --runtime native --rpc
GAMS_RUNTIME=native GAMS_RPC=json gams
```

Use `--rpc=human` for readable responses, or `--rpc=json` for compact JSON.
Use `--rpc=false` to disable access even when `GAMS_RPC` enables it.
RPC access is off by default and accepts only local connections. There is no
password, token or approval dialog. Any process with OS permission to access the
endpoint can invoke operations, including file changes and shell commands. Enable
it only when you trust those processes. For remote access, use
[[runtime-web-server|WebServer]].

1. Connect your tool using the [[runtime-rpc#native-local-connection|Native endpoint]].
2. Inspect its available tools, Views and selections.
3. Choose the action, supply its arguments and confirm the intended Views.
4. Run it and check the result. Follow progress and notifications in the workspace.

Disconnecting a terminal or agent leaves your desktop workspace open.

## Concurrent plugin calls

Independent plugin groups can run at the same time. Plugins linked by direct
component imports run in the same group and share its execution order. A tool
waiting for a View reply cannot be called again through that same group; the
Host rejects the recursive call rather than waiting. Reply to View callbacks
within 30 seconds. A timed-out reply does not undo operations that already ran.

Wait for in-flight calls before loading or reloading plugins. If a new plugin
links two already loaded groups, reload them together. Reloading invalidates
existing plugin resource references.

See [[runtime|runtime modes]], [[host-runtime|Project configuration]] and
[[runtime-terminal|terminal access]].
