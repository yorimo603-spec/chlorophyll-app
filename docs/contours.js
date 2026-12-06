(function(){
var D=document;
if(typeof map==='undefined'||!D.getElementById('mpanel'))return;
var LEVELS=[0.05,0.06,0.08,0.1,0.12,0.15,0.2,0.25,0.3,0.4,0.5,0.7,1,1.5,2,3];
var MAJOR={0.1:1,0.2:1,0.5:1,1:1,2:1};
var MSG='خطوط الكنتور تفصل بين قيم الكلوروفيل (ملغ/م³) — الأرقام على الخطوط السميكة';
var LBL='〰️ كنتور';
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

var ex=0,ey=0;
function edge(e,c,r,a,b2,c2,d,L0){
if(e===0){ex=c+(L0-a)/(b2-a);ey=r;}
else if(e===1){ex=c+1;ey=r+(L0-b2)/(c2-b2);}
else if(e===2){ex=c+(L0-d)/(c2-d);ey=r+1;}
else{ex=c;ey=r+(L0-a)/(d-a);}
}

function build(pr){
var nx=pr.nx,ny=pr.ny,b=pr.bnd,g=smooth(pr.grid,nx,ny,2);
var dLon=b.maxLon-b.minLon,dLat=b.maxLat-b.minLat;
var rowY=new Float64Array(ny);
for(var r0=0;r0<ny;r0++)rowY[r0]=my(b.maxLat-r0/(ny-1)*dLat);
var TB=[null,[3,2],[2,1],[3,1],[0,1],[3,0,2,1],[0,2],[3,0],[3,0],[0,2],[0,1,3,2],[0,1],[3,1],[2,1],[3,2]];
function wx(x){return (b.minLon+x/(nx-1)*dLon+180)/360;}
function wy(y){var yf=Math.floor(y);if(yf>ny-2)yf=ny-2;if(yf<0)yf=0;return rowY[yf]+(y-yf)*(rowY[yf+1]-rowY[yf]);}
var res=[];
for(var li=0;li<LEVELS.length;li++){
var L0=Math.log10(LEVELS[li]),arr=[];
for(var r=0;r<ny-1;r++){
for(var c=0;c<nx-1;c++){
var a=g[r*nx+c],bb=g[r*nx+c+1],cc=g[(r+1)*nx+c+1],d=g[(r+1)*nx+c];
if(a!==a||bb!==bb||cc!==cc||d!==d)continue;
var k=(a>L0?8:0)|(bb>L0?4:0)|(cc>L0?2:0)|(d>L0?1:0);
if(k===0||k===15)continue;
var t=TB[k];
for(var q=0;q<t.length;q+=2){
edge(t[q],c,r,a,bb,cc,d,L0);var x1=ex,y1=ey;
edge(t[q+1],c,r,a,bb,cc,d,L0);var x2=ex,y2=ey;
arr.push(wx(x1),wy(y1),wx(x2),wy(y2));
}}}
if(arr.length)res.push({v:LEVELS[li],major:!!MAJOR[LEVELS[li]],s:new Float64Array(arr)});
}
return res;
}

function strokeSet(x,lines,zs,ox,oy,W,H,zoom,labels,rect,inside){
x.lineJoin='round';x.lineCap='round';
for(var li=0;li<lines.length;li++){
var Ln=lines[li],s=Ln.s,tick=0;
x.beginPath();
for(var i=0;i<s.length;i+=4){
var x1=s[i]*zs-ox,y1=s[i+1]*zs-oy,x2=s[i+2]*zs-ox,y2=s[i+3]*zs-oy;
if((x1<-10&&x2<-10)||(x1>W+10&&x2>W+10)||(y1<-10&&y2<-10)||(y1>H+10&&y2>H+10))continue;
x.moveTo(x1,y1);x.lineTo(x2,y2);
if(Ln.major&&zoom>=7&&labels.length<40&&((++tick)%4===0)){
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
if(dx*dx+dy*dy<12100){okp=false;break;}
}
}
if(okp)labels.push({x:cx,y:cy,t:fmtv(Ln.v)});
}
}
}
x.strokeStyle=Ln.major?'rgba(255,255,255,0.9)':'rgba(255,255,255,0.4)';
x.lineWidth=Ln.major?1.1:0.6;
x.stroke();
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
strokeSet(x,sets.dz.lines,zs,ox,oy,W,H,zoom,labels,dzr,true);
x.restore();
}
if(window.LAND&&LAND.ready())LAND.clip(x,m,W,H);
x.font='bold 11px sans-serif';x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';
for(var k=0;k<labels.length;k++){
x.lineWidth=3;x.strokeStyle='rgba(0,0,0,0.65)';x.strokeText(labels[k].t,labels[k].x,labels[k].y);
x.fillStyle='#fff';x.fillText(labels[k].t,labels[k].x,labels[k].y);
}
c.style.visibility='visible';
}
});
layer=new CL();

var btn=D.createElement('button');
btn.id='mCont';
btn.textContent=LBL;
D.getElementById('mpanel').firstChild.appendChild(btn);

function ensure(cb){
if(busy)return;
busy=true;btn.textContent='⏳';
setTimeout(function(){
try{
if(!sets.med&&window.genP)sets.med=build(genP);
if(!sets.dz&&window.chlDz){var pd=prep(chlDz.d,4);sets.dz={b:pd.bnd,lines:build(pd)};}
}catch(e){}
busy=false;btn.textContent=LBL;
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
btn.style.display=inModel?'none':'inline-block';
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
