---
title: RPC
status: reference
---

# RPC

Use an external tool or agent to make calls to a GAMS workspace. RPC is a
connection option, not another runtime.

## Choose access

| Workspace | How to connect |
| --- | --- |
| [[runtime-native|Native]] | Start with `--rpc` or `GAMS_RPC=json`, then connect to its local socket or named pipe. No authentication or approval dialog. |
| [[runtime-web-server|WebServer]] | Connect through the server's existing address and authorize access. No RPC enable flag is needed. |
| [[runtime-terminal|REPL]] | Send requests through stdin and read responses from stdout. No RPC enable flag is needed. |

For remote access, use WebServer.

## Native local connection

Start `gams --runtime native --rpc` from your Project. Find that GAMS process's
PID using Activity Monitor, Task Manager or your shell's process tools.
The endpoint is also printed to stderr when stderr is attached.

| Platform | Endpoint for PID `12345` |
| --- | --- |
| macOS / Linux | `/tmp/gams-rpc-12345/rpc.sock` |
| Windows | `\\.\pipe\gams-rpc-12345` |

Use the PID of the running GAMS executable, not a launcher or parent shell.
Multiple GAMS processes have separate endpoints. Access is disabled unless
`--rpc` or `GAMS_RPC=json` is set. No TCP/HTTP port is opened; Windows pipes reject
remote clients. Unix endpoints have an owner-only directory and socket.

There is no authentication. Any process permitted by the operating system to
access the endpoint can invoke Host, loaded WASM and registered UI operations,
inspect and operate visible controls, execute shell commands and edit the open
Project. Do not enable access for a workspace you do not want local tools to
control.

### macOS / Linux example

Replace `12345` with your GAMS PID:

```python
import socket

with socket.socket(socket.AF_UNIX) as connection:
    connection.connect("/tmp/gams-rpc-12345/rpc.sock")
    with connection.makefile("rw", encoding="utf-8", newline="\n") as stream:
        stream.write("gams/host::help\n")
        stream.flush()
        print(stream.readline())
```

### Windows PowerShell example

```powershell
$pipe = [System.IO.Pipes.NamedPipeClientStream]::new(
    ".", "gams-rpc-12345", [System.IO.Pipes.PipeDirection]::InOut)
$pipe.Connect(5000)
$writer = [System.IO.StreamWriter]::new(
    $pipe, [System.Text.UTF8Encoding]::new($false), 1024, $true)
$writer.AutoFlush = $true
$reader = [System.IO.StreamReader]::new($pipe)
try {
    $writer.WriteLine("gams/host::help")
    $reader.ReadLine()
} finally {
    $writer.Dispose()
    $reader.Dispose()
    $pipe.Dispose()
}
```

`--rpc` and `--rpc=json` select compact JSON responses. `--rpc=human` enables the
same endpoint with readable responses; `--rpc=false` disables access.
`GAMS_RPC` accepts the same values; legacy `true` means `json`. No flag/environment
setting means no RPC endpoint. `--format` / `GAMS_FORMAT` applies only to REPL.

For example, use a native terminal client with human output on macOS:

```sh
# Start GAMS from the Project directory:
gams --runtime native --rpc=human
# In another terminal, replace 12345 with its PID:
nc -U /tmp/gams-rpc-12345/rpc.sock
```

In JSON mode, each nonblank request occupies one line and returns one compact JSON
response: `{"ok": ...}` or `{"error":{"message":"..."}}`. The Python/PowerShell
examples above expect this format. Human mode starts responses with `OK` or
`ERROR`, formats the value/message as indented JSON, and ends each response with
`--- end ---` on its own line. String newlines are escaped, making the end marker
unambiguous. Use a terminal client or read through that marker for human mode,
not a single-line JSON reader. Invalid calls do not close the
connection. Continue on the same connection or reconnect to use the same loaded
plugins and resource references. Closing a connection does not close GAMS.

Normal GAMS shutdown removes the Unix endpoint. After a crash, a Unix endpoint
may remain; remove its socket and empty directory only after confirming that
its GAMS process is no longer running. GAMS refuses to overwrite existing paths.

## Call a live View

On the Native local connection, send one request per line:

```text
gams/host::list-views
```

The result lists live registrations, for example
`{"ok":[{"id":"view.example.abc","methods":["ping","open"]}]}`. Use an exact ID
from your window, append a dot and a listed method, then supply a JSON array
of positional arguments. Use `[]` for none. For example, if the method accepts
one path string:

```text
gams/host::call-view view.example.abc.ping []
gams/host::call-view view.example.abc.open ["assets"]
```

The same syntax works for UI Services and custom View methods. Each Unit
defines its own argument and result shapes. Only registered methods are
available, not arbitrary controls. Some standard View methods are no-ops.
Use JSON-compatible values; a method that returns nothing yields `null`.
The outer `ok` contains the method result unchanged, including any inner
`ok` or `err`. Unknown targets and thrown exceptions give an RPC error.

List again after startup or reopening a View: registrations change and old
IDs expire. The Host waits up to 30 seconds for a reply. A timeout does not
cancel the action; check its effects before retrying. These commands require a
running Native window, not a headless REPL.

## Use a visible control

When no registered method fits, ask the Native window for its current controls:

```text
gams/host::list-controls
```

Each entry in the `ok` array includes an opaque `ref`, `role`, `label`, `action`
and `disabled` state. Look for `view` (registered ID), `popup`, `value`, `checked`,
`selected`, `pressed`, `expanded`, `readOnly` or `options` where applicable.
While a popup or menu is active, only its controls are available. An empty list
can indicate a transition; wait for the interface to settle and list again.

Use the listed action and replace the example refs with fresh ones:

```text
gams/host::act-control {"ref":"button-ref","action":"click"}
gams/host::act-control {"ref":"picker-ref","action":"set","value":"view-example"}
gams/host::act-control {"ref":"width-ref","action":"set","value":"24"}
```

- `click` activates a button, tab, checkbox, radio, interactive table header,
  selectable row or grid cell. Check the current state before toggling.
  Focusable rows with selection state appear as `role: "row"` with `selected`
  and a label made from visible plain cell text. A single click can select a
  file or expand a folder; use a separate confirmation button when required.
  List again after the rows change.
- `set` sends `input` then `change` for a text, search, numeric, range, multiline
  or single-select field. Use a **string**, even for numbers. For a View picker
  or other select, copy a unique enabled `options[].value`, not its label.
  Field constraints apply. Disabled and read-only controls cannot be edited.
- Refs are single use, expire after 30 seconds and are replaced by the next
  `list-controls` from **any** client of this window. List again after a redraw,
  scope change or error. Stale refs do not retarget replacements.
- `{"ok":{"dispatched":true}}` confirms event dispatch only. A handler can reject
  an edit, change the interface or start asynchronous work. If the field becomes
  unavailable during `input`, `change` is not sent. Check the result before retrying.

Only named controls visible at their center are considered. Password, file,
hidden, masked and sensitive-marked fields are excluded. Ordinary text fields
can expose their contents: use RPC only with trusted Projects and clients.
These calls do not accept selectors, scripts, coordinates, OS input or custom
canvas gestures. They cannot supply a trusted user gesture or operate native
file dialogs.

## Make calls

1. Connect using the access method above.
2. Choose an available operation and send its arguments.
3. Read the result or error before continuing.

Use the [[runtime-terminal#make-a-call|call protocol]] to request operations:

```text
fs/fs::read-text README.md
```

| Task | What to do |
| --- | --- |
| Work with files | Use paths available to the connected workspace. |
| Control a View | Choose the intended window or browser tab, then the View or group of Views. |
| Run several dependent calls | Keep using the same workspace and reuse returned values. |

Use your own script or agent for loops, transformations and other advanced tasks.

Disconnecting from Native or WebServer leaves the workspace open. For REPL,
keep stdin open while sending calls; closing the input ends terminal execution.

See [[runtime|Runtime options]].
