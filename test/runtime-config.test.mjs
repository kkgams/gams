import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"

const source = await readFile(new URL("../cmd/app/src/core/runtime.js", import.meta.url), "utf8")
const nativeSource = await readFile(new URL("../cmd/app/src/core/runtime/native.js", import.meta.url), "utf8")
let moduleId = 0

async function loadRuntime(project, handleCommand, projectProgress = []) {
  const calls = []
  globalThis.__TAURI__ = {
    core: {
      Channel: class { onmessage = () => {} },
      async invoke(command, args) {
        calls.push({ command, args })
        if (command === "runtime_project") {
          for (const event of projectProgress) args.onProgress.onmessage(event)
          return project
        }
        if (command === "runtime_call_view_ready") return
        if (handleCommand) return handleCommand(command, args)
        throw new Error(`Unexpected command: ${command}`)
      },
    },
    event: {
      async listen(name, callback) {
        calls.push({ event: name, callback })
        return () => {}
      },
    },
  }
  const nativeUrl = `data:text/javascript;base64,${Buffer.from(nativeSource + `\n// native ${moduleId++}`).toString("base64")}`
  const runtimeSource = source.replace('"./runtime/native.js"', JSON.stringify(nativeUrl))
  const module = await import(`data:text/javascript;base64,${Buffer.from(runtimeSource + `\n// test ${moduleId++}`).toString("base64")}`)
  return { runtime: module.runtime, calls }
}

test("shared runtime delegates Tauri access to the native module", () => {
  assert.doesNotMatch(source, /__TAURI__/)
  assert.match(source, /from "\.\/runtime\/native\.js"/)
})

test("ready exposes native config and modules path without a filesystem plugin", async () => {
  const config = { plugins: ["plugins/fs.comp.wasm"], ui: {} }
  const { runtime, calls } = await loadRuntime({ config, configFile: "gams.json", modulesDir: "/project/gams_modules" })
  await runtime.ready
  assert.equal(runtime.config, config)
  assert.equal(runtime.projectConfig, config)
  assert.equal(runtime.modulesDir, "/project/gams_modules")
  assert.deepEqual(calls.map(call => call.command || call.event), [
    "runtime_project", "gams-runtime-call-view", "runtime_call_view_ready",
  ])
})

test("ready exposes the shared directory selected by native bootstrap", async () => {
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/shared/units" })
  await runtime.ready
  assert.equal(runtime.modulesDir, "/shared/units")
})

test("invalid native configuration rejects readiness", async () => {
  const { runtime } = await loadRuntime({ config: [], configFile: "gams.json", modulesDir: "/shared/units" })
  await assert.rejects(runtime.ready, /config must be an object/)
})

test("runtime downloads bytes with progress and loads a typed-array slice", async () => {
  const bytes = new Uint8Array([0, 97, 115, 109, 13, 0, 1, 0])
  const handle = { handle: "component:1", path: "/project/gams_modules/fs.wasm", imports: [], exports: [] }
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/project/gams_modules" }, (command, args) => {
    if (command === "runtime_download") {
      assert.equal(args.url, "http://127.0.0.1:8765/fs.wasm")
      assert.ok(args.onProgress instanceof globalThis.__TAURI__.core.Channel)
      args.onProgress.onmessage({ downloaded: bytes.length, total: bytes.length })
      return bytes.buffer
    }
    assert.equal(command, "runtime_load_from_bytes")
    assert.deepEqual(args.bytes, Array.from(bytes))
    assert.equal(args.path, handle.path)
    return handle
  })
  await runtime.ready
  const progress = []
  assert.deepEqual(await runtime.download("http://127.0.0.1:8765/fs.wasm", event => progress.push(event)), bytes)
  assert.equal(progress[0].downloaded, bytes.length)
  const padded = new Uint8Array([99, ...bytes, 99])
  assert.deepEqual(await runtime.loadFromBytes(padded.subarray(1, -1), handle.path), handle)
})

test("app bootstrap uses runtime config instead of reading gams.json via fs", async () => {
  const app = await readFile(new URL("../cmd/app/src/app.js", import.meta.url), "utf8")
  assert.match(app, /const config = runtime\.config/)
  assert.doesNotMatch(app, /gams_modules/)
  assert.doesNotMatch(app, /fs\/fs::read-text|JSON\.parse|setProjectConfig/)
})

test("resolution progress from Project initialization replays before readiness and supports unsubscribe", async () => {
  const first = { operationId: 1, status: "resolving", discovered: 0, completed: 0, resources: [], error: null }
  const last = { ...first, status: "ready" }
  let finishProject
  const project = new Promise(resolve => { finishProject = resolve })
  const { runtime, calls } = await loadRuntime(project, null, [first])
  const events = []
  const unsubscribe = runtime.subscribeResolutionProgress(event => events.push(event))
  assert.throws(() => runtime.config, /not loaded/)
  assert.equal(runtime.resolutionProgress, first)
  assert.deepEqual(events, [first])
  calls[0].args.onProgress.onmessage(last)
  assert.equal(runtime.resolutionProgress, last)
  assert.deepEqual(events, [first, last])
  unsubscribe()
  calls[0].args.onProgress.onmessage(last)
  finishProject({ config: {}, configFile: "gams.json", modulesDir: "/modules" })
  await runtime.ready
  assert.deepEqual(events, [first, last])
  assert.ok(calls[0].args.onProgress instanceof globalThis.__TAURI__.core.Channel)
  assert.throws(() => runtime.subscribeResolutionProgress(null), /must be a function/)
})

test("resolveFile passes native source/Channel and updates global and per-call progress", async () => {
  let progressChannel
  const events = [
    { operationId: 2, status: "resolving", discovered: 1, completed: 0, resources: [{ resource: "view.js", phase: "checking-cache", completed: 0, total: null, unit: null, cached: false }], error: null },
    { operationId: 2, status: "ready", discovered: 1, completed: 1, resources: [{ resource: "view.js", phase: "ready", completed: 1, total: 1, unit: null, cached: true }], error: null },
  ]
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, (command, args) => {
    assert.equal(command, "runtime_resolve_file")
    assert.deepEqual(args.source, { url: "https://example.com/unit.zip", entry: "views/view.js" })
    progressChannel = args.onProgress
    for (const event of events) progressChannel.onmessage(event)
    return "/modules/unit/views/view.js"
  })
  const subscribed = []
  const unsubscribe = runtime.subscribeResolutionProgress(event => subscribed.push(event))
  const local = []
  assert.equal(await runtime.resolveFile({ url: "https://example.com/unit.zip", entry: "views/view.js" }, event => local.push(event)), "/modules/unit/views/view.js")
  assert.deepEqual(subscribed, events)
  assert.deepEqual(local, events)
  assert.equal(runtime.resolutionProgress, events.at(-1))
  unsubscribe()
  progressChannel.onmessage({ phase: "checking" })
  assert.equal(subscribed.length, 2)
  for (const source of [null, [], {}, "", { url: "" }, { url: "x", entry: 3 }])
    await assert.rejects(runtime.resolveFile(source), /source/)
  await assert.rejects(runtime.resolveFile("x", null), /callback/)
  await runtime.ready
})

test("native file resolution errors propagate without client-side retry", async () => {
  let calls = 0
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, () => {
    calls++
    throw new Error("native resolution failed")
  })
  await assert.rejects(runtime.resolveFile("local.js"), /native resolution failed/)
  assert.equal(calls, 1)
  await runtime.ready
})

test("latest native resolution snapshot can be queried and replayed", async () => {
  const snapshot = { operationId: "native-1", status: "ready", discovered: 0, completed: 0, resources: [], error: null }
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, (command, args) => {
    assert.equal(command, "runtime_resolution_progress")
    assert.deepEqual(args, {})
    return snapshot
  })
  await runtime.ready
  assert.equal(await runtime.getResolutionProgress(), snapshot)
  const received = []
  runtime.subscribeResolutionProgress(event => received.push(event))()
  assert.deepEqual(received, [snapshot])
})

test("empty ZIP entry selects the root directory through the native boundary", async () => {
  const { runtime } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, (command, args) => {
    assert.equal(command, "runtime_resolve_file")
    assert.deepEqual(args.source, { url: "https://example.com/assets.zip", entry: "" })
    return "/modules/assets/content"
  })
  await runtime.ready
  assert.equal(await runtime.resolveFile({ url: "https://example.com/assets.zip", entry: "" }), "/modules/assets/content")
})

test('registered callback methods exclude inherited properties and fail after unregister',async()=>{
  const {runtime}=await loadRuntime({config:{},configFile:'gams.json',modulesDir:'/modules'});await runtime.ready;
  runtime.register({id:'view.callback',methods:{echo:(...args)=>({ok:args})}});
  assert.deepEqual(await runtime.call('view.callback.echo','café',42),{ok:['café',42]});
  await assert.rejects(runtime.call('view.callback.toString'),/does not implement/);
  await runtime.unregister('view.callback');await assert.rejects(runtime.call('view.callback.echo'),/Unknown main-thread plugin/);
});

function viewRequest(calls) {
  const { callback } = calls.find(call => call.event === "gams-runtime-call-view")
  return async function request(payload) {
    const id = `view-call:${calls.length}`
    await callback({ payload: { id, ...payload } })
    const response = calls.at(-1)
    assert.equal(response.command, "runtime_call_view_response")
    assert.equal(response.args.id, id)
    const { ok, err } = response.args
    if (err !== null) {
      assert.equal(ok, null)
      throw new Error(err)
    }
    return JSON.parse(ok)
  }
}

test("call-view bridge lists live own methods and returns JSON from async UI actions", async () => {
  const { runtime, calls } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, (command, args) => {
    if (command === "runtime_invoke") return { ok: args }
    assert.equal(command, "runtime_call_view_response")
  })
  await runtime.ready
  const request = viewRequest(calls)
  const list = () => request({ action: "list" })
  const call = (target, ...args) => request({ action: "call", target, args: JSON.stringify(args) })
  const methods = {
    async run(...args) { return runtime.invoke("example/run::execute", ...args) },
    empty() {},
    fail() { throw new Error("action failed") },
    get unsafe() { throw new Error("must not execute getters") },
    count: 42,
  }
  runtime.register({ id: "view.test.123", methods, call() { throw new Error("not a registered method") } })
  runtime.register({ id: "ui.test", methods: { ping: () => ({ err: "not ready" }) } })
  assert.deepEqual(await list(), [
    { id: "view.test.123", methods: ["run", "empty", "fail"] },
    { id: "ui.test", methods: ["ping"] },
  ])
  const args = [{ path: "test file", nested: [true, null] }, "雪\n'", 42]
  assert.deepEqual(await call("view.test.123.run", ...args), { ok: { target: "example/run::execute", args } })
  assert.equal(await call("view.test.123.empty"), null)
  await assert.rejects(call("view.test.123.fail"), /action failed/)
  for (const name of ["constructor", "toString", "missing", "unsafe", "count"]) {
    await assert.rejects(call(`view.test.123.${name}`), /does not implement/)
  }
  await runtime.unregister("view.test.123")
  await assert.rejects(call("view.test.123.run"), /Unknown main-thread plugin/)
  assert.deepEqual(await list(), [{ id: "ui.test", methods: ["ping"] }])
  // Existing browser callbacks have no action tag.
  assert.deepEqual(await request({ target: "ui.test.ping", args: "[]" }), { err: "not ready" })
})

async function controlBridge(t, enabled = true) {
  globalThis.__GAMS_NATIVE_RPC__ = enabled
  t.after(() => {
    delete globalThis.__GAMS_NATIVE_RPC__
    delete globalThis.document
    delete globalThis.getComputedStyle
  })
  const { runtime, calls } = await loadRuntime({ config: {}, configFile: "gams.json", modulesDir: "/modules" }, command => {
    assert.equal(command, "runtime_call_view_response")
  })
  await runtime.ready
  const request = viewRequest(calls)
  const layout = controlNode("ui-layout")
  globalThis.document = {
    layout, popup: null,
    querySelector(selector) {
      if (selector === "body > ui-layout") return layout
      if (selector.includes("popup-manager")) return this.popup
      return null
    },
    elementFromPoint(x) { return this.boxes[x] },
    boxes: [],
  }
  globalThis.getComputedStyle = node => ({ visibility: "visible", ...node.style })
  return {
    layout, runtime,
    list: () => request({ action: "list-controls" }),
    act: (ref, action = "click", value) => request({ action: "act-control", command: { ref, action, value } }),
  }
}

function controlNode(localName, label, parentElement) {
  const node = {
    localName, parentElement, attrs: {}, events: [], children: [], childNodes: [], isConnected: true,
    getRootNode() { return this.root || document },
    querySelectorAll() { return this.children },
    getAttribute(name) { return this.attrs[name] ?? null },
    getClientRects() { return [this.getBoundingClientRect()] },
    getBoundingClientRect() { return { x: document.boxes.push(this) - 2, y: 1, width: 2, height: 2 } },
    contains(hit) { return !this.covered && hit === this },
    matches(selector) {
      return selector.split(", ").some(part => part === localName || part === `[role="${this.attrs.role}"]` ||
        Object.entries(this.attrs).some(([key, value]) => part === `[${key}]` || part === `[${key}="${value}" i]`))
    },
    click() { this.events.push("click") },
    validity: { valid: true },
    dispatchEvent(event) { assert.ok(event.bubbles); this.events.push(event.type) },
  }
  if (label) node.attrs["aria-label"] = label
  if (parentElement) parentElement.children.push(node)
  return node
}

test("Native controls are unavailable without RPC and are not registered plugin methods", async t => {
  const { runtime, list } = await controlBridge(t, false)
  await assert.rejects(list(), /Unsupported View request/)
  await assert.rejects(runtime.call("gams/host.list-controls"), /Unknown main-thread plugin/)
})

test("control refs are single use, short lived, and scoped to the current popup", async t => {
  const { layout, list, act } = await controlBridge(t)
  const button = controlNode("button", "Run", layout)
  button.attrs["aria-pressed"] = "true"
  const [first] = await list()
  assert.equal(first.pressed, true)
  const [{ ref }] = await list()
  assert.notEqual(first.ref, ref)
  await assert.rejects(act(first.ref), /Invalid or expired/)
  await assert.rejects(act(ref, "set", "x"), /Expected control action/)
  document.popup = controlNode("view-popup")
  await assert.rejects(act(ref), /Stale/)
  const close = controlNode("button", "Close popup")
  close.root = document.popup.shadowRoot = {
    host: document.popup, querySelectorAll: () => [close], elementFromPoint: () => close,
  }
  const popup = await list()
  assert.equal(popup.length, 1)
  assert.equal(popup[0].popup, true)
  assert.deepEqual(await act(popup[0].ref), { dispatched: true })
  assert.deepEqual(close.events, ["click"])
  await assert.rejects(act(popup[0].ref), /Invalid or expired/)
  document.popup.isClosing = true
  assert.deepEqual(await list(), [])
  document.popup = null
  const [last] = await list()
  t.mock.method(performance, "now", () => Number.MAX_SAFE_INTEGER)
  await assert.rejects(act(last.ref), /Invalid or expired/)
  assert.deepEqual(button.events, [])
})

test("control discovery excludes sensitive and hidden fields; stale, inert and disabled controls cannot act", async t => {
  const { layout, list, act } = await controlBridge(t)
  for (const type of ["password", "file", "hidden", "text"]) {
    const node = controlNode("input", type === "text" ? "API key" : "Private", layout)
    node.type = type
    Object.defineProperty(node, "value", { get() { throw new Error("must not read field") } })
  }
  controlNode("button", "Hidden", layout).attrs.hidden = ""
  controlNode("button", "Restricted", layout).attrs["data-sensitive"] = ""
  controlNode("button", "Invisible", layout).style = { opacity: "0" }
  controlNode("button", "Covered", layout).covered = true
  controlNode("textarea", null, layout).childNodes.push({ nodeType: 3, nodeValue: "not a label" })
  const button = controlNode("button", "Edit", layout)
  const unavailable = controlNode("button", "Delete", layout)
  unavailable.attrs["aria-disabled"] = "true"
  const controls = await list()
  assert.deepEqual(controls.map(c => [c.label, c.disabled]), [["Edit", false], ["Delete", true]])
  await assert.rejects(act(controls[1].ref), /unavailable/)
  for (const change of [() => { layout.attrs.inert = "" }, () => { button.attrs.disabled = "" },
    () => { button.attrs["aria-label"] = "Replace" }, () => { button.isConnected = false }]) {
    const [{ ref }] = await list()
    change()
    await assert.rejects(act(ref), /Stale/)
    delete layout.attrs.inert
    delete button.attrs.disabled
  }
  assert.deepEqual(button.events, [])
  assert.deepEqual(unavailable.events, [])
})

test("set validates option membership and field constraints, then dispatches input and change", async t => {
  const { layout, list, act } = await controlBridge(t)
  const select = controlNode("select", null, layout)
  select.name = "view"
  select.options = ["first", "second", "disabled", "hidden"].map(value => {
    const option = controlNode("option", null, select)
    if (["disabled", "hidden"].includes(value)) option.attrs[value] = ""
    return Object.assign(option, { label: value.toUpperCase(), value, selected: value === "first" })
  })
  Object.defineProperty(select, "value", {
    get() { return this.options.find(option => option.selected).value },
    set(value) { for (const option of this.options) option.selected = option.value === value },
  })
  const input = controlNode("input", null, layout)
  const label = controlNode("label")
  label.childNodes.push({ nodeType: 3, nodeValue: "Width" })
  Object.assign(input, { labels: [label], type: "number", value: "2" })
  const [picker, field] = await list()
  assert.equal(field.label, "Width")
  assert.equal(field.value, "2")
  assert.equal(picker.label, "view")
  assert.equal(picker.value, "first")
  assert.deepEqual(picker.options.map(o => [o.label, o.disabled]), [["FIRST", false], ["SECOND", false], ["DISABLED", true]])
  for (const value of ["disabled", "hidden", "absent"]) {
    const [control] = await list()
    await assert.rejects(act(control.ref, "set", value), /enabled option/)
  }
  assert.deepEqual(select.events, [])
  const [choice, edit] = await list()
  await act(choice.ref, "set", "second")
  assert.deepEqual(select.events, ["input", "change"])
  input.validity.valid = false
  await assert.rejects(act(edit.ref, "set", "-1"), /Invalid control value/)
  assert.equal(input.value, "2")
  assert.deepEqual(input.events, [])
  input.validity.valid = true
  const [, next] = await list()
  await act(next.ref, "set", "3")
  assert.equal(input.value, "3")
  assert.deepEqual(input.events, ["input", "change"])
  const [, changed] = await list()
  input.type = "password"
  await assert.rejects(act(changed.ref, "set", "4"), /Stale/)
  input.type = "number"
  input.readOnly = true
  const [, locked] = await list()
  await assert.rejects(act(locked.ref, "set", "4"), /unavailable/)
  input.readOnly = false
  input.dispatchEvent = event => {
    input.events.push(event.type)
    input.isConnected = false
  }
  const [, replaced] = await list()
  await assert.rejects(act(replaced.ref, "set", "4"), /change not dispatched/)
  assert.deepEqual(input.events, ["input", "change", "input"])
})

function selectableRow(parent, selected, ...values) {
  const row = controlNode("tr", null, parent)
  row.attrs = { tabindex: selected ? "0" : "-1", "aria-selected": String(selected) }
  row.cells = row.children
  for (const nodeValue of values) controlNode("td", null, row).childNodes.push({ nodeType: 3, nodeValue })
  return row
}

test("Native RPC treats only focusable selectable rows as click targets and rechecks their labels and state", async t => {
  const { layout, list, act } = await controlBridge(t)
  delete selectableRow(layout, false, "Static").attrs.tabindex
  delete selectableRow(layout, false, "Header").attrs["aria-selected"]
  const first = selectableRow(layout, true, "1", "Setup")
  first.attrs["aria-disabled"] = "true"
  const second = selectableRow(layout, false, "2", "Update")
  const controls = await list()
  assert.deepEqual(controls.map(c => [c.role, c.label, c.selected, c.action]), [
    ["row", "1 Setup", true, "click"], ["row", "2 Update", false, "click"],
  ])
  await assert.rejects(act(controls[0].ref), /unavailable/)
  await assert.rejects(act(controls[1].ref, "set", "x"), /Expected control action 'click'/)
  await act(controls[1].ref)
  assert.deepEqual(second.events, ["click"])
  const [, changed] = await list()
  second.cells[1].childNodes[0].nodeValue = "Other"
  await assert.rejects(act(changed.ref), /Stale/)
  const [, staticRow] = await list()
  delete second.attrs.tabindex
  await assert.rejects(act(staticRow.ref), /Stale/)
  assert.deepEqual(second.events, ["click"])
})

test("popup row labels omit icons, hidden or sensitive cells, and nested controls", async t => {
  const { layout, list, act } = await controlBridge(t)
  selectableRow(layout, false, "Background")
  document.popup = controlNode("view-popup")
  const row = selectableRow(document.popup, false, "  assets  ", "Folder", "hidden", "restricted", "masked", "covered")
  row.attrs.tabindex = "0"
  const [name, type, hidden, restricted, masked, covered] = row.cells
  const icon = controlNode("i")
  icon.nodeType = 1
  icon.childNodes.push({ nodeType: 3, nodeValue: "folder_open" })
  name.childNodes.unshift({ nodeType: 3, nodeValue: "\u00a0\u00a0" }, icon)
  const field = controlNode("textarea")
  field.nodeType = 1
  field.childNodes.push({ nodeType: 3, nodeValue: "field content" })
  type.childNodes.push(field)
  hidden.attrs["aria-hidden"] = "true"
  restricted.attrs["data-sensitive"] = ""
  masked.style = { webkitTextSecurity: "disc" }
  covered.covered = true
  selectableRow(document.popup, true, "").attrs["aria-label"] = "no visible cell text"
  const controls = await list()
  assert.deepEqual(controls.map(c => [c.label, c.popup]), [["assets Folder", true]])
  await act(controls[0].ref)
  assert.deepEqual(row.events, ["click"])
})
