const { app, BrowserWindow, Menu, session } = require('electron');

function createWindow() {
    const win = new BrowserWindow({
        width: 1100,
        height: 740,
        minWidth: 600,
        minHeight: 500,
        title: app.getName(),
        backgroundColor: '#14121f',
        autoHideMenuBar: true,
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false
        }
    });
    win.loadFile('index.html');
}

app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
        callback(permission === 'media' || permission === 'mediaKeySystem');
    });
    Menu.setApplicationMenu(null);
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});