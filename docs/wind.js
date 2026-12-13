(function(){
var CELL=8,KM=1.852,OA=240,KS=0.045,D=null,T=0,on=false,cv,cx,ov,ox,raf=null,W=0,H=0,fw=0,fh=0,fu,fv,fm,P=[],tmr=null,last=0,LM=null,LD=null,HELD=null;
var ST=[[0,98,110,190],[10,62,128,196],[20,56,172,170],[35,78,184,84],[45,185,200,60],[55,238,170,55],[62,238,110,50],[70,218,60,100],[85,170,60,160],[100,120,70,170]];
var LUT=[];
for(var i=0;i<=110;i++){var a=ST[0],b=ST[ST.length-1];
 for(var j=0;j<ST.length-1;j++){if(i>=ST[j][0]&&i<=ST[j+1][0]){a=ST[j];b=ST[j+1];break;}}
 var t=i>=b[0]?1:(i-a[0])/(b[0]-a[0]);
 LUT.push([1,2,3].map(function(q){return Math.round(a[q]+(b[q]-a[q])*t);}));}

// ===== حالة شريط الزمن =====
var playing=false,dragging=false,wasPlaying=false,dragTimer=0,lastPlay=0,lastLabel='';
var DAY_MS=86400000,TZ=3600000; // توقيت الجزائر UTC+1
var DAYS_AR=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
var LEG_OFF=14,LEG_VALS=[0,10,20,35,55,70,100];
var IC_PLAY='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;fill:currentColor;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><path d="M7 5v14l12-7z"/></svg>';
var IC_PAUSE='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:24px;height:24px;fill:currentColor;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';

function mercY(lat){var s=Math.sin(lat*Math.PI/180);s=Math.max(-0.9999,Math.min(0.9999,s));return 0.5-Math.log((1+s)/(1-s))/(4*Math.PI);}

var su=0,sv=0,se=0;
function samp(la,lo){
 var nx=D.nx,ny=D.ny,x=(lo-D.lon0)/D.dlon,y=(la-D.lat0)/D.dlat;
 if(x<0||y<0||x>nx-1||y>ny-1)return false;
 var x0=Math.min(nx-2,x|0),y0=Math.min(ny-2,y|0),fx=x-x0,fy=y-y0,k=y0*nx+x0,U=D.U[T],V=D.V[T];
 su=(U[k]*(1-fx)+U[k+1]*fx)*(1-fy)+(U[k+nx]*(1-fx)+U[k+nx+1]*fx)*fy;
 sv=(V[k]*(1-fx)+V[k+1]*fx)*(1-fy)+(V[k+nx]*(1-fx)+V[k+nx+1]*fx)*fy;
 se=Math.min(x,y,nx-1-x,ny-1-y);
 return true;
}
function lonRange(){return [map.containerPointToLatLng(L.point(0,0)).lng,map.containerPointToLatLng(L.point(W,0)).lng];}
function field(){
 fw=Math.ceil(W/CELL)+2;fh=Math.ceil(H/CELL)+2;
 fu=new Float32Array(fw*fh);fv=new Float32Array(fw*fh);fm=new Uint8Array(fw*fh);
 var lr=lonRange();
 for(var j=0;j<fh;j++){
  var la=map.containerPointToLatLng(L.point(0,j*CELL)).lat;
  for(var i=0;i<fw;i++){
   var lo=lr[0]+(lr[1]-lr[0])*(i*CELL)/W;
   if(samp(la,lo)){var k=j*fw+i;fu[k]=su;fv[k]=sv;fm[k]=1;}
  }
 }
}
function drawOverlay(){
 var sc=4,w=Math.ceil(W/sc),h=Math.ceil(H/sc);
 ov.width=w;ov.height=h;
 var img=ox.createImageData(w,h),d=img.data,lr=lonRange();
 for(var j=0;j<h;j++){
  var la=map.containerPointToLatLng(L.point(0,j*sc)).lat;
  for(var i=0;i<w;i++){
   var lo=lr[0]+(lr[1]-lr[0])*(i*sc)/W;
   if(!samp(la,lo))continue;
   var s=Math.sqrt(su*su+sv*sv),c=LUT[Math.min(110,Math.round(s))],q=(j*w+i)*4;
   d[q]=c[0];d[q+1]=c[1];d[q+2]=c[2];d[q+3]=Math.round(OA*Math.min(1,se/1.2));
  }
 }
 ox.putImageData(img,0,0);
 ov.style.width=W+'px';ov.style.height=H+'px';
}
function rst(p){
 for(var n=0;n<8;n++){
  p.x=Math.random()*W;p.y=Math.random()*H;
  if(fm[((p.y/CELL)|0)*fw+((p.x/CELL)|0)])break;
 }
 p.a=50+Math.random()*60;
}
function frame(t){
 var dt=Math.min(50,t-last);last=t;
 if(dt>0){
  var f=dt/16.7;
  cx.globalCompositeOperation='destination-in';
  cx.fillStyle='rgba(0,0,0,'+Math.pow(0.91,f).toFixed(3)+')';
  cx.fillRect(0,0,W,H);
  cx.globalCompositeOperation='source-over';
  cx.strokeStyle='rgba(255,255,255,0.8)';cx.lineWidth=1;cx.lineCap='round';
  cx.beginPath();
  for(var n=0;n<P.length;n++){
   var p=P[n];
   if(p.a<=0){rst(p);continue;}
   var gx=p.x/CELL,gy=p.y/CELL,i=gx|0,j=gy|0;
   if(gx<0||gy<0||i>=fw-1||j>=fh-1){rst(p);continue;}
   var k=j*fw+i;
   if(!(fm[k]&&fm[k+1]&&fm[k+fw]&&fm[k+fw+1])){rst(p);continue;}
   var ax=gx-i,ay=gy-j,
   u=(fu[k]*(1-ax)+fu[k+1]*ax)*(1-ay)+(fu[k+fw]*(1-ax)+fu[k+fw+1]*ax)*ay,
   v=(fv[k]*(1-ax)+fv[k+1]*ax)*(1-ay)+(fv[k+fw]*(1-ax)+fv[k+fw+1]*ax)*ay,
   X=p.x+u*KS*f,Y=p.y-v*KS*f;
   cx.moveTo(p.x,p.y);cx.lineTo(X,Y);p.x=X;p.y=Y;p.a-=f;
  }
  cx.stroke();
 }
 raf=requestAnimationFrame(frame);
}
function stopAnim(){if(raf)cancelAnimationFrame(raf);raf=null;}
function clearXf(){
 if(cv){cv.style.transition='none';cv.style.transform='';}
 if(ov){ov.style.transition='none';ov.style.transform='';}
}
// الصورة تتبع الخريطة أثناء التحريك والزوم دون إعادة رسم
function track(anim,zoom,center){
 if(!HELD||!cv||!ov)return;
 var c=map.getContainer(),Wc=c.clientWidth,Hc=c.clientHeight;
 var z=(zoom!==undefined)?zoom:map.getZoom(),ctr=center||map.getCenter();
 var s2=256*Math.pow(2,z),tlx=(ctr.lng+180)/360*s2-Wc/2,tly=mercY(ctr.lat)*s2-Hc/2,sc=s2/HELD.s;
 var tx=HELD.ox*sc-tlx,ty=HELD.oy*sc-tly;
 var tr=anim?'transform 0.25s cubic-bezier(0,0,0.25,1)':'none';
 var t='translate('+tx+'px,'+ty+'px) scale('+sc+')';
 cv.style.transition=tr;ov.style.transition=tr;
 cv.style.transform=t;ov.style.transform=t;
}
function hide(){stopAnim();clearXf();if(cv)cv.style.display='none';if(ov)ov.style.display='none';HELD=null;}
function start(){
 if(!D)return;stopAnim();clearXf();
 var sz=map.getSize();W=sz.x;H=sz.y;
 var dpr=Math.min(2,window.devicePixelRatio||1);
 cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
 cx.setTransform(dpr,0,0,dpr,0,0);
 cv.style.width=W+'px';cv.style.height=H+'px';cv.style.display='block';
 cx.clearRect(0,0,W,H);
 var zf=Math.min(1,Math.max(0,(map.getZoom()-8)/4));
 ov.style.opacity=(1-0.72*zf).toFixed(2);
 field();drawOverlay();ov.style.display='block';
 var tl=map.containerPointToLatLng([0,0]),s0=256*Math.pow(2,map.getZoom());
 HELD={s:s0,ox:(tl.lng+180)/360*s0,oy:mercY(tl.lat)*s0};
 var n=Math.min(2500,Math.round(W*H/250*(1-0.6*zf)));P=[];
 for(var i=0;i<n;i++){var p={};rst(p);P.push(p);}
 last=performance.now();raf=requestAnimationFrame(frame);
}
function later(){clearTimeout(tmr);tmr=setTimeout(function(){if(on)start();},120);}

// ===== شريط الزمن بأسلوب Windy =====
function tMs(i){return Date.parse(D.times[i]+'Z');}
function hourLabel(ms){
 var h=Math.round(ms/3600000)*3600000,dt=new Date(h+TZ),hh=dt.getUTCHours();
 return (hh<10?'0':'')+hh+':00';
}
function updateTime(){
 var bub=document.getElementById('wbub'),hd=document.getElementById('whd');
 if(!D||!bub||!hd)return;
 var n=D.times.length,base=tMs(0),total=tMs(n-1)-base;
 var fr=total>0?(tMs(T)-base)/total:0;
 fr=Math.max(0,Math.min(1,fr));
 hd.style.left=(fr*100).toFixed(2)+'%';
 var s=hourLabel(tMs(T));
 if(s!==lastLabel){bub.textContent=s;lastLabel=s;}
}
function renderDays(){
 var track=document.getElementById('wtrack'),days=document.getElementById('wdays');
 if(!D||!track||!days)return;
 var w=track.clientWidth;if(!w)return;
 var n=D.times.length,base=tMs(0),endMs=tMs(n-1),total=endMs-base;
 if(!(total>0))return;
 days.innerHTML='';
 var k0=Math.floor((base+TZ)/DAY_MS),k1=Math.floor((endMs+TZ)/DAY_MS);
 for(var k=k0;k<=k1;k++){
  var s=Math.max(k*DAY_MS-TZ,base),e=Math.min((k+1)*DAY_MS-TZ,endMs);
  if(e<=s)continue;
  var el=document.createElement('div');
  el.className='wday'+(((k-k0)%2)?' alt':'');
  el.style.left=((s-base)/total*100).toFixed(2)+'%';
  el.style.width=((e-s)/total*100).toFixed(2)+'%';
  var px=(e-s)/total*w,dd=new Date(k*DAY_MS);
  if(px>=84)el.textContent=DAYS_AR[dd.getUTCDay()]+' '+dd.getUTCDate();
  else if(px>=28)el.textContent=String(dd.getUTCDate());
  days.appendChild(el);
 }
}
function syncPlay(){var b=document.getElementById('wPlay');if(b)b.innerHTML=playing?IC_PAUSE:IC_PLAY;}
function redraw(){if(!on||!D)return;field();drawOverlay();}
function schedDrag(){
 if(dragTimer)return;
 dragTimer=setTimeout(function(){dragTimer=0;redraw();},110);
}
function nearestIdx(ms){
 var n=D.times.length,best=0,bd=1e18;
 for(var i=0;i<n;i++){var d=Math.abs(tMs(i)-ms);if(d<bd){bd=d;best=i;}}
 return best;
}
function setFromX(cx0){
 if(!D)return;
 var trk=document.getElementById('wtrack'),r=trk.getBoundingClientRect();
 if(!r.width)return;
 var fr=Math.max(0,Math.min(1,(cx0-r.left)/r.width));
 var n=D.times.length,base=tMs(0),total=tMs(n-1)-base;
 var idx=nearestIdx(base+fr*total);
 if(idx!==T){T=idx;updateTime();schedDrag();}
}
function endDrag(){
 if(!dragging)return;
 dragging=false;playing=wasPlaying;syncPlay();
 clearTimeout(dragTimer);dragTimer=0;redraw();
}
function playTick(now){
 if(on&&playing&&!dragging&&D&&now-lastPlay>700){
  lastPlay=now;
  T=(T+1)%D.times.length;
  updateTime();redraw();
 }
 requestAnimationFrame(playTick);
}
function buildLegend(){
 var off=LEG_OFF,parts=[ 'rgb('+ST[0][1]+','+ST[0][2]+','+ST[0][3]+') 0%' ];
 for(var i=0;i<ST.length;i++){
  parts.push('rgb('+ST[i][1]+','+ST[i][2]+','+ST[i][3]+') '+(off+ST[i][0]/100*(100-off)).toFixed(1)+'%');
 }
 var h='<div class="wl" style="background:linear-gradient(to right,'+parts.join(',')+')"><span class="u">km/h</span>';
 for(var j=0;j<LEG_VALS.length;j++){
  var v=LEG_VALS[j],x=off+v/100*(100-off),last=(j===LEG_VALS.length-1);
  h+='<span style="left:'+x.toFixed(1)+'%;transform:translateX('+(last?'-100%':'-50%')+');'+(last?'margin-left:-6px':'')+'">'+v+'</span>';
 }
 return h+'</div>';
}

function syncL(){
 if(!LM||!LD)return;
 LM.invalidateSize(false);
 LM.setView(map.getCenter(),map.getZoom(),{animate:false,reset:true});
}
function labelsOn(){
 try{
  if(!LM){
   LD=document.createElement('div');
   LD.style.cssText='position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:452;background:transparent';
   map.getContainer().appendChild(LD);
   LM=L.map(LD,{zoomControl:false,attributionControl:false,dragging:false,touchZoom:false,scrollWheelZoom:false,doubleClickZoom:false,boxZoom:false,keyboard:false,tap:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false,inertia:false,zoomSnap:map.options.zoomSnap,zoomDelta:map.options.zoomDelta});
   LD.style.background='transparent';
   L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19}).addTo(LM);
  }
  LD.style.display='block';LD.style.visibility='visible';syncL();
 }catch(e){}
}
function labelsOff(){if(LD)LD.style.display='none';}
function load(cb){
 fetch('wind_latest.json?t='+Date.now()).then(function(r){return r.json();}).then(function(j){
  D=j;D.nx=j.lons.length;D.ny=j.lats.length;D.lon0=j.lons[0];D.lat0=j.lats[0];
  D.dlon=j.lons[1]-j.lons[0];D.dlat=j.lats[1]-j.lats[0];
  var n=D.nx*D.ny;D.U=[];D.V=[];
  for(var t=0;t<j.times.length;t++){
   var u=new Float32Array(n),v=new Float32Array(n);
   for(var i=0;i<j.points.length;i++){
    var p=j.points[i],a=p.d[t]*Math.PI/180,s=p.s[t]*KM;
    u[i]=-s*Math.sin(a);v[i]=-s*Math.cos(a);
   }
   D.U.push(u);D.V.push(v);
  }
  var now=Date.now();T=0;
  j.times.forEach(function(s,i){if(Date.parse(s+'Z')<=now)T=i;});
  renderDays();updateTime();cb();
 }).catch(function(){var bb=document.getElementById('wbub');if(bb)bb.textContent='تعذر التحميل';});
}

// ===== لوحة الرياح: أسفل الشاشة بنفس نمط بقية اللوحات =====
var css=document.createElement('style');
css.textContent=
'#wtl{position:relative;display:flex;direction:ltr;height:56px;margin-top:44px}'+
'#wpan #wPlay{flex:0 0 56px;width:56px;height:56px;padding:0;border:0;border-radius:12px 0 0 0;background:#4d4d4d;color:#fff3e2;display:flex;align-items:center;justify-content:center}'+
'#wpan #wPlay:active{background:#5d5d5d}'+
'#wtrack{position:relative;flex:1;min-width:0;touch-action:none;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}'+
'#wtrack::before{content:"";position:absolute;left:-6px;right:-6px;top:-46px;bottom:0}'+
'#wdays{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;border-radius:0 12px 0 0;background:#4a4a4a}'+
'.wday{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;white-space:nowrap;direction:rtl;overflow:hidden}'+
'.wday.alt{background:#3a3a3a}'+
'#whd{position:absolute;top:0;bottom:0;left:0;width:0;pointer-events:none}'+
'#wline{position:absolute;top:0;bottom:0;left:-1.5px;width:3px;background:rgba(214,158,10,.92)}'+
'#wknob{position:absolute;left:-14px;top:50%;margin-top:-14px;width:28px;height:28px;box-sizing:border-box;border-radius:50%;background:#d4980a;border:3px solid #fff3e2;box-shadow:0 2px 6px rgba(0,0,0,.45)}'+
'#wbub{position:absolute;bottom:100%;left:0;transform:translateX(-50%);margin-bottom:8px;background:#d4980a;color:#fff;font-size:17px;line-height:1;font-weight:500;padding:6px 14px;border-radius:10px;white-space:nowrap;direction:ltr;box-shadow:0 2px 6px rgba(0,0,0,.35)}'+
'#wbub::after{content:"";position:absolute;left:50%;top:100%;margin-left:-8px;border-style:solid;border-width:8px 8px 0 8px;border-color:#d4980a transparent transparent transparent}'+
'#wleg .wl{position:relative;height:28px;direction:ltr;border-radius:0 0 12px 12px;overflow:hidden}'+
'#wleg .wl span{position:absolute;top:0;line-height:28px;font-size:12.5px;font-weight:600;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.75);white-space:nowrap}'+
'#wleg .wl span.u{left:8px;font-size:12px;font-weight:500}'+
'body.wp-open .leaflet-bottom{bottom:calc(250px + env(safe-area-inset-bottom,0px))}';
document.head.appendChild(css);

var box=document.createElement('div');
box.innerHTML='<div id="wbtn">رياح</div>'
+'<div id="wpan" class="box" style="display:none;position:fixed!important;left:50%!important;right:auto!important;top:auto!important;bottom:88px!important;margin:0!important;transform:translateX(-50%);width:min(94vw,400px);box-sizing:border-box;z-index:1001;padding:6px 8px;font-size:12px">'
+'<div id="wtl"><button id="wPlay" aria-label="تشغيل / إيقاف">'+IC_PLAY+'</button>'
+'<div id="wtrack"><div id="wdays"></div><div id="whd"><div id="wbub">--:--</div><div id="wline"></div><div id="wknob"></div></div></div></div>'
+'<div id="wleg">'+buildLegend()+'</div></div>';
document.body.appendChild(box);

ov=document.createElement('canvas');
ov.style.cssText='position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;z-index:449;display:none';
map.getContainer().appendChild(ov);ox=ov.getContext('2d');
cv=document.createElement('canvas');
cv.style.cssText='position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;z-index:450;display:none';
map.getContainer().appendChild(cv);cx=cv.getContext('2d');

document.getElementById('wbtn').onclick=function(){
 var pan=document.getElementById('wpan'),btn=document.getElementById('wbtn');
 if(!on){on=true;pan.style.display='block';btn.style.background='rgba(30,110,200,.95)';
  document.body.classList.add('wp-open');
  labelsOn();
  if(D){renderDays();updateTime();start();}else load(start);
 }else{on=false;playing=false;syncPlay();pan.style.display='none';btn.style.background='rgba(15,30,50,.88)';
  document.body.classList.remove('wp-open');
  hide();labelsOff();}
};
document.getElementById('wPlay').onclick=function(){playing=!playing;syncPlay();};
var trk=document.getElementById('wtrack');
trk.addEventListener('pointerdown',function(e){
 if(!D)return;
 dragging=true;wasPlaying=playing;playing=false;syncPlay();
 try{trk.setPointerCapture(e.pointerId);}catch(er){}
 setFromX(e.clientX);
 e.preventDefault();
});
trk.addEventListener('pointermove',function(e){if(dragging){setFromX(e.clientX);e.preventDefault();}});
trk.addEventListener('pointerup',endDrag);
trk.addEventListener('pointercancel',endDrag);
window.addEventListener('resize',function(){if(on)renderDays();});
requestAnimationFrame(playTick);
if(window.L&&L.DomEvent){
 L.DomEvent.disableClickPropagation(document.getElementById('wpan'));
 L.DomEvent.disableScrollPropagation(document.getElementById('wpan'));
}

// أثناء التحريك: نوقف الحركة ونُبقي الصورة ظاهرة تتبع الخريطة
map.on('movestart zoomstart',function(){
 if(!on)return;
 stopAnim();
 if(LD)LD.style.visibility='hidden';
});
map.on('move zoom',function(){if(on)track(false);});
map.on('zoomanim',function(e){if(on)track(true,e.zoom,e.center);});
// بعد التوقف: نعيد الرسم بدقة كاملة وتعود الأسماء
map.on('moveend zoomend',function(){
 if(!on)return;
 try{syncL();if(LD)LD.style.visibility='visible';}catch(e){}
 later();
});
map.on('resize',function(){if(on){clearXf();later();}});
})();
