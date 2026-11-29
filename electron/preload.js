'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * The renderer never receives Node or `require`. Only this narrow, enumerated
 * surface crosses the isolation boundary.
 */
contextBridge.exposeInMainWorld('og', {
  info: () => ipcRenderer.invoke('app:info'),
  authSession: () => ipcRenderer.invoke('auth:session'),
  authLogin: (payload) => ipcRenderer.invoke('auth:login', payload),
  authLogout: () => ipcRenderer.invoke('auth:logout'),
  authChangePassword: (payload) => ipcRenderer.invoke('auth:change-password', payload),
  aclState: () => ipcRenderer.invoke('acl:state'),
  aclUsers: () => ipcRenderer.invoke('acl:users'),
  aclCreateUser: (payload) => ipcRenderer.invoke('acl:create-user', payload),
  aclUpdateUser: (payload) => ipcRenderer.invoke('acl:update-user', payload),
  aclResetPassword: (payload) => ipcRenderer.invoke('acl:reset-password', payload),
  aclSetCapability: (payload) => ipcRenderer.invoke('acl:set-capability', payload),
  joinCreate: (payload) => ipcRenderer.invoke('join:create', payload),
  joinList: (status) => ipcRenderer.invoke('join:list', status),
  joinApprove: (payload) => ipcRenderer.invoke('join:approve', payload),
  joinReject: (payload) => ipcRenderer.invoke('join:reject', payload),
  tournamentRegister: (payload) => ipcRenderer.invoke('tournament:register', payload),
  tournamentAccess: (payload) => ipcRenderer.invoke('tournament:access', payload),
  tournamentAssignStaff: (payload) => ipcRenderer.invoke('tournament:assign-staff', payload),
  tournamentRemoveStaff: (payload) => ipcRenderer.invoke('tournament:remove-staff', payload),
  tournamentRequestEntry: (payload) => ipcRenderer.invoke('tournament:request-entry', payload),
  tournamentSetEntry: (payload) => ipcRenderer.invoke('tournament:set-entry', payload),
  tournamentAddEntry: (payload) => ipcRenderer.invoke('tournament:add-entry', payload),
  tournamentCreateTeam: (payload) => ipcRenderer.invoke('tournament:create-team', payload),
  tournamentUpdateTeam: (payload) => ipcRenderer.invoke('tournament:update-team', payload),
  tournamentDeleteTeam: (payload) => ipcRenderer.invoke('tournament:delete-team', payload),
  tournamentAddTeamMember: (payload) => ipcRenderer.invoke('tournament:add-team-member', payload),
  tournamentRemoveTeamMember: (payload) => ipcRenderer.invoke('tournament:remove-team-member', payload),
  directoryList: () => ipcRenderer.invoke('directory:list'),
  openTournament: () => ipcRenderer.invoke('tournament:open'),
  saveTournament: (payload) => ipcRenderer.invoke('tournament:save', payload),
  openDataFolder: () => ipcRenderer.invoke('app:open-data-folder'),
  quit: () => ipcRenderer.invoke('app:quit'),
  saveExport: (payload) => ipcRenderer.invoke('export:save', payload),
  importDatabase: () => ipcRenderer.invoke('players:import'),
  autosave: (payload) => ipcRenderer.invoke('autosave:write', payload),
  clearAutosave: () => ipcRenderer.invoke('autosave:clear'),
  checkRecovery: () => ipcRenderer.invoke('recovery:check'),
  discardRecovery: () => ipcRenderer.invoke('recovery:discard'),
  audit: (entry) => ipcRenderer.invoke('audit:append', entry),
  auditTail: (count) => ipcRenderer.invoke('audit:tail', count),
  printHtml: (payload) => ipcRenderer.invoke('print:html', payload),
  openProjector: () => ipcRenderer.invoke('projector:open'),
  closeProjector: () => ipcRenderer.invoke('projector:close'),
  sendProjectorState: (state) => ipcRenderer.send('projector:state', state),
  onProjectorState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('projector:state', handler);
    return () => ipcRenderer.removeListener('projector:state', handler);
  },
  onMenu: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('menu:action', handler);
    return () => ipcRenderer.removeListener('menu:action', handler);
  },
  onOpenFile: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('tournament:open-file', handler);
    return () => ipcRenderer.removeListener('tournament:open-file', handler);
  },
  onImportFile: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('players:import-file', handler);
    return () => ipcRenderer.removeListener('players:import-file', handler);
  },
});
