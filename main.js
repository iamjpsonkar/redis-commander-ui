// main.js
const { app, BrowserWindow, Menu } = require("electron");
const { spawn } = require("child_process");
const net = require("net");

const PORT = process.env.REDIS_COMMANDER_PORT || "8081";
const URL = `http://127.0.0.1:${PORT}/`;

// Keep a ref to the child process so we can clean it up
let redisProc = null;
let win = null;

// Small helper: wait until the port is accepting connections
function waitForPort(host, port, tries = 50, delayMs = 200) {
    return new Promise((resolve, reject) => {
        const tryOnce = (n) => {
            const sock = net.connect(port, host, () => {
                sock.end();
                resolve();
            });
            sock.on("error", () => {
                if (n <= 0) reject(new Error("Server not reachable"));
                else setTimeout(() => tryOnce(n - 1), delayMs);
            });
        };
        tryOnce(tries);
    });
}

function createMenu() {
    // Simple, proper macOS menu with standard roles
    const template = [
        ...(process.platform === "darwin"
            ? [{
                label: app.name,
                submenu: [
                    { role: "about" },
                    { type: "separator" },
                    { role: "services" },
                    { type: "separator" },
                    { role: "hide" },
                    { role: "hideOthers" },
                    { role: "unhide" },
                    { type: "separator" },
                    { role: "quit" }
                ]
            }]
            : []),
        {
            label: "Edit",
            submenu: [
                { role: "undo" }, { role: "redo" }, { type: "separator" },
                { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }
            ]
        },
        {
            label: "View",
            submenu: [
                { role: "reload" },
                { role: "toggledevtools" },
                { type: "separator" },
                { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" },
                { type: "separator" },
                { role: "togglefullscreen" }
            ]
        },
        { label: "Window", submenu: [{ role: "minimize" }, { role: "close" }] },
        { label: "Help", submenu: [{ label: "Redis Commander", click: () => { require("electron").shell.openExternal("https://github.com/joeferner/redis-commander"); } }] }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
}

function createWindow() {
    win = new BrowserWindow({
        width: 1100,
        height: 800,
        title: "Redis Commander",
    });
    win.loadURL(URL);
    win.on("closed", () => { win = null; });
}

function startRedisCommander() {
    // Ensure redis-commander is on PATH for macOS (Homebrew)
    const PATH = process.env.PATH || "";
    const env = {
        ...process.env,
        PATH: `/opt/homebrew/bin:/usr/local/bin:${PATH}`
    };

    // Start the server on the selected port
    const args = ["--port", PORT];
    redisProc = spawn("redis-commander", args, { env, shell: true });

    // Optional: log to Electron console
    redisProc.stdout.on("data", (d) => process.stdout.write(d));
    redisProc.stderr.on("data", (d) => process.stderr.write(d));
    redisProc.on("exit", (code, signal) => {
        console.log(`redis-commander exited (code=${code}, signal=${signal})`);
    });
}

function stopRedisCommander() {
    if (redisProc && !redisProc.killed) {
        try { redisProc.kill("SIGTERM"); } catch { }
        // Force kill if not exited quickly
        setTimeout(() => {
            try { redisProc.kill("SIGKILL"); } catch { }
        }, 1000);
    }
}

app.whenReady().then(async () => {
    createMenu();
    startRedisCommander();
    // Wait until the server is accepting connections, then show the window
    await waitForPort("127.0.0.1", Number(PORT)).catch(() => { });
    createWindow();

    // macOS behavior: re-create a window when clicking the Dock icon
    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

// Clean shutdown paths
app.on("before-quit", stopRedisCommander);
app.on("window-all-closed", () => {
    // On macOS many apps stay open with no windows, but we want to quit and stop the server.
    stopRedisCommander();
    app.quit();
});
