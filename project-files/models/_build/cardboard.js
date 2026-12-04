// Smart Eco Station: the real cardboard build (~300 x 300 x 150 mm), with the full current stack. Units = mm.
(function(){
const {mat,box,cyl,anchorAt,seg,ease,clamp,M}=ES;
const DUR=36;
const ctx=ES.setup({name:'Cardboard_Station',title:'Smart Eco Station: cardboard build',file:'cardboard_station',dur:DUR,
  cam:[430,470,700],target:[-25,140,0],size:420,exportT:0.5});
const {root,fx,part,walls}=ctx;

// ---------------- random (fixed seed so it looks the same every time) ----------------
let SEED=7;const rnd=()=>{SEED=(SEED*9301+49297)%233280;return SEED/233280;};
const jit=a=>(rnd()-.5)*2*a;

// ---------------- cardboard textures ----------------
function cardTex(base,dark,light,rep){
  const cv=document.createElement('canvas');cv.width=cv.height=256;const c=cv.getContext('2d');
  c.fillStyle=base;c.fillRect(0,0,256,256);
  for(let x=0;x<256;x+=9){c.fillStyle=dark;c.globalAlpha=.10;c.fillRect(x,0,3,256);c.fillStyle=light;c.globalAlpha=.08;c.fillRect(x+4,0,2,256);}
  c.globalAlpha=1;
  for(let i=0;i<900;i++){c.fillStyle=rnd()<.5?dark:light;c.globalAlpha=.05+rnd()*.08;c.fillRect(rnd()*256,rnd()*256,1+rnd()*2,1+rnd()*2);}
  for(let i=0;i<3;i++){c.fillStyle=dark;c.globalAlpha=.05;c.beginPath();c.arc(rnd()*256,rnd()*256,15+rnd()*30,0,7);c.fill();}
  c.globalAlpha=1;
  const t=new THREE.CanvasTexture(cv);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);t.encoding=THREE.sRGBEncoding;return t;
}
// outer box walls (Walls button changes these)
mat.cabinet.color.set(0xffffff);mat.cabinet.map=cardTex('#b98a58','#5e3d1c','#e2c194',2);mat.cabinet.roughness=.95;mat.cabinet.needsUpdate=true;
// inner bins (also see-through)
mat.wall.color.set(0xffffff);mat.wall.map=cardTex('#cfa877','#6e4a24','#f0d6ad',2);mat.wall.roughness=.95;mat.wall.opacity=.3;mat.wall.needsUpdate=true;
const cardM=M(0xffffff,{map:cardTex('#b4844f','#5a391a','#ddb987',1),roughness:.95});      // solid cardboard bits
const greyCard=M(0xffffff,{map:cardTex('#9c9a94','#55534e','#c9c6bd',1),roughness:.95});   // grey board (cereal box back)
const tapeM=M(0xd8c690,{transparent:true,opacity:.82,roughness:.35});
const blackTape=M(0x262626,{roughness:.5});
const glueM=M(0xf4f1e6,{transparent:true,opacity:.75,roughness:.12});
const acrylicM=M(0xd9f1ff,{transparent:true,opacity:.35,roughness:.05,side:THREE.DoubleSide,depthWrite:false});
const blackM=M(0x1b1b1b,{roughness:.5});

// ---------------- small helpers ----------------
const tape=(w,h,d,x,y,z,parent=root,rz=0)=>{const b=box(w,h,d,tapeM,x,y,z,parent);b.rotation.z=rz+jit(.08);b.castShadow=false;if(!parent.userData.bin)walls.push(b);return b;};
const glue=(x,y,z,r=4,parent=root)=>{const s=new THREE.Mesh(new THREE.SphereGeometry(r,10,8),glueM);s.scale.set(1+jit(.3),.45,1+jit(.3));s.position.set(x,y,z);parent.add(s);return s;};
const wall=(w,h,d,x,y,z,m=mat.cabinet,parent=root)=>{const b=box(w+jit(1),h+jit(1),d,m,x,y,z,parent);b.rotation.set(jit(.006),jit(.006),jit(.006));b.castShadow=false;walls.push(b);return b;};
function writing(txt,w,h,color,parent,x,y,z,ry=0,size=.72,rx=0){ // marker pen writing on cardboard
  const cw=512,ch=Math.round(512*h/w);const cv=document.createElement('canvas');cv.width=cw;cv.height=ch;const c=cv.getContext('2d');
  c.fillStyle=color;c.font='bold '+Math.round(ch*size)+'px "Comic Sans MS","Segoe Print","Marker Felt",cursive';c.textAlign='center';c.textBaseline='middle';
  c.save();c.translate(cw/2,ch/2);c.rotate(jit(.04));c.fillText(txt,0,0);c.restore();
  const t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:t,transparent:true,roughness:.9,depthWrite:false}));
  m.position.set(x,y,z);m.rotation.set(rx,ry,0);parent.add(m);return m;
}
const wire=(pts,color,r=1.1)=>{const c=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(...p)));
  const m=new THREE.Mesh(new THREE.TubeGeometry(c,pts.length*14,r,6,false),M(color,{roughness:.45}));m.castShadow=true;root.add(m);
  [pts[0],pts[pts.length-1]].forEach(p=>box(2.8,2.8,2.8,blackM,p[0],p[1],p[2],root));return m;};
// MG996R metal-gear servo. Shaft points +y, shaft tip at local (-10,24,0)
const mg996=()=>{const g=new THREE.Group();box(40.7,37,19.7,blackM,0,0,0,g);box(54,2.5,19.7,blackM,0,8,0,g);
  const b=cyl(6,6,4,blackM,16);b.position.set(-10,20.5,0);g.add(b);const s=cyl(2.6,2.6,4,mat.gear,12);s.position.set(-10,24,0);g.add(s);
  box(26,12,.5,M(0x2d5fd6),6,-6,10,g);box(26,12,.5,M(0x2d5fd6),6,-6,-10,g);return g;};
const horn=(len)=>{const g=new THREE.Group();const h=box(len,3,6,M(0xffffff),len/2-6,0,0,g);return g;};

// ---------------- sizes ----------------
const W=300,H=300,D=150,T=4;
const BIN_TOP=140,BIN_FLOOR=7,BIN_IN=133;          // inner bins
const SHELF_Y=192;                                  // load-cell shelf on the divider
const PIV=[0,256,-28];                              // flap axle (MG996R shaft, along z)
const HOLE={x0:-55,x1:55,z0:0,z1:66};               // drop opening in the roof
const EYE_Y=282;                                    // side ultrasonic beam height
const HINGE_Y=150,HINGE_Z=-60,PLATE_L=125;          // compactor plates
const TRAY={x0:152,x1:212,z0:-40,z1:60,top:195};    // metal side tray

// ---------------- the main cardboard box ----------------
const boxG=new THREE.Group();root.add(boxG);
wall(T,H,D,-W/2+T/2,H/2,0);wall(T,H,D,W/2-T/2,H/2,0);wall(W,H,T,0,H/2,-D/2+T/2);wall(W,H,T,0,H/2,D/2-T/2);wall(W,T,D,0,T/2,0);
// roof with the drop opening
const RY=H-T/2;
wall(W,T,HOLE.z0+D/2,0,RY,(-D/2+HOLE.z0)/2);wall(W,T,D/2-HOLE.z1,0,RY,(HOLE.z1+D/2)/2);
wall(HOLE.x0+W/2,T,HOLE.z1-HOLE.z0,(-W/2+HOLE.x0)/2,RY,(HOLE.z0+HOLE.z1)/2);wall(W/2-HOLE.x1,T,HOLE.z1-HOLE.z0,(HOLE.x1+W/2)/2,RY,(HOLE.z0+HOLE.z1)/2);
// divider between the bins (also holds the load-cell shelf)
wall(T,SHELF_Y-T,D-2*T,0,(SHELF_Y+T)/2,0);
part('Cardboard box 30 x 30 x 15 cm',boxG,anchorAt(root,-W/2+20,H+4,-D/2+10),'Corrugated cardboard, hot glue + tape. Walls button: Solid / See-through / Hidden');
// edge tape (brown packing tape on the corners)
[[-1,1],[1,1],[-1,-1],[1,-1]].forEach(([sx,sz])=>{for(let y=40;y<H;y+=110){tape(.7,34,22,sx*(W/2+.4),y+jit(8),sz*(D/2-10));tape(22,34,.7,sx*(W/2-10),y+jit(8),sz*(D/2+.4));}});
tape(W-30,.7,24,jit(10),H+.4,-D/2+11);tape(80,.7,22,-80,H+.4,D/2-10,root,.05);tape(.7,24,90,W/2+.4,10,20);tape(.7,24,90,-W/2-.4,12,-20);
// marker writing
walls.push(writing('SMART ECO STATION',150,18,'#1f3b2c',root,0,H-11,D/2+.6,0,.75));
walls.push(writing('drop here',60,14,'#3a2a17',root,-82,H+.6,40,0,.8,-Math.PI/2));
walls.push(writing('↓',16,16,'#3a2a17',root,-45,H+.6,33,0,.9,-Math.PI/2));
walls.push(writing('WET',60,22,'#1f8a3f',root,-75,70,D/2+.6),writing('DRY',60,22,'#1f55b8',root,75,70,D/2+.6));
walls.push(writing('METAL',50,16,'#555',root,(TRAY.x0+TRAY.x1)/2+.0,120,TRAY.z1+.7));

// ---------------- WET + DRY inner bins ----------------
const piles={};
[['WET',-75,[0x6b4a22,0x3f7d2e,0x8a6a2a,0xa0522d]],['DRY',75,[0xf2efe6,0x5aa0e0,0xd9c59a,0xe94e3c]]].forEach(([n,x,cols])=>{
  const g=new THREE.Group();g.position.x=x;g.userData.bin=true;root.add(g);
  const bw=(w,h,d,px,py,pz)=>{const b=box(w,h,d,mat.wall,px,py,pz,g);b.castShadow=false;};
  const BW=136,BD=134,bh=BIN_TOP-4;
  bw(3,bh,BD,-BW/2,4+bh/2,0);bw(3,bh,BD,BW/2,4+bh/2,0);bw(BW,bh,3,0,4+bh/2,-BD/2);bw(BW,bh,3,0,4+bh/2,BD/2);bw(BW,3,BD,0,5.5,0);
  box(BW-10,10,.6,M(n==='WET'?0x2e9d57:0x2f6fd0),0,BIN_TOP-12,BD/2+.6,g); // coloured paper strip
  tape(BW+4,.7,14,0,BIN_TOP+.3,BD/2-6,g);
  // pile of waste
  const pg=new THREE.Group();g.add(pg);
  const base=box(BW-8,1,BD-8,M(cols[0],{roughness:1}),0,0,0,pg);
  const lumps=[];for(let i=0;i<46;i++){const r=5+rnd()*6;const geo=i%2?new THREE.DodecahedronGeometry(r):new THREE.IcosahedronGeometry(r);
    const l=new THREE.Mesh(geo,M(cols[i%cols.length],{roughness:.9}));l.position.set(jit(BW/2-12),0,jit(BD/2-12));l.userData.o=rnd()*6;l.rotation.set(rnd()*3,rnd()*3,0);l.castShadow=true;pg.add(l);lumps.push(l);}
  piles[n]={g,x,set(level){const h=level/100*BIN_IN;const bh2=Math.max(1,h-7);base.scale.y=bh2;base.position.y=BIN_FLOOR+bh2/2;
      lumps.forEach(l=>l.position.y=BIN_FLOOR+bh2+l.userData.o-2);return BIN_FLOOR+h;}};
  part(n+' bin',g,anchorAt(g,0,BIN_TOP*.45,BD/2+2),n==='WET'?'Left. Flap tips left for wet waste':'Right. Flap tips right for dry waste');
});

// ---------------- load cell + flap (sorting head) ----------------
const shelf=box(84,T,140,cardM,0,SHELF_Y,0,root);glue(-40,SHELF_Y-3,30,5);glue(40,SHELF_Y-3,-30,5);
const lcM=M(0xc9d1d8,{metalness:.85,roughness:.3});
const S0=SHELF_Y+T/2;
box(20,12,18,cardM,0,S0+6,-45,root);                                   // block under the back end
const bar=box(12.7,12.7,80,lcM,0,S0+12+6.35,-15,root);                  // bare 5 kg bar
box(13.2,3.5,14,M(0xffffff),0,S0+12+6.35,-15,root);                      // white strain-gauge glue
const platform=new THREE.Group();root.add(platform);
box(20,12,18,cardM,0,S0+24.7+6,15,platform);                            // block on top of the front end
const P0=S0+24.7+12;
box(50,4,88,cardM,6,P0+2,-20,platform);glue(0,P0,15,5,platform);
const flapServo=mg996();flapServo.rotation.x=Math.PI/2;flapServo.position.set(PIV[0]+10,PIV[1],PIV[2]-24);platform.add(flapServo);
box(42,PIV[1]-10-(P0+4),36,cardM,10,(P0+4+PIV[1]-10)/2,PIV[2]-24,platform);glue(-12,P0+5,-52,4,platform);glue(32,P0+5,-52,4,platform);
const flapG=new THREE.Group();flapG.position.set(...PIV);platform.add(flapG);
const fh=horn(30);fh.rotation.z=Math.PI/2;fh.position.set(0,0,1);flapG.add(fh);
const flap=box(120,3,86,acrylicM,0,7,45,flapG);flap.castShadow=false;
box(120,3.2,86,M(0xffffff,{transparent:true,opacity:.0}),0,7,45,flapG);
box(10,8,40,M(0xffffff),0,2,18,flapG);                                    // horn clamp under the flap
// moisture sensor (fork probe lying on the flap)
const probeM=M(0xd8a640,{metalness:.7,roughness:.3});
const moist=new THREE.Group();flapG.add(moist);box(20,1.6,14,mat.pcbBlue,-36,9.3,14,moist);[-4,4].forEach(x=>box(3.5,1,34,probeM,-36+x,9,40,moist));
// inductive sensor flush in an 18 mm hole (painted metal check spot)
const SPOT=[38,8.6,70];
const spotRing=new THREE.Mesh(new THREE.RingGeometry(10,15,24),M(0xf0a020,{side:THREE.DoubleSide}));spotRing.rotation.x=-Math.PI/2;spotRing.position.set(SPOT[0],SPOT[1]+.1,SPOT[2]);flapG.add(spotRing);
const indFaceM=M(0xff7a00);const ind=cyl(9,9,40,M(0xb8c0c8,{metalness:.8,roughness:.3}),20);ind.position.set(SPOT[0],SPOT[1]-20,SPOT[2]);flapG.add(ind);
const indFace=cyl(9,9,1,indFaceM,20);indFace.position.set(SPOT[0],SPOT[1],SPOT[2]);flapG.add(indFace);
const indLedM=M(0x551100);const indLed=cyl(2,2,3,indLedM,8);indLed.position.set(SPOT[0],SPOT[1]-41,SPOT[2]);flapG.add(indLed);
const fieldM=new THREE.MeshBasicMaterial({color:0xff8a00,transparent:true,opacity:0,depthWrite:false});
const field=new THREE.Mesh(new THREE.SphereGeometry(18,20,12,0,Math.PI*2,0,Math.PI/2),fieldM);field.position.set(SPOT[0],SPOT[1],SPOT[2]);flapG.add(field);
// HX711
const hx=new THREE.Group();root.add(hx);box(34,1.6,21,mat.pcbGreen,0,0,0,hx);box(9,2.5,9,blackM,0,1.6,0,hx);hx.position.set(-26,SHELF_Y+T/2+1,40);
const hxLedM=M(0x330000);box(2,1.5,2,hxLedM,12,1.4,7,hx);
part('Flap: 3 mm acrylic',flapG,anchorAt(flapG,-55,10,80),'Tips left = WET, right = DRY, level = hold');
part('MG996R flap servo',flapServo,anchorAt(root,PIV[0]+10,PIV[1]+12,PIV[2]-40),'Metal gear. Powered from the 5V 5A adapter');
part('5 kg load cell + blocks',bar,anchorAt(root,0,S0+20,-50),'Bare bar. Block under the back end, block on top of the front end');
part('HX711',hx,anchorAt(hx,0,2,0),'Reads the load cell');
part('Moisture sensor',moist,anchorAt(flapG,-36,12,30),'On the flap: wet or dry');
part('Inductive sensor (metal spot)',ind,anchorAt(flapG,SPOT[0],SPOT[1]+2,SPOT[2]+10),'Sees cans and foil');

// ---------------- compactors: one big servo per bin, swinging a press plate ----------------
const comp={};
[['WET',-1],['DRY',1]].forEach(([n,s])=>{
  const Hx=s*45.5;
  const sv=mg996();                                              // on the divider, shaft points into the bin = plate hinge
  if(s>0)sv.rotation.set(Math.PI,0,-Math.PI/2);else sv.rotation.z=Math.PI/2;
  sv.position.set(Hx-s*24,HINGE_Y+10,HINGE_Z);root.add(sv);
  glue(s*4,HINGE_Y+28,HINGE_Z+8,4);glue(s*4,HINGE_Y-8,HINGE_Z+8,4);
  const pv=new THREE.Group();pv.position.set(Hx,HINGE_Y,HINGE_Z);root.add(pv);
  const pl=new THREE.Group();pv.add(pl);
  box(92,PLATE_L,4,greyCard,s*48,PLATE_L/2,4,pl);                 // press plate (thick grey board)
  box(92,8,8,cardM,s*48,PLATE_L-4,7,pl);box(8,PLATE_L-10,6,cardM,s*48,PLATE_L/2,8,pl); // stiffener strips
  const hn=horn(40);hn.rotation.z=Math.PI/2;hn.position.set(s*2,0,4);pl.add(hn);
  const pin=cyl(2,2,10,mat.steel,8);pin.rotation.z=Math.PI/2;pin.position.set(s*99,0,4);pl.add(pin);
  tape(.7,20,16,s*(W/2-T-.5),HINGE_Y,HINGE_Z+4);
  comp[n]={pv,sv};
  part(n+' compactor servo',sv,anchorAt(sv,0,0,0),'Big MG996R. Swings the press plate down at 70% full');
  part(n+' press plate',pl,anchorAt(pl,s*80,PLATE_L-10,6),'Grey board + strips. Parks upright against the back wall');
});

// ---------------- bin-fill ultrasonics (front wall, looking down) ----------------
const fill={};
[['WET',-100],['DRY',100]].forEach(([n,x])=>{
  const u=ES.ultrasonic();u.position.set(x,226,D/2-T-14);root.add(u);
  box(50,3,26,cardM,x,229,D/2-T-14,root);glue(x-20,229,D/2-T-2,3.5);glue(x+20,229,D/2-T-2,3.5);
  fill[n]=u;part(n+' fill ultrasonic',u,anchorAt(u,0,4,-6),'Measures how full the bin is');
});

// ---------------- side "eye" ultrasonic ----------------
const eye=ES.ultrasonic();eye.rotation.z=Math.PI/2;eye.position.set(-W/2+T+1,EYE_Y,32);root.add(eye);
glue(-W/2+T+1,EYE_Y+14,40,4);
const eyeBeamM=new THREE.MeshBasicMaterial({color:0x37d67a,transparent:true,opacity:.35,depthWrite:false});
const eyeBeam=new THREE.Mesh(new THREE.CylinderGeometry(5,9,W-2*T-24,16,1,true),eyeBeamM);eyeBeam.rotation.z=-Math.PI/2;eyeBeam.position.set(8,EYE_Y,32);fx.add(eyeBeam);
part('"Eye" ultrasonic',eye,anchorAt(root,-W/2+12,EYE_Y+12,32),'On the side wall, looks across the drop opening');

// ---------------- ESP32-CAM on a cardboard bracket ----------------
const camG=new THREE.Group();root.add(camG);
box(30,48,T,cardM,0,H+24,-12,camG);box(30,T,34,cardM,0,H+46,3,camG);glue(-12,H+2,-10,4.5,camG);glue(12,H+2,-10,4.5,camG);glue(0,H+43,-9,4,camG);
tape(32,.7,12,0,H+48.4,8,camG);
const camB=new THREE.Group();camG.add(camB);box(27,4.5,40,mat.pcb,0,0,0,camB);
const lens=cyl(5,5,6,mat.lens,20);lens.position.set(0,-5,4);camB.add(lens);
const flashM=M(0xffffff,{emissive:0x000000});box(4,1.5,4,flashM,8,-3,-10,camB);
camB.position.set(0,H+40,8);
const scanM=new THREE.MeshBasicMaterial({color:0x6fc3ff,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide});
const scan=new THREE.Mesh(new THREE.ConeGeometry(62,H+34-262,32,1,true),scanM);scan.position.set(0,(H+34+262)/2,22);fx.add(scan);
part('ESP32-CAM',camB,anchorAt(camB,0,6,-20),'Looks straight down on the flap. Cardboard bracket, hot glue');

// ---------------- front: RFID + LCD 1 ----------------
const rfid=new THREE.Group();root.add(rfid);box(60,40,1.6,mat.rfid,0,0,0,rfid);
for(let i=0;i<4;i++)box(44-i*8,1,1,M(0xd8a640,{metalness:.6}),0,14-i*2.2,1.2,rfid);
const rfidLedM=M(0x330000);box(3,3,2,rfidLedM,24,-15,1.5,rfid);
rfid.position.set(-82,250,D/2+1.2);glue(-110,268,D/2+1,3.5);glue(-54,232,D/2+1,3.5);
writing('TAP CARD',56,10,'#fff',rfid,0,-11,1.5,0,.8);
const card=new THREE.Group();root.add(card);box(54,86,.8,M(0xffffff),0,0,0,card);box(54,14,.9,M(0x2f9e6b),0,30,0,card);
const lcd=ES.lcd('#2f6be8');lcd.position.set(62,252,D/2+4);root.add(lcd);
tape(90,.7,10,62,271,D/2+2);
part('RFID RC522',rfid,anchorAt(rfid,0,22,0),'Tap your card here');
part('LCD 1 (16x2)',lcd,anchorAt(lcd,0,20,0),'Greeting, item result, points');
part('RFID card',card,anchorAt(card,0,44,0),'');

// ---------------- roof: ESP32, breadboard, solar ----------------
const esp=new THREE.Group();root.add(esp);box(52,1.6,28,M(0x222222),0,0,0,esp);box(18,3,25,mat.silver,-14,2,0,esp);box(8,3,6,mat.silver,26,1.6,0,esp);
for(let i=0;i<15;i++){box(1.4,3,1.4,M(0xd8a640),-21+i*3,-2,12.5,esp);box(1.4,3,1.4,M(0xd8a640),-21+i*3,-2,-12.5,esp);}
esp.position.set(-105,H+6,-45);box(46,4,24,M(0x3366aa,{roughness:.9}),-105,H+3,-45,root); // foam pad
const bb=new THREE.Group();root.add(bb);box(47,8.5,35,M(0xf5f5f5),0,0,0,bb);box(45,.3,1.5,M(0xff3333),0,4.3,15,bb);box(45,.3,1.5,M(0x3366ff),0,4.3,-15,bb);
bb.position.set(-45,H+6.3,-45);
const solar=new THREE.Group();root.add(solar);
box(T,30,40,cardM,-35,15,0,solar);box(T,30,40,cardM,35,15,0,solar);
const sp=box(100,3,68,mat.solar,0,0,0,solar);sp.rotation.x=.5;sp.position.set(0,34,0);
for(let i=-2;i<=2;i++){const l=box(1,3.3,68,M(0xaab4c0),i*20,0,0,sp);}
solar.position.set(88,H+2,-42);walls.push(writing('display only',70,10,'#333',root,88,H+.7,-8,0,.75,-Math.PI/2));
part('ESP32 DevKit',esp,anchorAt(esp,0,3,0),'The brain. Powered from the computer USB');
part('Breadboard',bb,anchorAt(bb,0,5,0),'Shared 5V / GND rails');
part('Solar panel',solar,anchorAt(solar,0,52,0),'For show only (not wired)');

// ---------------- metal side tray (glued to the right wall) ----------------
const trayG=new THREE.Group();root.add(trayG);
const tw=TRAY.x1-TRAY.x0,td=TRAY.z1-TRAY.z0,tcx=(TRAY.x0+TRAY.x1)/2,tcz=(TRAY.z0+TRAY.z1)/2;
wall(3,TRAY.top,td,TRAY.x1-1.5,TRAY.top/2,tcz,mat.cabinet,trayG);wall(tw,TRAY.top,3,tcx,TRAY.top/2,TRAY.z0+1.5,mat.cabinet,trayG);wall(tw,TRAY.top,3,tcx,TRAY.top/2,TRAY.z1-1.5,mat.cabinet,trayG);wall(tw,3,td,tcx,1.5,tcz,mat.cabinet,trayG);
tape(30,.7,td+6,TRAY.x0+5,TRAY.top+.3,tcz);tape(.7,30,30,TRAY.x1+.3,TRAY.top-14,TRAY.z1-15);
const BEAM_Y=TRAY.top-14;
const irTx=cyl(2.5,2.5,6,M(0x111111),10);irTx.rotation.x=Math.PI/2;irTx.position.set(tcx,BEAM_Y,TRAY.z1-6);trayG.add(irTx);
const irRxM=M(0x220000);const irRx=cyl(2.5,2.5,6,irRxM,10);irRx.rotation.x=Math.PI/2;irRx.position.set(tcx,BEAM_Y,TRAY.z0+6);trayG.add(irRx);
const irM=new THREE.MeshBasicMaterial({color:0xff2a2a,transparent:true,opacity:.6,depthWrite:false});
const irBeam=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.4,td-12,8),irM);irBeam.rotation.x=Math.PI/2;irBeam.position.set(tcx,BEAM_Y,tcz);fx.add(irBeam);
part('Metal side tray',trayG,anchorAt(trayG,TRAY.x1,TRAY.top+6,TRAY.z1),'Cans go here when the LCD asks');
part('IR break-beam',irTx,anchorAt(root,tcx,BEAM_Y+8,TRAY.z1+4),'Checks the can really dropped in');

// ---------------- 5V 5A adapter (servos only) ----------------
const ad=new THREE.Group();root.add(ad);box(70,30,45,blackM,0,15,0,ad);box(40,.5,25,M(0xdddddd),0,30.3,0,ad);ad.position.set(70,0,-140);
const jack=new THREE.Group();root.add(jack);box(18,14,10,blackM,0,0,0,jack);jack.position.set(60,60,-D/2-5);glue(52,68,-D/2-1,3.5);glue(68,52,-D/2-1,3.5);
part('5V 5A adapter',ad,anchorAt(ad,0,32,0),'Servos only. GND shared with the ESP32');

// ---------------- Arduino Uno weather box (separate) ----------------
const wb=new THREE.Group();wb.position.set(-238,0,0);root.add(wb);
const WBW=104,WBH=84,WBD=86;
wall(T,WBH,WBD,-WBW/2,WBH/2,0,mat.cabinet,wb);wall(T,WBH,WBD,WBW/2,WBH/2,0,mat.cabinet,wb);wall(WBW,WBH,T,0,WBH/2,-WBD/2,mat.cabinet,wb);wall(WBW,WBH,T,0,WBH/2,WBD/2,mat.cabinet,wb);wall(WBW,T,WBD,0,WBH,0,mat.cabinet,wb);
tape(WBW+6,.7,20,0,WBH+2.4,WBD/2-9,wb);tape(.7,20,WBD,-WBW/2-2.4,WBH-10,0,wb);
const uno=new THREE.Group();wb.add(uno);box(68.6,1.6,53.4,mat.uno,0,0,0,uno);box(12,11,16,mat.silver,-30,6,12,uno);box(9,11,13,blackM,-30,6,-16,uno);box(38,7,9,blackM,8,4,-12,uno);uno.position.set(0,12,-8);
const lcd2=ES.lcd('#1f9e57');lcd2.position.set(0,46,WBD/2+4);wb.add(lcd2);
const dht=new THREE.Group();wb.add(dht);box(15.5,25,7.7,M(0xffffff),0,0,0,dht);for(let i=0;i<5;i++)box(11,1.6,1,M(0xbbbbbb),0,-8+i*4,4,dht);dht.position.set(-30,WBH+14.5,10);
const dhtLedM=M(0x002200);
const mq=new THREE.Group();wb.add(mq);box(32,1.6,22,mat.pcbBlue,0,0,0,mq);const mc=cyl(10,10,14,mat.mq,20);mc.position.y=8;mq.add(mc);const ml=cyl(9,9,.5,M(0x999999,{metalness:.7}),20);ml.position.y=15.2;mq.add(ml);
box(3,1.5,3,dhtLedM,12,1.4,7,mq);mq.position.set(25,WBH+3.5,8);
glue(-30,WBH+3,10,4,wb);glue(25,WBH+3,-4,4,wb);
walls.push(writing('WEATHER',70,12,'#333',wb,0,72,WBD/2+.7,0,.75));
part('Arduino Uno weather box',wb,anchorAt(wb,-WBW/2+8,WBH+4,WBD/2),'Stand-alone. Own USB power');
part('Arduino Uno',uno,anchorAt(uno,0,6,0),'Reads DHT22 + air sensor, drives LCD 2');
part('LCD 2 (16x2)',lcd2,anchorAt(lcd2,0,20,0),'Temperature, humidity, air quality');
part('DHT22',dht,anchorAt(dht,0,14,0),'Temperature + humidity');
part('Air quality sensor (MQ-135)',mq,anchorAt(mq,0,17,0),'');

// ---------------- jumper wires (scrappy, on purpose) ----------------
const E=[-105,H+4,-45];
// LCD 1 (I2C) over the front edge
[[0xd92c2c,-2],[0x222222,0],[0x2d6cdf,2],[0xf2c230,4]].forEach(([c,o],i)=>wire([[E[0]+12+o*2,E[1],E[2]+14],[-70+o,H+10,10],[-30+o*3,H+8,60],[30+o*3,H+4,D/2+3],[55+o*3,H-10,D/2+9],[56+o*3,270,D/2+8]],c));
// RFID (SPI) over the left-front corner
[0x8e44ad,0x27ae60,0xe67e22,0x2980b9,0xd92c2c,0x222222].forEach((c,i)=>wire([[E[0]-20+i*3,E[1],E[2]+14],[-140+i*2,H+12,0],[-135+i*2,H+6,D/2+2],[-110+i*3,272,D/2+7],[-100+i*3,270,D/2+3]],c,1));
// eye ultrasonic: over the left wall, in through a poked hole
[0xd92c2c,0x222222,0xf2c230,0x27ae60].forEach((c,i)=>wire([[E[0]-24,E[1],E[2]-10+i*3],[-160,H+6,-30+i*3],[-W/2-4,EYE_Y+10,10+i*3],[-W/2+T+3,EYE_Y+2,26+i*3]],c,1));
// ESP32-CAM (5V, GND, TX)
[0xd92c2c,0x222222,0xffffff].forEach((c,i)=>wire([[-31+i*3,H+10.5,-55],[-18+i*3,H+18,-30],[-6+i*3,H+44,-16],[-6+i*3,H+38,-10]],c,1));
// flap servo signal + HX711 down through a slit at the back of the roof
wire([[E[0]+20,E[1],E[2]-12],[-40,H+6,-66],[-20,H-6,-68],[0,PIV[1]+6,-66],[18,PIV[1]+4,-60]],0xe67e22,1.1);
[0x27ae60,0x2980b9].forEach((c,i)=>wire([[E[0]+16+i*3,E[1],E[2]-12],[-60,H+4,-68],[-50,240,-68],[-40,205,-50],[-30,SHELF_Y+5,30+i*3]],c,1));
[0xd92c2c,0x222222,0x27ae60,0xffffff].forEach((c,i)=>wire([[-17+i*2,SHELF_Y+3.5,42],[-8+i*2,SHELF_Y+8,10],[-6+i*2,S0+19,-40]],c,.8));
// fill ultrasonics from the breadboard, down the inside of the front wall
[[-100,0x2980b9],[100,0x8e44ad]].forEach(([x,c])=>{wire([[-60,H+11,-30],[x*.6,H+2,-5],[x*.9,H-30,D/2-10],[x,238,D/2-12]],c,1);});
// 5V 5A: barrel cable to the jack, then red/black to all three servos
wire([[70,30,-140],[70,40,-110],[60,52,-D/2-8]],0x222222,2.2);
[[0xd92c2c,0],[0x222222,3]].forEach(([c,o])=>{wire([[56+o,62,-D/2-1],[30,120,-D/2+8],[8+o,HINGE_Y+20,HINGE_Z+12]],c,1.2);wire([[56+o,62,-D/2-1],[-20,110,-D/2+8],[-8-o,HINGE_Y+20,HINGE_Z+12]],c,1.2);
  wire([[56+o,62,-D/2-1],[40,200,-D/2+6],[24+o,PIV[1]-6,-62]],c,1.2);});
wire([[60,58,-D/2-1],[-40,40,-D/2-8],[-110,100,-D/2-8],[-140,H+2,-60],[-80,H+5,-58]],0x222222,1); // common GND to the ESP32
// USB cables
wire([[E[0]+30,E[1],E[2]],[-80,H+14,-80],[-140,H-40,-130],[-200,40,-180],[-260,4,-230]],0x7d7d7d,2.4);
wire([[-238-30,18,-46],[-238-40,10,-90],[-300,4,-150]],0x7d7d7d,2.4);
writing('USB to computer',90,12,'#555',root,-215,1,-205,0,.7,-Math.PI/2);
writing('5V 5A (servos)',80,12,'#555',root,70,1,-105,0,.7,-Math.PI/2);

// ---------------- waste items ----------------
const wetItem=new THREE.Group();root.add(wetItem);
{const a=new THREE.Mesh(new THREE.DodecahedronGeometry(12),M(0x7a5a24,{roughness:.9}));a.scale.set(1.3,.7,1);wetItem.add(a);const b=new THREE.Mesh(new THREE.IcosahedronGeometry(7),M(0x3f7d2e));b.position.set(8,4,3);wetItem.add(b);}
const dryItem=new THREE.Group();root.add(dryItem);
{const g=new THREE.IcosahedronGeometry(13,1);const p=g.attributes.position;for(let i=0;i<p.count;i++){const k=1+jit(.18);p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k);}g.computeVertexNormals();
 dryItem.add(new THREE.Mesh(g,M(0xf4f1ea,{roughness:.95,flatShading:true})));}
const can=new THREE.Group();root.add(can);
{const c=cyl(12,12,34,M(0xd0d6dc,{metalness:.85,roughness:.25}),20);can.add(c);const band=cyl(12.2,12.2,14,M(0xd23a3a,{metalness:.3}),20);can.add(band);}
const R_WET=9,R_DRY=13,R_CAN=17;

// ---------------- animation ----------------
const v=new THREE.Vector3();
const onFlap=(lx,ly,lz)=>{v.set(lx,ly,lz);flapG.localToWorld(v);return v.clone();};
const lerp=(a,b,k)=>a+(b-a)*k;
const fall=(k)=>k*k;
function flapTilt(t){ // + = left (WET), - = right (DRY)
  const A=40*Math.PI/180;
  if(t>=7.0&&t<9.4)return A*ease(seg(t,7.0,7.6))*(1-ease(seg(t,8.7,9.4)));
  if(t>=12.8&&t<15.0)return -A*ease(seg(t,12.8,13.4))*(1-ease(seg(t,14.3,15.0)));
  return 0;
}
function plateAngle(t){const MAX=135*Math.PI/180;if(t<21.6||t>25.8)return 0;return MAX*ease(seg(t,21.6,23.6))*(1-ease(seg(t,24.2,25.8)));}
function wetLevel(t,th){
  if(t<8.7)return 55;if(t<9.1)return lerp(55,72,ease(seg(t,8.7,9.1)));
  if(t<21.6)return 72;
  if(t<23.6){const tip=HINGE_Y+PLATE_L*Math.cos(th);return clamp((tip-BIN_FLOOR-4)/BIN_IN*100,45,72);}
  return 45;
}
const dryLevel=t=>t<14.3?30:t<14.7?lerp(30,40,ease(seg(t,14.3,14.7))):40;

// item path: wait above opening -> fall -> sit on flap -> slide off -> fall into bin
function itemPath(o,r,t,t0,dir,drop,pileTop){
  // t0 = appear time. dir -1 = WET(left), +1 = DRY(right)
  const startY=H+90,topY=H+26;
  const restL=[0,8.5+r,66]; // local on flap
  const restW=onFlap(...restL);
  if(t<t0||t>t0+5.6){o.visible=false;return null;}
  o.visible=true;
  const lt=t-t0;
  if(lt<.8){o.position.set(drop[0],lerp(startY,topY,ease(seg(lt,0,.8))),drop[2]);}
  else if(lt<1.5){const k=fall(seg(lt,.8,1.5));o.position.set(drop[0],lerp(topY,restW.y,k),drop[2]);}
  else if(lt<4.0){o.position.copy(restW);}
  else if(lt<4.8){const k=seg(lt,4.0,4.8);o.position.copy(onFlap(lerp(0,dir*-62,k*k),8.5+r,66));}
  else {const k=seg(lt,4.8,5.4);const p0=onFlap(dir*-62,8.5+r,66);o.position.set(p0.x-dir*k*18,lerp(p0.y,pileTop+r,fall(k)),p0.z);if(lt>5.35)o.visible=false;}
  o.rotation.set(lt*.6,lt*.4,0);
  return o.position;
}

ctx.finish(t=>{
  // flap + compactor
  const tilt=flapTilt(t);flapG.rotation.z=tilt;
  const th=plateAngle(t);comp.WET.pv.rotation.x=th;comp.DRY.pv.rotation.x=0;
  const wl=wetLevel(t,th),dl=dryLevel(t);
  const wTop=piles.WET.set(wl),dTop=piles.DRY.set(dl);

  // items (WET: flap tips left => dir -1 slides to -x)
  const pw=itemPath(wetItem,R_WET,t,3.4,1,[0,0,38],wTop);
  const pd=itemPath(dryItem,R_DRY,t,9.4,-1,[0,0,38],dTop);
  // fix slide direction sign: WET goes -x, DRY goes +x
  // (itemPath uses dir*-62, so dir=1 -> -62 (left), dir=-1 -> +62 (right))

  // can: drop on the metal spot, then moved by hand to the side tray
  const spotW=onFlap(SPOT[0],SPOT[1]+R_CAN,SPOT[2]);
  can.visible=t>=14.9&&t<30.5;can.rotation.set(0,0,0);
  if(can.visible){
    if(t<15.5)can.position.set(spotW.x,lerp(H+90,H+26,ease(seg(t,14.9,15.5))),spotW.z);
    else if(t<16.2)can.position.set(spotW.x,lerp(H+26,spotW.y,fall(seg(t,15.5,16.2))),spotW.z);
    else if(t<17.6)can.position.copy(spotW);
    else if(t<18.6){const k=ease(seg(t,17.6,18.6));can.position.set(spotW.x,lerp(spotW.y,H+60,k),spotW.z);}
    else if(t<19.6){const k=ease(seg(t,18.6,19.6));can.position.set(lerp(spotW.x,tcx,k),H+60+Math.sin(k*Math.PI)*25-k*(H+60-(TRAY.top+30)),lerp(spotW.z,tcz,k));}
    else {const k=fall(seg(t,19.6,20.2));can.position.set(tcx,lerp(TRAY.top+30,3+R_CAN,k),tcz);}
  }
  // eye beam: trips when anything falls through its height inside the box
  const crossing=p=>p&&Math.abs(p.y-EYE_Y)<16&&Math.abs(p.x)<W/2;
  const canFalling=can.visible&&t>15.5&&t<16.2;
  const eyeTrip=crossing(pw)||crossing(pd)||(canFalling&&Math.abs(can.position.y-EYE_Y)<20);
  const eyeLatched=(t>4.45&&t<4.9)||(t>10.45&&t<10.9)||(t>15.75&&t<16.25)||eyeTrip;
  eyeBeamM.color.setHex(eyeLatched?0xff3b30:0x37d67a);eyeBeamM.opacity=eyeLatched?.6:.28;

  // camera scan
  const scanning=(t>5.1&&t<6.8)||(t>11.1&&t<12.7)||(t>16.3&&t<17.3);
  scanM.opacity=scanning?.12+.08*Math.sin(t*14):0;flashM.emissive.setHex(scanning?0xffffff:0);
  // moisture glow when the wet item sits on it
  probeM.emissive.setHex(t>5.1&&t<7.0?0x1e66ff:0);
  // inductive sensor
  const metal=t>16.3&&t<17.8;indLedM.emissive.setHex(metal?0xff2a00:0);indFaceM.emissive.setHex(metal?0x803000:0);fieldM.opacity=metal?.25+.15*Math.sin(t*18):0;
  // load cell LED (item on flap)
  const weighing=(t>4.9&&t<7.4)||(t>10.9&&t<13.2)||(t>16.2&&t<17.6);hxLedM.emissive.setHex(weighing?0xff2020:0);
  // IR beam in the tray: armed (red bright) after metal is seen, green when the can breaks it
  const armed=t>16.8&&t<19.95;const hit=t>=19.75&&t<21.0;
  irM.color.setHex(hit?0x22e06a:0xff2a2a);irM.opacity=hit?.9:armed?.85:.25;irRxM.emissive.setHex(hit?0x22e06a:armed?0x661111:0);
  // RFID card tap
  const ct=seg(t,1.4,2.2),cb=seg(t,2.9,3.5);const away=1-ease(ct)+ease(cb);
  card.visible=t>1.2&&t<3.7;card.position.set(-82,250+away*10,D/2+6+away*90);card.rotation.set(-.15*away,.3*away,0);
  rfidLedM.emissive.setHex(t>2.2&&t<3.0?0x22e06a:0);
  // fill ultrasonics
  const wMeas=(t>9.1&&t<9.8)||(t>20.6&&t<21.6)||(t>26.0&&t<26.9);const dMeas=t>14.7&&t<15.4;
  fill.WET.userData.beam(226-14-wTop,wMeas);fill.DRY.userData.beam(226-14-dTop,dMeas);
  // weather box LCD 2 (always running)
  const wi=Math.floor(t/3)%2;const tc=(29.2+Math.sin(t*.4)*.3).toFixed(1),hu=Math.round(61+Math.sin(t*.3)*2),aq=Math.round(140+Math.sin(t*.5)*6);
  lcd2.userData.set(wi?'Air: '+aq+' ppm':'Temp: '+tc+' C',wi?'Air quality: OK':'Humid: '+hu+' %');
  dhtLedM.emissive.setHex(Math.floor(t*2)%2?0x22e06a:0);

  // ---- LCD 1 + status ----
  const L=(a,b)=>lcd.userData.set(a,b);
  if(t<1.4){L('Tap your card','to start');ctx.status('Station waiting','LCD 1 asks for a card. LCD 2 on the weather box always shows the weather');}
  else if(t<3.4){L(t<2.2?'Reading card...':'Hi! Card 1',t<2.2?'':'Points: 120');ctx.status('1. Tap the RFID card on the RC522','The ESP32 looks the card up and LCD 1 says hi');}
  else if(t<4.45){L('Drop your item','in the opening');ctx.status('2. Drop a wet item (fruit peel) through the opening','');}
  else if(t<5.1){L('Item seen!','Weight: 38 g');ctx.status('3. It falls through the "eye" beam and lands on the flap','The side ultrasonic sees it pass. The load cell under the flap weighs it');}
  else if(t<7.0){L(t<6.2?'Scanning...':'WET  1 item',t<6.2?'':'Moisture: high');ctx.status('4. ESP32-CAM scans from above, moisture sensor feels it','Camera counts the item, moisture sensor says WET');}
  else if(t<9.4){L('WET -> left','+10 pts');ctx.status('5. MG996R tips the flap LEFT: item slides into the WET bin','+10 points');}
  else if(t<10.45){L('Drop your item','in the opening');ctx.status('6. Next: a dry item (paper ball)','The WET fill ultrasonic re-measures: 72%');}
  else if(t<11.1){L('Item seen!','Weight: 6 g');ctx.status('7. Beam tripped, item on the flap','');}
  else if(t<12.8){L(t<12.0?'Scanning...':'DRY  1 item',t<12.0?'':'Moisture: low');ctx.status('8. Camera + moisture sensor: DRY','');}
  else if(t<14.9){L('DRY -> right','+10 pts');ctx.status('9. Flap tips RIGHT into the DRY bin','+10 points. DRY bin now 40%');}
  else if(t<16.3){L('Drop your item','in the opening');ctx.status('10. Next: a drink can','It lands on the orange metal check spot');}
  else if(t<17.6){L('METAL found!','');ctx.status('11. Inductive sensor in the flap says METAL','The flap stays level. The tray IR beam is armed');}
  else if(t<19.75){L('Put it in the','side tray  '+Math.max(0,Math.ceil(10-(t-17.6)*2))+' s');ctx.status('12. LCD asks you to move the can to the side tray','10 s timer');}
  else if(t<21.0){L('Drop seen!','+15 pts METAL');ctx.status('13. The can breaks the IR beam: verified drop','+15 points');}
  else if(t<21.6){L('WET bin 72%','Compacting...');ctx.status('14. WET bin is over 70%','The compactor only runs when the station is idle');}
  else if(t<25.8){L('Compacting','WET bin...');ctx.status('15. The big WET servo swings the press plate down','It squashes the waste, then parks upright again');}
  else if(t<27.0){L('WET bin 45%','Done');ctx.status('16. Fill ultrasonic checks again: 45%','');}
  else if(t<31.0){L('Saved! +35 pts','Total: 155');ctx.status('17. Points saved for this card','10 + 10 + 15 = 35 points');}
  else {L('Tap your card','to start');ctx.status('Weather box (Arduino Uno) runs on its own','DHT22 + air quality sensor -> LCD 2. Solar panel on the roof is for show');}
});
})();
