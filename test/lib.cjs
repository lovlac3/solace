const {chromium}=require(process.env.PLAYWRIGHT||'/opt/node22/lib/node_modules/playwright'),http=require('http'),fs=require('fs'),path=require('path')
const ROOT=process.env.ROOT||path.join(__dirname,'../test-dist')
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'}
exports.serve=()=>new Promise(r=>{const s=http.createServer((q,a)=>{let p=q.url.split('?')[0];if(!p.startsWith('/solace/')){a.writeHead(404);return a.end()}p=p.slice(7);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p);if(!fs.existsSync(f)){a.writeHead(404);return a.end()}a.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});a.end(fs.readFileSync(f))}).listen(0,()=>r({url:`http://localhost:${s.address().port}/solace/`,close:()=>s.close()}))})
exports.launch=()=>chromium.launch()
exports.start=async(o={})=>{const own=!o.b,b=o.b||await chromium.launch(),s=await exports.serve()
 const c=await b.newContext({viewport:{width:360,height:740},deviceScaleFactor:o.dpr||2,hasTouch:true,isMobile:true,serviceWorkers:o.sw?'allow':'block',permissions:['clipboard-read','clipboard-write']})
 const p=await c.newPage();p.setDefaultTimeout(4000);const errs=[];p.on('pageerror',e=>{const m=String(e.stack||e);if(!m.includes("'serviceWorker' property"))errs.push(m)});p.on('console',m=>{if(m.type()==='error'&&!o.quiet)errs.push('console: '+m.text()+' '+(m.location()?.url||''))})
 const ready=async()=>{await p.waitForSelector('body.up');await p.waitForFunction(()=>window.__t?.app.active)}
 await p.goto(s.url);await ready()
 const cdp=await c.newCDPSession(p);const pts=new Map()
 const send=(type)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[...pts].map(([id,q])=>({x:q[0],y:q[1],id}))})
 const T={down:(id,x,y)=>{pts.set(id,[x,y]);return send('touchStart')},move:(id,x,y)=>{pts.set(id,[x,y]);return send('touchMove')},up:id=>{const q=pts.get(id);pts.delete(id);return cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:pts.size?[{x:q[0],y:q[1],id}]:[]})}}
 const mid=async sel=>{const r=await p.locator(sel).first().boundingBox();if(!r)throw Error('no box '+sel);return[r.x+r.width/2,r.y+r.height/2]}
 const tap=async sel=>{const[x,y]=await mid(sel);await p.touchscreen.tap(x,y)}
 const wait=ms=>p.waitForTimeout(ms)
 const text=()=>p.evaluate(()=>__t.app.view.state.doc.toString())
 const sel=()=>p.evaluate(()=>{const s=__t.app.view.state.selection.main;return[s.from,s.to]})
 const key=k=>tap(`#kb .k[data-k="${k}"]`)
 const sym=k=>p.evaluate(k=>{const e=[...document.querySelectorAll('.strip .sy')].find(e=>e.dataset.s===k);e.scrollIntoView({inline:'center'});const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]},k).then(([x,y])=>p.touchscreen.tap(x,y))
 const hold=async(sel,ms)=>{const[x,y]=await mid(sel);await T.down(9,x,y);await wait(ms);await T.up(9);await wait(40)}
 const dbl=async sel=>{const[x,y]=await mid(sel);await p.touchscreen.tap(x,y);await p.touchscreen.tap(x,y);await wait(30)}
 const flick=async(sel,dx,dy)=>{const[x,y]=await mid(sel);await T.down(9,x,y);await T.move(9,x+dx,y+dy);await T.up(9)}
 const at=async n=>{await p.evaluate(n=>__t.app.view.dispatch({selection:{anchor:n}}),n);await wait(220)}
 const cmd=async n=>{await tap('[aria-label="open a file"]');await p.locator('#quick input').fill('>'+n);await tap('.qi');await wait(40)}
 const open=(path,text)=>p.evaluate(async([path,text])=>{const {app,openFile}=__t;if(text!==null)app.files.set(path,{path,text});openFile(path)},[path,text??null])
 const setDoc=(t,at)=>p.evaluate(([t,at])=>{const v=__t.app.view;v.dispatch({changes:{from:0,to:v.state.doc.length,insert:t},selection:{anchor:at??0},annotations:__t.cm.oneStep})},[t,at])
 return{ready,hold,dbl,flick,at,cmd,b,s,c,p,cdp,errs,T,mid,tap,wait,text,sel,key,sym,open,setDoc,shot:n=>p.screenshot({path:`/tmp/t/${n}.jpg`,type:'jpeg',quality:80}),stop:async()=>{own?await b.close():await c.close();s.close()}}}
