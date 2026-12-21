export const invokeCommand = globalThis.__TAURI__.core.invoke
const nativeRPC = globalThis.__GAMS_NATIVE_RPC__ === true

export async function listenEvent(event, callback) {
  if (!globalThis.__TAURI__?.event?.listen) {
    throw new Error(
      "Tauri event API is unavailable; cmd/app requires app.withGlobalTauri = true",
    )
  }

  const listen = globalThis.__TAURI__.event.listen
  if (!nativeRPC || event !== "gams-runtime-call-view") return await listen(event, callback)

  // Keep the control surface private to the Native listener, not Runtime.call or Web.
  const controls = new ControlSnapshot()
  return await listen(event, message => {
    const payload = message.payload
    if (payload?.action === "list-controls") return callback(message, () => controls.list())
    if (payload?.action === "act-control") return callback(message, () => controls.act(payload.command))
    return callback(message)
  })
}

export function createProgressChannel(onProgress) {
  const channel = new globalThis.__TAURI__.core.Channel()
  channel.onmessage = onProgress
  return channel
}

function activeScope() {
  // A closing popup still blocks the workspace until it has been removed.
  const popup = document.querySelector("body > popup-manager > view-popup:last-of-type")
  if (popup?.isClosing) return null
  const menu = document.querySelector('body > tooltip-manager > view-tooltip:last-of-type:is([data-tooltip-type="context-menu"], [data-tooltip-type="autocomplete"])')
  const scope = menu || popup || document.querySelector("body > ui-layout")
  const modal = document.querySelector('dialog:modal, [aria-modal="true"]:not([hidden])')
  if (modal) return scope && scope.contains(modal) ? modal : null
  return scope
}

function* controlsWithin(root) {
  if (root.shadowRoot) yield* controlsWithin(root.shadowRoot)
  for (const element of root.querySelectorAll("*")) {
    if (element.matches('button, input, textarea, select, tr, th[role="button"], td[role="gridcell"][aria-selected]'))
      yield element
    if (element.shadowRoot) yield* controlsWithin(element.shadowRoot)
  }
}

function* ancestors(element) {
  for (let node = element; node; node = node.assignedSlot || node.parentElement || node.getRootNode().host)
    yield node
}

function hidden(element) {
  if (element.matches('[hidden], [inert], [aria-hidden="true" i], [data-sensitive], [contenteditable="true"]')) return true
  const style = getComputedStyle(element)
  return style.display === "none" || style.visibility !== "visible" || style.opacity === "0" || style.contentVisibility === "hidden"
}

function disabled(element) {
  return element.matches(':disabled, [disabled], [aria-disabled="true" i]')
}

// Read label text only, never a containing form's fields, markup or icon ligatures.
function labelText(element) {
  if (!element || element.matches("input, textarea, select, option, script, style, i")) return ""
  if (!element.getClientRects().length || Array.from(ancestors(element)).some(hidden)) return ""
  return Array.from(element.childNodes, node => {
    if (node.nodeType === 3) return node.nodeValue
    if (node.nodeType === 1 && node.matches("span, strong, em, b")) return labelText(node)
    return ""
  }).join(" ").replace(/\s+/g, " ").trim()
}

// Rows name themselves only through direct text, not nested controls or icons.
function rowCellLabel(cell) {
  if (cell.localName !== "td" || cell.isContentEditable || hidden(cell) || sensitive(cell) || !visibleAtCenter(cell)) return ""
  return Array.from(cell.childNodes, node => node.nodeType === 3 ? node.nodeValue : "").join("").replace(/\s+/g, " ").trim()
}

function controlLabel(element) {
  if (element.localName === "tr") return Array.from(element.cells, rowCellLabel).filter(Boolean).join(" ")
  const ids = element.getAttribute("aria-labelledby")
  const names = ids && ids.split(/\s+/).map(id => labelText(element.getRootNode().getElementById(id))).join(" ").trim()
  return (names || element.getAttribute("aria-label") || Array.from(element.labels || [], labelText).join(" ").trim()
    || labelText(element) || element.title || element.placeholder || element.name || "").trim()
}

function controlRole(element) {
  switch (element.localName) {
    case "button": return element.matches('[role="tab"], [role="menuitem"]') ? element.getAttribute("role") : "button"
    case "tr":
      return element.getAttribute("tabindex") !== null && ["true", "false"].includes(element.getAttribute("aria-selected"))
        ? "row" : null
    case "th": return element.matches('[role="button"]') ? "button" : null
    case "td": return element.matches('[role="gridcell"][aria-selected]') ? "gridcell" : null
    case "select": return element.multiple ? null : element.size > 1 ? "listbox" : "combobox"
    case "textarea": return "textbox"
    case "input":
      switch (element.type) {
        case "text": return "textbox"
        case "search": return "searchbox"
        case "number": return "spinbutton"
        case "range": return "slider"
        case "checkbox": case "radio": return element.type
      }
  }
  return null
}

function visibleAtCenter(element) {
  // A rendered box alone can still be clipped, covered or outside its scrollport.
  const { x, y, width, height } = element.getBoundingClientRect()
  return width > 0 && height > 0 && element.contains(element.getRootNode().elementFromPoint(x + width / 2, y + height / 2))
}

function sensitive(element, label) {
  const hints = [label, element.getAttribute("aria-label"), element.id, element.name, element.placeholder, element.title, element.getAttribute("data-field")]
  const pattern = /passw(?:or)?d|passcode|passphrase|secret|token|api[ _-]?key|private[ _-]?key|credit[ _-]?card|credential|\b(?:otp|pin|cvv)\b/i
  if (hints.some(hint => pattern.test(hint))) return true
  if (element.autocomplete && element.autocomplete !== "off") return true
  const masking = getComputedStyle(element).webkitTextSecurity
  return masking && masking !== "none"
}

function describeControl(element, scope) {
  const role = controlRole(element)
  if (!role || !element.isConnected || element.isContentEditable) return null
  const path = Array.from(ancestors(element))
  if (!path.includes(scope) || path.some(hidden)) return null
  if (!visibleAtCenter(element)) return null
  const label = controlLabel(element)
  if (!label || sensitive(element, label)) return null

  const action = ["button", "tab", "menuitem", "row", "gridcell", "checkbox", "radio"].includes(role) ? "click" : "set"
  const state = { role, label, action, disabled: path.some(disabled) }
  const view = path.find(node => typeof node.pluginId === "string" && node.pluginId)
  if (view) state.view = view.pluginId
  if (scope.localName === "view-popup") state.popup = true
  for (const key of ["selected", "pressed", "expanded"]) {
    const attr = element.getAttribute(`aria-${key}`)
    if (attr !== null) state[key] = attr === "true"
  }
  if (role === "checkbox" || role === "radio") state.checked = element.checked
  if (action === "set") {
    state.readOnly = !!element.readOnly || path.some(node => node.matches('[aria-readonly="true" i]'))
    if (element.localName === "select") {
      state.options = []
      for (const option of element.options) {
        const group = option.parentElement
        if (hidden(option) || hidden(group)) continue
        state.options.push({ label: option.label, value: option.value, disabled: disabled(option) || disabled(group) })
        if (option.selected) state.value = option.value
      }
    } else {
      state.value = element.value
    }
  }
  return state
}

function setControlValue(element, state, value) {
  if (typeof value !== "string") throw new Error("Control value must be a string")
  if (state.options) {
    const choice = state.options.find(option => option.value === value)
    if (!choice || choice.disabled || Array.from(element.options).filter(option => option.value === value).length !== 1)
      throw new Error("Expected a unique enabled option value")
  }
  const previous = element.value
  const index = element.selectedIndex
  element.value = value
  // Programmatic assignment can silently sanitize input and skips length checks.
  if (element.value !== value || !element.validity.valid || (element.maxLength >= 0 && value.length > element.maxLength)
      || (value && element.minLength >= 0 && value.length < element.minLength)) {
    if (state.options) element.selectedIndex = index
    else element.value = previous
    throw new Error("Invalid control value")
  }
  element.dispatchEvent(new Event("input", { bubbles: true, composed: true }))
  const current = describeControl(element, activeScope())
  if (!current || current.disabled || current.readOnly || !element.validity.valid || current.role !== state.role
      || current.label !== state.label || current.value !== value)
    throw new Error("Control changed after input; change not dispatched")
  element.dispatchEvent(new Event("change", { bubbles: true }))
}

class ControlSnapshot {
  #refs = new Map()
  #expires = 0
  #scope = null

  list() {
    this.#refs.clear()
    const scope = activeScope()
    this.#scope = scope && new WeakRef(scope)
    const controls = []
    if (scope) {
      for (const element of controlsWithin(scope)) {
        const state = describeControl(element, scope)
        if (!state) continue
        const ref = crypto.randomUUID()
        this.#refs.set(ref, { element: new WeakRef(element), snapshot: JSON.stringify(state) })
        controls.push({ ref, ...state })
      }
    }
    this.#expires = performance.now() + 30000
    return controls
  }

  act({ ref, action, value }) {
    const entry = this.#refs.get(ref)
    const element = entry?.element.deref()
    if (!element || performance.now() >= this.#expires) throw new Error("Invalid or expired control ref")
    const scope = activeScope()
    const state = scope && scope === this.#scope.deref() && describeControl(element, scope)
    if (!state || state.disabled || state.readOnly || JSON.stringify(state) !== entry.snapshot)
      throw new Error("Stale or unavailable control; list controls again")
    if (action !== state.action) throw new Error(`Expected control action '${state.action}'`)
    this.#refs.delete(ref)
    if (action === "click") element.click()
    else setControlValue(element, state, value)
    return { dispatched: true }
  }
}
