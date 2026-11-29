'use strict';

const { app, Menu } = require('electron');

/**
 * The menu is intentionally thin: it only forwards intent to the renderer.
 * Real behaviour (dialogs, validation) lives in exactly one place - the app.
 */
function buildMenu({ send, showAbout, openDataFolder, openHelp, openUpstream }) {
  const template = [
    {
      label: '&File',
      submenu: [
        { label: 'New Tournament', accelerator: 'CmdOrCtrl+N', click: () => send('file:new') },
        { type: 'separator' },
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => send('file:open') },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => send('file:save') },
        { label: 'Save As…', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('file:save-as') },
        { type: 'separator' },
        { label: 'Open Data Folder', click: openDataFolder },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: '&Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: '&Window',
      submenu: [{ role: 'minimize' }, { role: 'close' }],
    },
    {
      role: 'help',
      submenu: [
        { label: 'my-OpenGotha project on GitHub', click: openHelp },
        { label: 'Original OpenGotha on GitHub', click: openUpstream },
        { type: 'separator' },
        { label: `About my-OpenGotha ${app.getVersion()}`, click: showAbout },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

module.exports = { buildMenu };
