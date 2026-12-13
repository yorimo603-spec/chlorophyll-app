(function(){
var CELL=8,KM=1.852,OA=240,KS=0.045,D=null,T=0,on=false,cv,cx,ov,ox,raf=null,W=0,H=0,fw=0,fh=0,fu,fv,fm,P=[],tmr=null,last=0,LM=null,LD=null,HELD=null;
var ST=[[0,98,110,190],[10,62,128,196],[20,56,172,170],[35,78,184,84],[45,185,200,60],[55,238,170,55],[62,238,110,50],[70,218,60,100],[85,170,60,160],[100,120,70,170]];
var LUT=[];
for(var i=0;i<=110;i++){var a=ST[0],b=ST[ST.length-1];
 for(var j=0;j<ST.length-1;j++){if(i>=ST[j][0]&&i<=ST[j+1][0]){a=ST[j];b=ST[j+1];break;}}
 var t=i>=b[0]?1:(i-a[0])/(b[0]-a[0]);
 LUT.push([1,2,3].map(function(q){return Math.round(a[q]+(b[q]-a[q])*t);}));}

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
function lab(){
 document.getElementById('wlab').textContent=new Date(Date.parse(D.times[T]+'Z')).toLocaleString('ar-DZ',{weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false});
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
  lab();cb();
 }).catch(function(){document.getElementById('wlab').textContent='تعذر التحميل';});
}

// ===== لوحة الرياح: أسفل الشاشة بنفس نمط بقية اللوحات =====
var ARW_L='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M15 6l-6 6 6 6"/></svg>';
var ARW_R='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M9 6l6 6-6 6"/></svg>';
var b=document.createElement('div');
b.innerHTML='<div id="wbtn">رياح</div>'
+'<div id="wpan" class="box" style="display:none;position:fixed!important;left:50%!important;right:auto!important;top:auto!important;bottom:88px!important;margin:0!important;transform:translateX(-50%);width:min(94vw,400px);box-sizing:border-box;z-index:1001;padding:6px 8px;font-size:12px">'
+'<div style="text-align:center;font-size:11px">سرعة الرياح (km/h)</div>'
+'<div style="height:9px;border-radius:4px;margin:3px 0 1px;background:linear-gradient(to right,rgb(98,110,190) 0%,rgb(62,128,196) 10%,rgb(56,172,170) 20%,rgb(78,184,84) 35%,rgb(185,200,60) 45%,rgb(238,170,55) 55%,rgb(238,110,50) 62%,rgb(218,60,100) 70%,rgb(170,60,160) 85%,rgb(120,70,170) 100%)"></div>'
+'<div style="font-size:10px;display:flex;justify-content:space-between;direction:ltr"><span>0</span><span>20</span><span>40</span><span>60</span><span>80</span><span>100</span></div>'
+'<div style="display:flex;align-items:center;justify-content:space-between;direction:ltr;margin-top:4px">'
+'<button id="wprev" aria-label="السابق" style="flex:0 0 56px;padding:6px 0;display:flex;align-items:center;justify-content:center">'+ARW_L+'</button>'
+'<span id="wlab" style="font-size:12px">...</span>'
+'<button id="wnext" aria-label="التالي" style="flex:0 0 56px;padding:6px 0;display:flex;align-items:center;justify-content:center">'+ARW_R+'</button></div></div>';
document.body.appendChild(b);

ov=document.createElement('canvas');
ov.style.cssText='position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;z-index:449;display:none';
map.getContainer().appendChild(ov);ox=ov.getContext('2d');
cv=document.createElement('canvas');
cv.style.cssText='position:absolute;left:0;top:0;pointer-events:none;transform-origin:0 0;z-index:450;display:none';
map.getContainer().appendChild(cv);cx=cv.getContext('2d');

document.getElementById('wbtn').onclick=function(){
 var pan=document.getElementById('wpan'),btn=document.getElementById('wbtn');
 if(!on){on=true;pan.style.display='block';btn.style.background='rgba(30,110,200,.95)';
  labelsOn();
  if(D)start();else load(start);
 }else{on=false;pan.style.display='none';btn.style.background='rgba(15,30,50,.88)';hide();labelsOff();}
};
document.getElementById('wprev').onclick=function(){if(!D)return;T=Math.max(0,T-1);lab();field();drawOverlay();};
document.getElementById('wnext').onclick=function(){if(!D)return;T=Math.min(D.times.length-1,T+1);lab();field();drawOverlay();};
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
