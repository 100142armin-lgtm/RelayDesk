import { app, BrowserWindow } from 'electron';
import path from 'path';
import { RelayWsGateway } from './services/wsGateway';

let mainWindow: BrowserWindow | null = null;
let gateway: RelayWsGateway | null = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 760,
    title: 'RelayDesk — 本地隐私 AI 矩阵指挥工作台',
    backgroundColor: '#070C1C',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (!app.isPackaged) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  gateway = new RelayWsGateway(23333, (event) => {
    mainWindow?.webContents.send('ws-gateway-event', event);
  });
  gateway.start();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
