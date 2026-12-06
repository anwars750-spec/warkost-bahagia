import {brandIconURL} from '../lib/brand-icons.mjs';
// A green process exit or zero broken-image count cannot prove an audit ran.
export const PROFILE_NAMES=['desktop','android','iphone-webkit'];
export const VIEW_NAMES=['home','login','register','password-reset-request'];
const ICON_PATHS=['/favicon.ico','/favicon-32x32.png','/apple-touch-icon.png','/push-icon-192.png','/push-icon-512.png'];
export function completeHotfixAudit(receipt,sha){
  if(!receipt||receipt.publicBrokenImageCount!==0||receipt.profiles?.length!==3)return false;
  return PROFILE_NAMES.every(name=>{
    const p=receipt.profiles.find(p=>p.name===name);
    if(!p||p.status!=='COMPLETED'||(sha&&p.runtimeSHA!==sha)||p.blockedMutations?.length!==0||p.externalRequests?.length!==0)return false;
    if(p.views?.length!==4||!VIEW_NAMES.every(mode=>p.views.some(v=>v.mode===mode&&v.images?.length>0&&v.images.every(i=>i.complete&&i.width>0&&i.height>0)&&v.broken?.length===0&&v.horizontalOverflow===false)))return false;
    if(p.iconHTTP?.length!==5||!ICON_PATHS.every(path=>p.iconHTTP.some(i=>i.path===path&&i.status===200&&i.contentType?.startsWith('image/')&&i.bytes>0&&/^[a-f0-9]{64}$/.test(i.sha256))))return false;
    if(p.faviconProbe?.status!==200||p.faviconProbe.sha256!==p.iconHTTP.find(i=>i.path==='/favicon.ico').sha256)return false;
    if(p.iconDecode?.length!==5||!ICON_PATHS.every(path=>p.iconDecode.some(i=>i.url===(path==='/favicon.ico'?brandIconURL(path)+'&ui-hotfix-verify=1':brandIconURL(path))&&i.pass&&i.width>0&&i.height>0)))return false;
    if(![['icon','/favicon.ico','any'],['icon','/favicon-32x32.png','32x32'],['apple-touch-icon','/apple-touch-icon.png','180x180']].every(([rel,path,sizes])=>p.iconHeadLinks?.some(i=>i.rel===rel&&i.path===path&&i.href===brandIconURL(path)&&i.sizes===sizes)))return false;
    if(!p.cachePolicy?.versionedPushIcon||p.cachePolicy.fetchInterception!==false||!p.cachePolicy.serviceWorker?.includes('no-store')||!/no-cache|no-store|max-age=0(?:,|$)/.test(p.cachePolicy.manifest||''))return false;
    return p.emailPlaceholder==='Masukkan email atau nomor HP'&&[192,512].every(n=>p.pwaIcons?.some(i=>i.src===brandIconURL('/push-icon-'+n+'.png')&&i.sizes===n+'x'+n&&i.type==='image/png'));
  });
}
