const { contextBridge, ipcRenderer } = require('electron');

const call = async (name, ...args) => {
  const r = await ipcRenderer.invoke(name, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

contextBridge.exposeInMainWorld('api', {
  call,
  onFortschritt: (fn) => ipcRenderer.on('fortschritt', (_e, d) => fn(d)),
});
