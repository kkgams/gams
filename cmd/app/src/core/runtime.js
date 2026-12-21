import { createProgressChannel, invokeCommand, listenEvent } from "./runtime/native.js"

function assertString(value, name) {
    if (typeof value !== "string" || value.length === 0) throw new Error(`${name} must be a non-empty string`)
}

function assertArray(value, name) {
    if (!Array.isArray(value)) throw new Error(`${name} must be an array`)
}

function registeredMethod(methods, name) {
    if (!methods) return null
    const descriptor = Object.getOwnPropertyDescriptor(methods, name)
    return descriptor && typeof descriptor.value === "function" ? descriptor.value : null
}

export class Runtime {
    #callViewListenerReady = null
    #mainPlugins = new Map()
    #projectConfig = null
    #modulesDir = null
    #configFile = null
    #projectSaveInFlight = null
    #resolutionProgress = null
    #resolutionProgressListeners = new Set()

    constructor() {
        this.#callViewListenerReady = this.#initialize()
    }

    async #initialize() {
        const onProgress = createProgressChannel(snapshot => this.#reportResolutionProgress(snapshot))
        const project = await invokeCommand("runtime_project", { onProgress })
        this.setProjectConfig(project.config)
        assertString(project.configFile, "runtime config filename")
        this.#configFile = project.configFile
        assertString(project.modulesDir, "runtime modules directory")
        this.#modulesDir = project.modulesDir
        await this.#setupCallViewBridge()
    }

    get ready() {
        return this.#callViewListenerReady
    }

    async #setupCallViewBridge() {
        await listenEvent("gams-runtime-call-view", async (event, nativeControl) => {
            const payload = event.payload
            try {
                if (!payload || typeof payload !== "object") throw new Error("call-view payload must be an object")
                assertString(payload.id, "call-view payload id")
                let ok
                if (nativeControl) ok = JSON.stringify(nativeControl())
                else if (payload.action === "list") ok = JSON.stringify(this.#listViews())
                else if (payload.action === "call" || payload.action === undefined)
                    ok = await this.#callView(payload.target, payload.args)
                else throw new Error("Unsupported View request")
                await invokeCommand("runtime_call_view_response", {
                    id: payload.id,
                    ok,
                    err: null,
                })
            } catch (error) {
                const id = payload && typeof payload === "object" && typeof payload.id === "string" ? payload.id : ""
                if (!id) throw error
                await invokeCommand("runtime_call_view_response", {
                    id,
                    ok: null,
                    err: error instanceof Error ? error.message : String(error),
                })
            }
        })
        await invokeCommand("runtime_call_view_ready", {})
    }

    async invoke(target, ...args) {
        assertString(target, "runtime.invoke target")
        assertArray(args, "runtime.invoke args")
        return await invokeCommand("runtime_invoke", { target, args })
    }

    async addPlugins(paths, reload = false) {
        assertArray(paths, "runtime.addPlugins paths")
        if (typeof reload !== "boolean") throw new Error("runtime.addPlugins reload must be a boolean")
        for (const path of paths) assertString(path, "runtime.addPlugins path")
        const handles = await invokeCommand("runtime_add_plugins", {
            paths,
            reload,
        })
        assertArray(handles, "runtime.addPlugins result")
        for (const handle of handles) {
            assertString(handle.handle, "component handle")
            assertString(handle.path, "component path")
            assertArray(handle.imports, "component imports")
            assertArray(handle.exports, "component exports")
        }
        return handles
    }

    async download(url, onProgress = () => {}) {
        assertString(url, "runtime.download URL")
        const progress = createProgressChannel(onProgress)
        const bytes = await invokeCommand("runtime_download", { url, onProgress: progress })
        return new Uint8Array(bytes)
    }

    #reportResolutionProgress(snapshot) {
        this.#resolutionProgress = snapshot
        for (const listener of this.#resolutionProgressListeners) listener(snapshot)
    }

    get resolutionProgress() {
        return this.#resolutionProgress
    }

    async getResolutionProgress() {
        const snapshot = await invokeCommand("runtime_resolution_progress", {})
        this.#reportResolutionProgress(snapshot)
        return snapshot
    }

    subscribeResolutionProgress(listener) {
        if (typeof listener !== "function") throw new Error("Resolution progress listener must be a function")
        this.#resolutionProgressListeners.add(listener)
        if (this.#resolutionProgress !== null) listener(this.#resolutionProgress)
        return () => this.#resolutionProgressListeners.delete(listener)
    }

    async resolveFile(source, onProgress = () => {}) {
        if (typeof source === "string") assertString(source, "runtime.resolveFile source")
        else {
            if (!source || typeof source !== "object" || Array.isArray(source))
                throw new Error("runtime.resolveFile source must be a string or { url, entry }")
            assertString(source.url, "runtime.resolveFile source URL")
            if (source.entry !== undefined && typeof source.entry !== "string")
                throw new Error("runtime.resolveFile source entry must be a string")
        }
        if (typeof onProgress !== "function") throw new Error("Resolution progress callback must be a function")
        const progress = createProgressChannel(snapshot => {
            this.#reportResolutionProgress(snapshot)
            onProgress(snapshot)
        })
        return await invokeCommand("runtime_resolve_file", { source, onProgress: progress })
    }

    async loadFromBytes(bytes, path) {
        assertString(path, "runtime.loadFromBytes path")
        if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes)
        if (!(bytes instanceof Uint8Array))
            throw new Error("runtime.loadFromBytes requires a Uint8Array or ArrayBuffer")
        return await invokeCommand("runtime_load_from_bytes", { bytes: Array.from(bytes), path })
    }

    #listViews() {
        return Array.from(this.#mainPlugins, ([id, { methods }]) => ({
            id,
            methods: methods ? Object.getOwnPropertyNames(methods).filter(name =>
                name.length > 0 && !name.includes(".") && registeredMethod(methods, name),
            ) : [],
        }))
    }

    async #callView(target, args) {
        assertString(target, "runtime.callView target")
        assertString(args, "runtime.callView args")

        const parsedArgs = JSON.parse(args)
        assertArray(parsedArgs, "runtime.callView args JSON")
        return JSON.stringify((await this.call(target, ...parsedArgs)) ?? null)
    }

    setProjectConfig(config) {
        if (!config || typeof config !== "object" || Array.isArray(config))
            throw new Error("runtime project config must be an object")
        this.#projectConfig = config
    }

    get config() {
        if (!this.#projectConfig) throw new Error("runtime project config is not loaded")
        return this.#projectConfig
    }

    get projectConfig() {
        return this.config
    }

    get modulesDir() {
        if (!this.#modulesDir) throw new Error("runtime modules directory is not loaded")
        return this.#modulesDir
    }

    async diagnostics() {
        return await invokeCommand("runtime_diagnostics", {})
    }

    async releaseResource(resource) {
        if (!resource || typeof resource !== "object")
            throw new Error("runtime.releaseResource resource must be an object")
        assertString(resource.$resource, "runtime.releaseResource resource.$resource")
        assertString(resource.id, "runtime.releaseResource resource.id")
        await invokeCommand("runtime_release_resource", { resource })
    }

    async clearCompiledComponentCache() {
        await invokeCommand("runtime_clear_compiled_component_cache", {})
    }

    // Concurrent callers share one save. Hooks present at the start run in
    // registration order; each may update config before it is serialized.
    projectSave(onProgress = () => {}) {
        if (typeof onProgress !== "function") throw new Error("projectSave progress callback must be a function")
        if (this.#projectSaveInFlight) return this.#projectSaveInFlight
        this.#projectSaveInFlight = this.#saveProject(onProgress)
            .catch((error) => {
                console.error("[project.save] Save failed", error)
                throw error
            })
            .finally(() => {
                this.#projectSaveInFlight = null
            })
        return this.#projectSaveInFlight
    }

    async #saveProject(onProgress) {
        await this.ready
        const participants = [...this.#mainPlugins.values()].filter(
            (plugin) => plugin.methods && Object.hasOwn(plugin.methods, "projectSave"),
        )
        const total = participants.length + 2
        let completed = 0
        const report = async (message) => {
            console.log(`[project.save] ${message}`)
            await onProgress({ message, progress: completed / total })
        }
        await report(`Saving Project (${participants.length} hooks)`)
        for (const plugin of participants) {
            await report(`Saving ${plugin.id}`)
            const result = await plugin.methods.projectSave()
            if (result && typeof result === "object" && Object.hasOwn(result, "err"))
                throw new Error(`${plugin.id}.projectSave: ${result.err}`)
            completed++
        }

        await report(`Writing ${this.#configFile}`)
        const config = await invokeCommand("runtime_prepare_config", { config: this.config })
        const text = `${JSON.stringify(config, null, 2)}\n`
        const temporary = `.${this.#configFile}.${crypto.randomUUID()}.tmp`
        unwrap(await this.invoke("fs/fs::write-text", temporary, text), "write Project config")
        completed++
        await report(`Publishing ${this.#configFile}`)
        unwrap(await this.invoke("fs/fs::rename", temporary, this.#configFile), "publish Project config")
        completed++
        await report("Project saved")
        return { ok: true }
    }

    register(plugin) {
        if (!plugin?.id) throw new Error("main-thread plugin requires id")
        if (
            plugin.methods &&
            Object.hasOwn(plugin.methods, "projectSave") &&
            typeof plugin.methods.projectSave !== "function"
        )
            throw new Error(`${plugin.id}.projectSave must be a function`)
        this.#mainPlugins.set(plugin.id, plugin)
    }

    async unregister(pluginId) {
        if (!pluginId) throw new Error("main-thread plugin unregister requires id")
        this.#mainPlugins.delete(pluginId)
    }

    async call(target, ...args) {
        const parts = target.split(".")
        const method = parts.pop()
        const pluginId = parts.join(".")
        if (!pluginId || !method) throw new Error(`${target} must be in the form "plugin.method"`)

        console.log("runtime.call", pluginId, method, args)
        const plugin = this.#mainPlugins.get(pluginId)

        if (!plugin) {
            throw new Error(`Unknown main-thread plugin '${pluginId}'`)
        }

        const fn = registeredMethod(plugin.methods, method)
        if (!fn) {
            throw new Error(`Main-thread plugin '${plugin.id}' does not implement method '${method}'`)
        }

        return await fn.apply(null, args)
    }
}

export const runtime = new Runtime()

export function unwrap(result, label = "unknown") {
    if (result && Object.hasOwn(result, "ok")) return result.ok
    if (result && Object.hasOwn(result, "err")) throw new Error(`${label}: ${result.err}`)
    throw new Error(`${label}: expected WIT result object`)
}
