#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const node_crypto_1 = require("node:crypto");
const node_async_hooks_1 = require("node:async_hooks");
const promises_1 = __importDefault(require("node:fs/promises"));
const node_os_1 = __importDefault(require("node:os"));
const node_path_1 = __importDefault(require("node:path"));
const node_util_1 = require("node:util");
const ws_1 = require("ws");
const fastify_1 = __importDefault(require("fastify"));
const multipart_1 = __importDefault(require("@fastify/multipart"));
const static_1 = __importDefault(require("@fastify/static"));
const module_1 = require("./module");
const glob_1 = require("glob");
const identity_store_1 = require("./identity-store");
const identity_routes_1 = require("./identity-routes");
const message_attribution_1 = require("./message-attribution");
const config_1 = require("./config");
function workspaceDirectoryEntryTypeRank(entry) {
    return entry.type === "directory" ? 0 : 1;
}
function workspaceDirectoryEntryHiddenRank(entry) {
    return entry.name.startsWith(".") ? 1 : 0;
}
function compareWorkspaceDirectoryEntries(left, right) {
    return (workspaceDirectoryEntryTypeRank(left) -
        workspaceDirectoryEntryTypeRank(right) ||
        workspaceDirectoryEntryHiddenRank(left) -
            workspaceDirectoryEntryHiddenRank(right) ||
        left.name.localeCompare(right.name));
}
function printUsage() {
    console.log([
        "Usage:",
        "  server [--host <host>] [--port <port>]",
        "",
        "Defaults:",
        "  --host 127.0.0.1",
        "  --port 8214",
        "",
        "Environment:",
        "  CODEX_WEB_SHARED_IDENTITY=1  Enable shared-session message attribution (default: off)",
        "",
        "Examples:",
        "  yarn server",
        "  yarn server --port 9000",
    ].join("\n"));
}
function parsePort(raw) {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
        throw new Error(`Invalid port: ${raw}`);
    }
    return parsed;
}
function parseServerArgs(args) {
    const parsed = (0, node_util_1.parseArgs)({
        args,
        allowPositionals: false,
        options: {
            help: {
                short: "h",
                type: "boolean",
            },
            host: {
                type: "string",
            },
            port: {
                type: "string",
            },
        },
        strict: true,
    });
    if (parsed.values.help) {
        printUsage();
        process.exit(0);
    }
    return {
        host: parsed.values.host ?? "127.0.0.1",
        port: parsed.values.port ? parsePort(parsed.values.port) : 8214,
        sharedIdentity: (0, config_1.isSharedIdentityEnabled)(),
    };
}
function getIpcMainBridgeState() {
    const globals = globalThis;
    if (!globals.__codexElectronIpcBridge) {
        globals.__codexElectronIpcBridge = {};
    }
    return globals.__codexElectronIpcBridge;
}
function errorMessage(error) {
    if (error instanceof Error) {
        return error.stack ?? error.message;
    }
    return String(error);
}
async function getWorkspaceDirectoryEntries({ directoryPath, directoriesOnly, }) {
    const requestedPath = directoryPath?.trim() || node_os_1.default.homedir();
    const resolvedPath = node_path_1.default.resolve(requestedPath);
    const stat = await promises_1.default.stat(resolvedPath);
    if (!stat.isDirectory()) {
        throw new Error(`Directory not found: ${requestedPath}`);
    }
    const entries = (await promises_1.default.readdir(resolvedPath, { withFileTypes: true }))
        .flatMap((entry) => {
        const type = entry.isDirectory() ? "directory" : "file";
        if (directoriesOnly && type !== "directory") {
            return [];
        }
        return [
            {
                name: entry.name,
                path: node_path_1.default.join(resolvedPath, entry.name),
                type,
            },
        ];
    })
        .sort(compareWorkspaceDirectoryEntries);
    const rootPath = node_path_1.default.parse(resolvedPath).root;
    const parentPath = resolvedPath === rootPath ? null : node_path_1.default.dirname(resolvedPath);
    return {
        directoryPath: resolvedPath,
        parentPath,
        entries,
    };
}
function ensureElectronLikeProcessContext() {
    const versions = process.versions;
    if (!versions.electron) {
        Object.defineProperty(versions, "electron", {
            value: "41.2.0",
            configurable: true,
            enumerable: true,
            writable: false,
        });
    }
    const processWithElectronFields = process;
    processWithElectronFields.resourcesPath ??= node_path_1.default.resolve(__dirname, "../../scratch/asar");
    processWithElectronFields.type ??= "browser";
}
async function startIpcBridgeServer(options) {
    const bridgeState = getIpcMainBridgeState();
    const app = (0, fastify_1.default)({ logger: false });
    const websocketServer = new ws_1.WebSocketServer({ noServer: true });
    const sockets = new Set();
    const focusedSockets = new Set();
    const notificationSockets = new Map();
    const rendererSocketContext = new node_async_hooks_1.AsyncLocalStorage();
    const identityStore = options.sharedIdentity ? new identity_store_1.IdentityStore() : null;
    let closePromise = null;
    let browserWindowFocused = null;
    const updateBrowserWindowFocus = () => {
        const focused = focusedSockets.size > 0;
        if (browserWindowFocused === focused) {
            return;
        }
        browserWindowFocused = focused;
        console.log(`[browser-window-focus] ${focused ? "focused" : "unfocused"}`);
        bridgeState.setBrowserWindowFocused?.(focused);
    };
    app.addHook("onClose", async () => {
        identityStore?.close();
    });
    await app.register(multipart_1.default, {
        limits: {
            fileSize: Infinity,
        },
    });
    const uploadRoot = await promises_1.default.mkdtemp(node_path_1.default.join(node_os_1.default.tmpdir(), "codex-web-uploads-"));
    app.post("/__backend/upload", async (request, reply) => {
        if (!request.isMultipart()) {
            return reply.code(400).send({ error: "expected multipart upload body" });
        }
        const files = await Array.fromAsync((async function* () {
            for await (const part of request.files()) {
                const label = part.filename?.trim() || "upload";
                const uploadedPath = node_path_1.default.join(uploadRoot, (0, node_crypto_1.randomUUID)());
                await promises_1.default.writeFile(uploadedPath, await part.toBuffer());
                yield {
                    label,
                    path: uploadedPath,
                    fsPath: uploadedPath,
                };
            }
        })());
        return reply.send({ files });
    });
    app.get("/__backend/config", async (_request, reply) => {
        reply.header("cache-control", "no-store");
        return {
            features: {
                sharedIdentity: options.sharedIdentity,
            },
        };
    });
    if (identityStore) {
        (0, identity_routes_1.registerIdentityRoutes)(app, {
            identityStore,
            onProfileUpdated(username) {
                bridgeState.broadcastToRenderer?.({
                    type: "profile-updated",
                    username,
                });
            },
        });
    }
    await app.register(static_1.default, {
        root: "/",
        prefix: "/@fs/",
        decorateReply: false,
    });
    await app.register(static_1.default, {
        root: node_path_1.default.resolve(__dirname, "../../scratch/asar/webview"),
        prefix: "/",
    });
    app.get("/", async (_request, reply) => {
        return reply.sendFile("index.html");
    });
    app.setNotFoundHandler((request, reply) => {
        if (request.url.startsWith("/@fs/")) {
            return reply.code(404).send({ error: "Not Found" });
        }
        if (request.method === "GET") {
            return reply.sendFile("index.html");
        }
        return reply.code(404).send({ error: "Not Found" });
    });
    app.server.on("upgrade", (request, socket, head) => {
        const requestUrl = request.url ?? "/";
        const host = request.headers.host ?? "localhost";
        const url = new URL(requestUrl, `http://${host}`);
        if (url.pathname !== "/__backend/ipc") {
            socket.destroy();
            return;
        }
        websocketServer.handleUpgrade(request, socket, head, (upgradedSocket) => {
            websocketServer.emit("connection", upgradedSocket, request);
        });
    });
    bridgeState.broadcastToRenderer = (message) => {
        const payload = JSON.stringify(message);
        for (const socket of sockets) {
            if (socket.readyState === ws_1.WebSocket.OPEN) {
                socket.send(payload);
            }
        }
    };
    bridgeState.showBrowserNotification = (notification) => {
        const originatingSocket = rendererSocketContext.getStore();
        const socket = originatingSocket?.readyState === ws_1.WebSocket.OPEN
            ? originatingSocket
            : Array.from(sockets).find((candidate) => candidate.readyState === ws_1.WebSocket.OPEN);
        if (!socket) {
            return false;
        }
        notificationSockets.set(notification.id, socket);
        try {
            socket.send(JSON.stringify({
                type: "browser-notification-show",
                notification,
            }));
            console.log(`[browser-notifications] forwarded ${notification.id} to originating tab`);
            return true;
        }
        catch (error) {
            notificationSockets.delete(notification.id);
            console.error("[browser-notifications] failed to forward notification", error);
            return false;
        }
    };
    bridgeState.closeBrowserNotification = (notificationId) => {
        const socket = notificationSockets.get(notificationId);
        notificationSockets.delete(notificationId);
        if (!socket || socket.readyState !== ws_1.WebSocket.OPEN) {
            return;
        }
        try {
            socket.send(JSON.stringify({
                type: "browser-notification-close",
                notificationId,
            }));
        }
        catch (error) {
            console.error("[browser-notifications] failed to forward dismissal", error);
        }
    };
    websocketServer.on("connection", (socket) => {
        sockets.add(socket);
        socket.on("close", () => {
            sockets.delete(socket);
            focusedSockets.delete(socket);
            updateBrowserWindowFocus();
            for (const [notificationId, notificationSocket] of notificationSockets) {
                if (notificationSocket !== socket) {
                    continue;
                }
                notificationSockets.delete(notificationId);
                bridgeState.handleBrowserNotificationAction?.(notificationId, "close");
            }
        });
        socket.on("message", (rawData) => {
            let message;
            try {
                message = JSON.parse(String(rawData));
            }
            catch (error) {
                console.error("[ipc-bridge] invalid JSON payload", error);
                return;
            }
            if (message.type === "ipc-renderer-send") {
                bridgeState.handleRendererSend?.(message.channel, message.args);
                return;
            }
            if (message.type === "browser-notification-action") {
                if (typeof message.notificationId !== "string" ||
                    (message.action !== "click" && message.action !== "close")) {
                    return;
                }
                if (notificationSockets.get(message.notificationId) !== socket) {
                    return;
                }
                if (message.action === "close") {
                    notificationSockets.delete(message.notificationId);
                }
                bridgeState.handleBrowserNotificationAction?.(message.notificationId, message.action);
                return;
            }
            if (message.type === "browser-window-focus-changed") {
                if (typeof message.focused !== "boolean") {
                    return;
                }
                if (message.focused) {
                    focusedSockets.add(socket);
                }
                else {
                    focusedSockets.delete(socket);
                }
                updateBrowserWindowFocus();
                return;
            }
            if (message.type === "workspace-directory-entries-request") {
                const { requestId } = message;
                getWorkspaceDirectoryEntries(message)
                    .then((result) => {
                    const payload = {
                        type: "workspace-directory-entries-result",
                        requestId,
                        ok: true,
                        result,
                    };
                    if (socket.readyState === ws_1.WebSocket.OPEN) {
                        socket.send(JSON.stringify(payload));
                    }
                })
                    .catch((error) => {
                    const payload = {
                        type: "workspace-directory-entries-result",
                        requestId,
                        ok: false,
                        errorMessage: errorMessage(error),
                    };
                    if (socket.readyState === ws_1.WebSocket.OPEN) {
                        socket.send(JSON.stringify(payload));
                    }
                });
                return;
            }
            if (message.type === "ipc-renderer-invoke") {
                const { channel, requestId, args, username } = message;
                if (identityStore && username) {
                    try {
                        const attribution = (0, message_attribution_1.extractMessageAttribution)(channel, args);
                        if (attribution &&
                            identityStore.recordMessageAuthor({
                                messageId: attribution.messageId,
                                threadId: attribution.threadId,
                                username,
                            })) {
                            bridgeState.broadcastToRenderer?.({
                                type: "message-author-updated",
                                messageId: attribution.messageId,
                            });
                        }
                    }
                    catch (error) {
                        console.error("[identity] failed to record message attribution", error);
                    }
                }
                rendererSocketContext
                    .run(socket, () => Promise.resolve(bridgeState.handleRendererInvoke?.(channel, args) ??
                    Promise.reject(new Error(`[ipc-bridge] no ipcMain.handle for channel ${channel}`))))
                    .then((result) => {
                    const payload = {
                        type: "ipc-renderer-invoke-result",
                        requestId,
                        ok: true,
                        result,
                    };
                    if (socket.readyState === ws_1.WebSocket.OPEN) {
                        socket.send(JSON.stringify(payload));
                    }
                })
                    .catch((error) => {
                    const payload = {
                        type: "ipc-renderer-invoke-result",
                        requestId,
                        ok: false,
                        errorMessage: errorMessage(error),
                    };
                    if (socket.readyState === ws_1.WebSocket.OPEN) {
                        socket.send(JSON.stringify(payload));
                    }
                });
            }
        });
    });
    await app.listen({ host: options.host, port: options.port });
    console.log(`IPC bridge listening at ws://${options.host}:${options.port}`);
    console.log(`[message-attribution] ${options.sharedIdentity ? "enabled" : "disabled"}`);
    ensureElectronLikeProcessContext();
    (0, module_1.installModuleAliasHook)();
    const packageJson = JSON.parse(await promises_1.default.readFile(node_path_1.default.resolve(__dirname, "../../scratch/asar/package.json"), "utf8"));
    globalThis.__CODEX_SHIM_VALUES__ = {
        version: packageJson.version,
    };
    const matches = await (0, glob_1.glob)("../../scratch/asar/.vite/build/main-*.js", {
        nodir: true,
        cwd: __dirname,
    });
    if (matches.length === 0) {
        throw new Error("no main bundle found");
    }
    if (matches.length > 1) {
        throw new Error("multiple main bundles found");
    }
    const module = require(matches[0]);
    module.runMainAppStartup();
    return () => {
        if (closePromise) {
            return closePromise;
        }
        closePromise = (async () => {
            bridgeState.setBrowserWindowFocused?.(false);
            for (const socket of sockets) {
                socket.terminate();
            }
            sockets.clear();
            focusedSockets.clear();
            notificationSockets.clear();
            await app.close();
            bridgeState.broadcastToRenderer = undefined;
            bridgeState.closeBrowserNotification = undefined;
            bridgeState.showBrowserNotification = undefined;
            await promises_1.default.rm(uploadRoot, { recursive: true, force: true });
        })();
        return closePromise;
    };
}
async function main(args) {
    const options = parseServerArgs(args);
    const closeServer = await startIpcBridgeServer(options);
    let shuttingDown = false;
    const shutdown = (signal) => {
        if (shuttingDown) {
            return;
        }
        shuttingDown = true;
        console.log(`Received ${signal}; shutting down...`);
        void closeServer()
            .then(() => {
            process.exit(0);
        })
            .catch((error) => {
            console.error("Failed to shut down cleanly", error);
            process.exit(1);
        });
    };
    process.once("SIGINT", () => shutdown("SIGINT"));
    process.once("SIGTERM", () => shutdown("SIGTERM"));
}
void main(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exit(1);
});
//# sourceMappingURL=main.js.map