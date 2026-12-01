import { init, prepareTheme } from "/___/services.js"
import { initSaveMenu } from "/core/menu.js"
import { validateLocalPath } from "/core/local-path.js"
import { runtime } from "/core/runtime.js"
import { createStartupProgress } from "/core/startup-progress.js"
import { require } from "/util/require.js"

window.require = require

app.innerHTML = ""
const loading = createStartupProgress(document, () => location.reload())
const unsubscribeProgress = runtime.subscribeResolutionProgress((snapshot) => loading.updateResolution(snapshot))

async function main() {
    console.time("runtime.ready")
    await runtime.ready
    console.timeEnd("runtime.ready")

    const config = runtime.config
    loading.phase("Loading Project plugins", 1)
    await loadPlugins(config)

    loading.phase("Preparing Project theme", 2)
    const themeReady = prepareTheme(config)
    await themeReady

    const saveMenu = await initSaveMenu()
    loading.phase("Loading Project interface", 3)
    console.time("init UI")
    await init(config, themeReady)
    console.timeEnd("init UI")
    await saveMenu.enable()
    return saveMenu
}

async function loadPlugins(config) {
    console.time("addPlugins")
    if (!Array.isArray(config.plugins)) throw new Error("Project plugins must be an array")
    config.plugins.forEach((path, index) => validateLocalPath(path, `gams config plugins[${index}]`))
    await runtime.addPlugins(config.plugins, true)
    console.timeEnd("addPlugins")
}

const saveMenu = await main().then(
    (menu) => {
        unsubscribeProgress()
        loading.finish()
        return menu
    },
    (error) => {
        unsubscribeProgress()
        loading.fail(error)
        console.error("[project.open] Startup failed", error)
        return null
    },
)

if (saveMenu) {
    globalThis.runtime = runtime
    startFpsOverlay()
}

function startFpsOverlay() {
    const id = "__fps_overlay__"
    document.getElementById(id)?.remove()

    const el = document.createElement("div")
    el.id = id
    Object.assign(el.style, {
        position: "fixed",
        top: "calc(var(--_gams-titlebar-rendered-height, 0px) + 8px)",
        left: "8px",
        zIndex: "2147483647",
        padding: "4px 8px",
        font: "12px monospace",
        color: "#0f0",
        background: "rgba(0,0,0,0.75)",
        borderRadius: "4px",
        pointerEvents: "none",
        userSelect: "none",
    })
    el.textContent = "FPS: --"
    document.documentElement.appendChild(el)

    let frames = 0
    let last = performance.now()

    function loop(now) {
        frames++
        if (now - last >= 500) {
            const fps = Math.round((frames * 1000) / (now - last))
            el.textContent = `FPS: ${fps}`
            frames = 0
            last = now
        }
        requestAnimationFrame(loop)
    }

    requestAnimationFrame(loop)
}
