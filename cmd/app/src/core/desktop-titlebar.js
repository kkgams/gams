if (globalThis.__GAMS_CUSTOM_TITLEBAR__ === true) {
    const appWindow = globalThis.__TAURI__.window.getCurrentWindow()
    const bar = document.createElement("header")
    bar.id = "gams-titlebar"
    bar.innerHTML = `
        <span data-tauri-drag-region>GAMS</span>
        <div>
            <button type="button" data-window-action="minimize" aria-label="Minimize window" title="Minimize window">−</button>
            <button type="button" data-window-action="maximize" aria-label="Maximize window" title="Maximize window">□</button>
            <button type="button" data-window-action="close" aria-label="Close window" title="Close window">×</button>
        </div>`
    const minimize = bar.querySelector('[data-window-action="minimize"]')
    const maximize = bar.querySelector('[data-window-action="maximize"]')
    const close = bar.querySelector('[data-window-action="close"]')
    minimize.addEventListener("click", () => appWindow.minimize())
    maximize.addEventListener("click", () => appWindow.toggleMaximize())
    close.addEventListener("click", () => appWindow.close())

    const root = document.documentElement
    function updateWorkspaceInset() {
        root.style.setProperty("--_gams-titlebar-rendered-height", `${bar.getBoundingClientRect().height}px`)
    }
    document.body.prepend(bar)
    root.setAttribute("data-gams-custom-titlebar", "")
    updateWorkspaceInset()
    new ResizeObserver(updateWorkspaceInset).observe(bar, { box: "border-box" })

    async function updateMaximizeButton() {
        const maximized = await appWindow.isMaximized()
        const label = maximized ? "Restore window" : "Maximize window"
        maximize.title = label
        maximize.setAttribute("aria-label", label)
        maximize.textContent = maximized ? "⧉" : "□"
    }
    await appWindow.onResized(updateMaximizeButton)
    await updateMaximizeButton()
}
