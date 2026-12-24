'use strict';
const { app, BrowserWindow, protocol, net, dialog, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { ORIGIN, appURL, assetPath, windowOpenDecision, permissionAllowed } = require('./policy.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'portal01',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
// A separate profile keeps this prototype independent from production/browser data.
app.setPath('userData', path.join(app.getPath('appData'), 'Portal01-Preview'));
const root = app.isPackaged ? path.join(process.resourcesPath,'web') : path.resolve(__dirname,'..','staged-web');
const SAFE_PREFERENCES = {nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true};
const windows = new Set();
const UNSAVED_DIALOG = {type:'warning',title:'Portal01 Preview',message:'저장되지 않은 변경 내용이 있습니다.',
  detail:'저장하지 않고 닫으면 마지막 저장 이후의 변경 내용이 사라질 수 있습니다.',buttons:['계속 편집','저장하지 않고 닫기'],defaultId:0,cancelId:0,noLink:true};
function createWindow(url = ORIGIN + '/portal01/') {
  const win = new BrowserWindow({width:1440,height:960,minWidth:900,minHeight:600,show:false,
    title:'Portal01 Preview',webPreferences:{...SAFE_PREFERENCES}});
  windows.add(win); win.on('closed',()=>windows.delete(win));
  win.once('ready-to-show',()=>win.show());
  win.loadURL(url);
  return win;
}
// Every web contents (main window, app-filled child windows, Insight detail) gets the same policy,
// so a child window cannot open or navigate further than the main window.
function harden(contents) {
  contents.on('will-frame-navigate',(event,details)=>{
    if(details?.isMainFrame && !appURL(details.url))event.preventDefault();
  });
  contents.on('will-navigate',(event,target)=>{if(!appURL(target))event.preventDefault();});
  contents.on('will-attach-webview',event=>event.preventDefault());
  // Electron cancels a close silently when the page reports unsaved changes (beforeunload), which looks like a frozen window. Ask instead.
  contents.on('will-prevent-unload',event=>{
    const win=BrowserWindow.fromWebContents(contents),options=UNSAVED_DIALOG;
    if((win?dialog.showMessageBoxSync(win,options):dialog.showMessageBoxSync(options))===1)event.preventDefault();
  });
  contents.setWindowOpenHandler(details=>{
    const decision=windowOpenDecision(details);
    if(decision==='external'){shell.openExternal(details.url).catch(()=>{});return {action:'deny'};}
    if(decision==='detail')return {action:'allow',overrideBrowserWindowOptions:{width:1200,height:850,webPreferences:{...SAFE_PREFERENCES}}};
    // Empty window the app fills itself (shell "별도 창", Write Studio new tab, PM WBS dashboard).
    // Size comes from the page's window features; navigation stays limited to the app origin.
    if(decision==='blank')return {action:'allow',overrideBrowserWindowOptions:{minWidth:640,minHeight:480,title:'Portal01 Preview',webPreferences:{...SAFE_PREFERENCES}}};
    return {action:'deny'};
  });
}
app.on('web-contents-created',(_event,contents)=>harden(contents));
app.whenReady().then(async()=>{
  protocol.handle('portal01', async request=>{
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
    try { return await net.fetch(pathToFileURL(await assetPath(root,request.url)).href); }
    catch { return new Response('Not found',{status:404}); }
  });
  // Only folder write access to folders picked in the OS dialog and clipboard text writing are allowed.
  const ses=session.defaultSession;
  ses.setPermissionRequestHandler((_wc,permission,callback,details)=>callback(permissionAllowed(permission,details?.requestingUrl)));
  ses.setPermissionCheckHandler((_wc,permission,requestingOrigin)=>permissionAllowed(permission,requestingOrigin));
  createWindow();
  app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow();});
}).catch(error=>{dialog.showErrorBox('Portal01 Preview',error.message);app.quit();});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
