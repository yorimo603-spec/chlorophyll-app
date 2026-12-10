(function(){
var CELL=10,K=0.06,D=null,T=0,on=false,cv,cx,raf=null,W=0,H=0,fw=0,fh=0,fu,fv,fm,P=[],tmr=null;
var ST=[[0,58,90,200],[5,40,170,230],[10,60,200,120],[15,230,220,60],[20,245,150,40],[30,230,50,50],[40,200,50,200]];
var LUT=[];
for(var i=0;i<=80;i++){var s=i/2,a=ST[0],b=ST[ST.length-1];
 for(var j=0;j<ST.length-1;j++){if(s>=ST[j][0]&&s<=ST[j+1][0]){a=ST[j];b=ST[j+1];break;}}
 var t=b[0]===a[0]?0:Math.min(1,Math.max(0,(s-a[0])/(b[0]-a[0])));
 LUT.push('rgb('+[1,2,3].map(function(q){return Math.round(a[q]+(b[q]-a[q])*t);}).join(',')+')');}

function samp(la,lo){
 var nx=D.lons.length,ny=D.lats.length;
 var x=(lo-D.lons[0])/(D.lons[1]-D.lons[0]),y=(la-D.lats[0])/(D.lats[1]-D.lats[0]);
 if(x<0||y<0||x>nx-1||y>ny-1)return null;
 var x0=Math.min(nx-2,Math.floor(x)),y0=Math.min(ny-2,Math.floor(y)),fx=x-x0,fy=y-y0,k=y0*nx+x0;
 function m(A){return (A[k]*(1-fx)+A[k+1]*fx)*(1-fy)+(A[k+nx]*(1-fx)+A[k+nx+1]*fx)*fy;}
 return [m(D.U[T]),m(D.V[T])];
}
function field(){
 fw=Math.ceil(W/CELL)+1;fh=Math.ceil(H/CELL)+1;
 fu=new Float32Array(fw*fh);fv=new Float32Array(fw*fh);fm=new Uint8Array(fw*fh);
 for(var j=0;j<fh;j++)for(var i=0;i<fw;i++){
  var ll=map.containerPointToLatLng(L.point(i*CELL,j*CELL)),r=samp(ll.lat,ll.lng);
  if(r){var k=j*fw+i;fu[k]=r[0];fv[k]=r[1];fm[k]=1;}
 }
}
function rst(p){
 for(var n=0;n<6;n++){p.x=Math.random()*W;p.y=Math.random()*H;
  if(fm[((p.y/CELL)|0)*fw+((p.x/CELL)|0)])break;}
 p.a=60+Math.random()*80;
}
function frame(){
 cx.globalCompositeOperation='destination-in';
 cx.fillStyle='rgba(0,0,0,0.95)';cx.fillRect(0,0,W,H);
 cx.globalCompositeOperation='source-over';cx.lineWidth=1.3;
 for(var n=0;n<P.length;n++){
  var p=P[n];
  if(p.x<0||p.y<0||p.x>=W||p.y>=H){rst(p);continue;}
  var k=((p.y/CELL)|0)*fw+((p.x/CELL)|0);
  if(!fm[k]||p.a--<=0){rst(p);continue;}
  var u=fu[k],v=fv[k],s=Math.sqrt(u*u+v*v);
  var X=p.x+u*K,Y=p.y-v*K;
  cx.strokeStyle=LUT[Math.min(80,(s*2)|0)];
  cx.beginPath();cx.moveTo(p.x,p.y);cx.lineTo(X,Y);cx.stroke();
  p.x=X;p.y=Y;
 }
 raf=requestAnimationFrame(frame);
}
function stopAnim(){if(raf)cancelAnimationFrame(raf);raf=null;}
function hide(){stopAnim();if(cv)cv.style.display='none';}
function start(){
 if(!D)return;stopAnim();
 var sz=map.getSize();W=sz.x;H=sz.y;cv.width=W;cv.height=H;cv.style.display='block';
 cx.clearRect(0,0,W,H);field();
 var n=Math.min(3000,Math.round(W*H/700));P=[];
 for(var i=0;i<n;i++){var p={};rst(p);P.push(p);}
 frame();
}
function later(){clearTimeout(tmr);tmr=setTimeout(function(){if(on)start();},120);}
function lab(){
 document.getElementById('wlab').textContent=new Date(Date.parse(D.times[T]+'Z')).toLocaleString('ar-DZ',{weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false});
}
function load(cb){
 fetch('wind_latest.json?t='+Date.now()).then(function(r){return r.json();}).then(function(j){
  D=j;var n=j.lons.length*j.lats.length;D.U=[];D.V=[];
  for(var t=0;t<j.times.length;t++){
   var u=new Float32Array(n),v=new Float32Array(n);
   j.points.forEach(function(p,i){var a=p.d[t]*Math.PI/180;u[i]=-p.s[t]*Math.sin(a);v[i]=-p.s[t]*Math.cos(a);});
   D.U.push(u);D.V.push(v);
  }
  var now=Date.now();T=0;
  j.times.forEach(function(s,i){if(Date.parse(s+'Z')<=now)T=i;});
  lab();cb();
 }).catch(function(){document.getElementById('wlab').textContent='تعذر التحميل';});
}

var b=document.createElement('div');
b.style.cssText='position:fixed;right:10px;top:100px;z-index:1000;font:14px sans-serif;direction:rtl;text-align:center';
b.innerHTML='<div id="wbtn" style="background:rgba(15,30,50,.88);color:#fff;padding:9px 13px;border-radius:12px;cursor:pointer">💨 رياح</div>'
+'<div id="wpan" style="display:none;margin-top:6px;background:rgba(15,30,50,.88);color:#fff;padding:8px;border-radius:12px">'
+'<div style="direction:ltr"><span id="wprev" style="cursor:pointer;padding:0 10px">◀</span><span id="wlab" style="font-size:12px">...</span><span id="wnext" style="cursor:pointer;padding:0 10px">▶</span></div>'
+'<div style="height:8px;border-radius:4px;margin:6px 0 2px;background:linear-gradient(to right,rgb(58,90,200) 0%,rgb(40,170,230) 12.5%,rgb(60,200,120) 25%,rgb(230,220,60) 37.5%,rgb(245,150,40) 50%,rgb(230,50,50) 75%,rgb(200,50,200) 100%)"></div>'
+'<div style="font-size:11px;display:flex;justify-content:space-between;direction:ltr"><span>0</span><span>20</span><span>40 kn</span></div></div>';
document.body.appendChild(b);

cv=document.createElement('canvas');
cv.style.cssText='position:absolute;left:0;top:0;pointer-events:none;z-index:450;display:none';
map.getContainer().appendChild(cv);cx=cv.getContext('2d');

document.getElementById('wbtn').onclick=function(){
 var pan=document.getElementById('wpan'),btn=document.getElementById('wbtn');
 if(!on){on=true;pan.style.display='block';btn.style.background='rgba(30,110,200,.95)';
  if(D)start();else load(start);
 }else{on=false;pan.style.display='none';btn.style.background='rgba(15,30,50,.88)';hide();}
};
document.getElementById('wprev').onclick=function(){if(!D)return;T=Math.max(0,T-1);lab();field();};
document.getElementById('wnext').onclick=function(){if(!D)return;T=Math.min(D.times.length-1,T+1);lab();field();};
map.on('movestart zoomstart',function(){if(on)hide();});
map.on('moveend zoomend resize',function(){if(on)later();});
})();
