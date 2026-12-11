const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

function getStorePath() {
  const userDataDir = app.getPath('userData');
  return path.join(userDataDir, 'ae-reviewer-data.json');
}

function readLocalStore() {
  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to read local store:', err);
    return null;
  }
}

function writeLocalStore(data) {
  try {
    const filePath = getStorePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    return { ok: true, path: filePath };
  } catch (err) {
    console.error('Failed to write local store:', err);
    return { ok: false, error: err.message };
  }
}

let mainWindow = null;

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'AE Reviewer — Aeronautical Engineering Suite',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0B1F44',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Window Controls IPC (Windows Custom Titlebar)
ipcMain.handle('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window:toggleMaximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
    return false;
  }
  mainWindow.maximize();
  return true;
});

ipcMain.handle('window:isMaximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle('window:close', () => {
  mainWindow?.close();
});

// Persistent Local File Storage IPC (%APPDATA%/AE-Reviewer/ae-reviewer-data.json)
ipcMain.handle('store:load', () => readLocalStore());
ipcMain.handle('store:save', (_event, payload) => writeLocalStore(payload));
ipcMain.handle('store:getPath', () => getStorePath());

// Print Score Report
ipcMain.handle('app:print', () => {
  if (!mainWindow) return { ok: false };
  mainWindow.webContents.print({ silent: false, printBackground: true });
  return { ok: true };
});

// Native File Dialogs for Excel (.xlsx/.xls), CSV, and JSON Import/Export
ipcMain.handle('dialog:exportFile', async (_event, { defaultName, content, encoding = 'utf8', filters }) => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export AE Dataset',
    defaultPath: defaultName || 'ae-questions.xlsx',
    filters: filters || [
      { name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] },
      { name: 'JSON Files (*.json)', extensions: ['json'] },
      { name: 'CSV Files (*.csv)', extensions: ['csv'] },
    ],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  if (encoding === 'base64') {
    fs.writeFileSync(result.filePath, Buffer.from(content, 'base64'));
  } else {
    fs.writeFileSync(result.filePath, content, 'utf-8');
  }
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('dialog:importDataset', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import AE Question Dataset (Excel, CSV, or JSON)',
    properties: ['openFile'],
    filters: [
      { name: 'Supported Datasets (*.xlsx, *.xls, *.csv, *.json)', extensions: ['xlsx', 'xls', 'csv', 'json'] },
      { name: 'Excel Spreadsheets (*.xlsx, *.xls)', extensions: ['xlsx', 'xls'] },
      { name: 'CSV Files (*.csv)', extensions: ['csv'] },
      { name: 'JSON Files (*.json)', extensions: ['json'] },
    ],
  });
  if (result.canceled || !result.filePaths?.length) return { canceled: true };
  const filePath = result.filePaths[0];
  const buf = fs.readFileSync(filePath);
  return {
    canceled: false,
    filePath,
    fileName: path.basename(filePath),
    base64: buf.toString('base64'),
  };
});

ipcMain.handle('dialog:exportJson', async (_event, { defaultName, content }) => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Question Bank (JSON)',
    defaultPath: defaultName || 'ae-question-bank.json',
    filters: [{ name: 'JSON Files', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, content, 'utf-8');
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('dialog:importJson', async () => {
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Question Bank (JSON)',
    properties: ['openFile'],
    filters: [{ name: 'JSON Files', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePaths?.length) return { canceled: true };
  const content = fs.readFileSync(result.filePaths[0], 'utf-8');
  return { canceled: false, filePath: result.filePaths[0], content };
});

app.whenReady().then(() => {
  app.setAppUserModelId('com.denberg28.aereviewer');
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
