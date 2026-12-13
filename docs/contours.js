(function(){
var D=document;
if(typeof map==='undefined'||!D.getElementById('mpanel'))return;
var KMIN=-26,KMAX=10;
var MAJORK={'-20':1,'-14':1,'-6':1,'0':1,'6':1};
var MSG='كل خط رفيع ≈ تغيّر 12٪ في الكلوروفيل — الخطوط السميكة: 0.1 / 0.2 / 0.5 / 1 / 2 ملغ/م³';
var ICON='<svg viewBox="0 0 24 24" aria-hidden="true" style="width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M2 8c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/><path d="M2 16c2.5-2.5 4.5 2.5 7 0s4.5 2.5 7 0 4.5 2.5 6 0"/></svg>';
var LBL=ICON+'<span>كنتور</span>';
var on=false,layer=null,sets={med:null,dz:null},busy=false,wasMsg=false;

function mx(lon){return (lon+180)/360;}
function my(lat){var s=Math.sin(lat*Math.PI/180);s=Math.max(-0.9999,Math.min(0.9999,s));return 0.5-Math.log((1+s)/(1-s))/(4*Math.PI);}
function chlOn(){return !!(window.chlLayer&&map.hasLayer(chlLayer));}
function fmtv(v){return v<1?v.toFixed(2):v.toFixed(1);}

if(!map.getPane('contours')){
map.createPane('contours');
map.getPane('contours').style.zIndex=420;
map.getPane('contours').style.pointerEvents='none';
}

function smooth(g,nx,ny,n){
var cur=g;
for(var p=0;p<n;p++){
var nxt=new Float32Array(cur.length);
for(var y=0;y<ny;y++){
for(var x=0;x<nx;x++){
var i=y*nx+x,v=cur[i];
if(v!==v){nxt[i]=NaN;continue;}
var sum=0,cnt=0;
for(var dy=-1;dy<=1;dy++){
var yy=y+dy;if(yy<0||yy>=ny)continue;
for(var dx=-1;dx<=1;dx++){
var xx=x+dx;if(xx<0||xx>=nx)continue;
var w=cur[yy*nx+xx];if(w!==w)continue;
sum+=w;cnt++;
}}
nxt[i]=sum/cnt;
}}
cur=nxt;
}
return cur;
}

function up2(g,nx,ny){
var NX=2*nx-1,NY=2*ny-1,o=new Float32Array(NX*NY);
for(var y=0;y<NY;y++){
var y0=y>>1,y1=(y&1)?y0+1:y0;
for(var x=0;x<NX;x++){
var x0=x>>1,x1=(x&1)?x0+1:x0;
o[y*NX+x]=(g[y0*nx+x0]+g[y0*nx+x1]+g[y1*nx+x0]+g[y1*nx+x1])/4;
}}
return {g:o,nx:NX,ny:NY};
}

var ex=0,ey=0;
function edge(e,c,r,a,b2,c2,d,L0){
if(e===0){ex=c+(L0-a)/(b2-a);ey=r;}
else if(e===1){ex=c+1;ey=r+(L0-b2)/(c2-b2);}
else if(e===2){ex=c+(L0-d)/(c2-d);ey=r+1;}
else{ex=c;ey=r+(L0-a)/(d-a);}
}

function build(pr){
var b=pr.bnd,g0=smooth(pr.grid,pr.nx,pr.ny,3);
var u=up2(g0,pr.nx,pr.ny),g=u.g,nx=u.nx,ny=u.ny;
var mn=1e9,mxv=-1e9;
for(var i=0;i<g.length;i++){var v=g[i];if(v===v){if(v<mn)mn=v;if(v>mxv)mxv=v;}}
var dLon=b.maxLon-b.minLon,dLat=b.maxLat-b.minLat;
var ox0=mx(b.minLon),oy0=my(b.maxLat);
var rowY=new Float64Array(ny);
for(var r0=0;r0<ny;r0++)rowY[r0]=my(b.maxLat-r0/(ny-1)*dLat)-oy0;
var TB=[null,[3,2],[2,1],[3,1],[0,1],[3,0,2,1],[0,2],[3,0],[3,0],[0,2],[0,1,3,2],[0,1],[3,1],[2,1],[3,2]];
function wx(x){return mx(b.minLon+x/(nx-1)*dLon)-ox0;}
function wy(y){var yf=Math.floor(y);if(yf>ny-2)yf=ny-2;if(yf<0)yf=0;return rowY[yf]+(y-yf)*(rowY[yf+1]-rowY[yf]);}
var res=[];
for(var k=KMIN;k<=KMAX;k++){
var L0=k/20;
if(L0<=mn||L0>=mxv)continue;
var arr=[];
for(var r=0;r<ny-1;r++){
for(var c=0;c<nx-1;c++){
var a=g[r*nx+c],bb=g[r*nx+c+1],cc=g[(r+1)*nx+c+1],d=g[(r+1)*nx+c];
if(a!==a||bb!==bb||cc!==cc||d!==d)continue;
var kk=(a>L0?8:0)|(bb>L0?4:0)|(cc>L0?2:0)|(d>L0?1:0);
if(kk===0||kk===15)continue;
var t=TB[kk];
for(var q=0;q<t.length;q+=2){
edge(t[q],c,r,a,bb,cc,d,L0);var x1=ex,y1=ey;
edge(t[q+1],c,r,a,bb,cc,d,L0);var x2=ex,y2=ey;
arr.push(wx(x1),wy(y1),wx(x2),wy(y2));
}}}
if(arr.length)res.push({k:k,v:Math.pow(10,L0),major:!!MAJORK[String(k)],s:new Float32Array(arr)});
}
return {ox0:ox0,oy0:oy0,lines:res};
}

function strokeSet(x,set,zs,ox,oy,W,H,zoom,labels,rect,inside){
var lines=set.lines,bx=set.ox0,by=set.oy0;
x.lineJoin='round';x.lineCap='round';
for(var li=0;li<lines.length;li++){
var Ln=lines[li],s=Ln.s,tick=0;
if(!Ln.major){
if(zoom<8){if((((Ln.k%4)+4)%4)!==0)continue;}
else if(zoom<9){if((((Ln.k%2)+2)%2)!==0)continue;}
}
x.beginPath();
for(var i=0;i<s.length;i+=4){
var x1=(s[i]+bx)*zs-ox,y1=(s[i+1]+by)*zs-oy,x2=(s[i+2]+bx)*zs-ox,y2=(s[i+3]+by)*zs-oy;
if((x1<-10&&x2<-10)||(x1>W+10&&x2>W+10)||(y1<-10&&y2<-10)||(y1>H+10&&y2>H+10))continue;
x.moveTo(x1,y1);x.lineTo(x2,y2);
if(Ln.major&&zoom>=8&&labels.length<30&&((++tick)%6===0)){
var cx=(x1+x2)/2,cy=(y1+y2)/2;
if(cx>40&&cx<W-40&&cy>30&&cy<H-30){
var okp=true;
if(rect){
var inR=(cx>=rect[0]&&cx<=rect[0]+rect[2]&&cy>=rect[1]&&cy<=rect[1]+rect[3]);
if(inR!==inside)okp=false;
}
if(okp){
for(var j=0;j<labels.length;j++){
var dx=labels[j].x-cx,dy=labels[j].y-cy;
if(dx*dx+dy*dy<16900){okp=false;break;}
}
}
if(okp)labels.push({x:cx,y:cy,t:fmtv(Ln.v)});
}
}
}
if(Ln.major){
x.strokeStyle='rgba(0,0,0,0.28)';x.lineWidth=2.4;x.stroke();
x.strokeStyle='rgba(255,255,255,0.92)';x.lineWidth=1;x.stroke();
}else{
x.strokeStyle='rgba(255,255,255,'+(zoom<8?0.22:0.32)+')';
x.lineWidth=0.5;x.stroke();
}
}
}

var CL=L.Layer.extend({
onAdd:function(m){
this._map=m;
if(!this._c){
var c=document.createElement('canvas');
c.style.position='absolute';c.style.left='0';c.style.top='0';c.style.pointerEvents='none';
this._c=c;this._x=c.getContext('2d');
}
m.getPane('contours').appendChild(this._c);
m.on('moveend resize zoomend',this._draw,this);
m.on('zoomstart',this._hide,this);
this._draw();
},
onRemove:function(m){
m.off('moveend resize zoomend',this._draw,this);
m.off('zoomstart',this._hide,this);
if(this._c.parentNode)this._c.parentNode.removeChild(this._c);
},
_hide:function(){this._c.style.visibility='hidden';},
_draw:function(){
var m=this._map;if(!m||!sets.med)return;
var sz=m.getSize(),W=sz.x,H=sz.y,dpr=Math.min(window.devicePixelRatio||1,2),c=this._c,x=this._x;
var cw=Math.round(W*dpr),ch=Math.round(H*dpr);
if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
c.style.width=W+'px';c.style.height=H+'px';
L.DomUtil.setPosition(c,m.containerPointToLayerPoint([0,0]));
x.setTransform(dpr,0,0,dpr,0,0);
x.clearRect(0,0,W,H);
var zoom=m.getZoom(),zs=256*Math.pow(2,zoom),tl=m.containerPointToLatLng([0,0]);
var ox=mx(tl.lng)*zs,oy=my(tl.lat)*zs;
var dzr=null;
if(sets.dz){
var q1=m.latLngToContainerPoint([sets.dz.b.maxLat,sets.dz.b.minLon]);
var q2=m.latLngToContainerPoint([sets.dz.b.minLat,sets.dz.b.maxLon]);
dzr=[q1.x,q1.y,q2.x-q1.x,q2.y-q1.y];
}
var labels=[];
x.save();
if(dzr){x.beginPath();x.rect(0,0,W,H);x.rect(dzr[0],dzr[1],dzr[2],dzr[3]);x.clip('evenodd');}
strokeSet(x,sets.med,zs,ox,oy,W,H,zoom,labels,dzr,false);
x.restore();
if(dzr){
x.save();
x.beginPath();x.rect(dzr[0],dzr[1],dzr[2],dzr[3]);x.clip();
strokeSet(x,sets.dz.set,zs,ox,oy,W,H,zoom,labels,dzr,true);
x.restore();
}
if(window.LAND&&LAND.ready())LAND.clip(x,m,W,H);
x.font='600 11px sans-serif';x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';
for(var k=0;k<labels.length;k++){
x.lineWidth=2.5;x.strokeStyle='rgba(0,0,0,0.55)';x.strokeText(labels[k].t,labels[k].x,labels[k].y);
x.fillStyle='#fff';x.fillText(labels[k].t,labels[k].x,labels[k].y);
}
c.style.visibility='visible';
}
});
layer=new CL();

var btn=D.createElement('button');
btn.id='mCont';
btn.style.alignItems='center';btn.style.gap='6px';
btn.innerHTML=LBL;
D.getElementById('mpanel').firstChild.appendChild(btn);

function ensure(cb){
if(busy)return;
busy=true;btn.textContent='...';
setTimeout(function(){
try{
if(!sets.med&&window.genP)sets.med=build(genP);
if(!sets.dz&&window.chlDz){var pd=prep(chlDz.d,4);sets.dz={b:pd.bnd,set:build(pd)};}
}catch(e){}
busy=false;btn.innerHTML=LBL;
if(cb)cb();
},30);
}

function redraw(){if(map.hasLayer(layer))layer._draw();sync();}

function sync(){
var mm=D.getElementById('mMod');
var inModel=!!(mm&&mm.className==='on');
var show=on&&chlOn()&&!inModel&&!!sets.med;
if(show&&!map.hasLayer(layer))layer.addTo(map);
if(!show&&map.hasLayer(layer))map.removeLayer(layer);
btn.style.display=inModel?'none':'inline-flex';
btn.className=on?'on':'';
var n=D.getElementById('mnote');
if(n&&!inModel){
if(show){n.textContent=MSG;wasMsg=true;}
else if(wasMsg){n.textContent='';wasMsg=false;}
}
if(on&&!busy&&((!sets.med&&window.genP)||(!sets.dz&&window.chlDz&&sets.med)))ensure(redraw);
}

btn.onclick=function(){
on=!on;
if(on)ensure(redraw);else sync();
};
setInterval(sync,500);
})();
