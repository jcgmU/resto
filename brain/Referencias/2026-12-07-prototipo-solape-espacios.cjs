const st = require(process.argv[2]);
const fp = st.floorplan; const g = fp;
const EPS = 0.008, D = 2*EPS;
function samplesOverlap(A, B){
  // split A edges at B vertices and crossings; test midpoint offset into A's interior
  const ccw = (()=>{let a=0;for(let i=0,j=A.length-1;i<A.length;j=i++)a+=(A[j][0]-A[i][0])*(A[j][1]+A[i][1]);return a>0})(); // shoelace sign: >0 => CCW? check
  for(let i=0;i<A.length;i++){
    const a=A[i], b=A[(i+1)%A.length];
    const dx=b[0]-a[0], dy=b[1]-a[1], L=Math.hypot(dx,dy);
    const ts=[0,1];
    for(const v of B){ const t=((v[0]-a[0])*dx+(v[1]-a[1])*dy)/(L*L); if(t>0&&t<1&&g.segDist(v[0],v[1],a,b)<=EPS) ts.push(t); }
    for(let k=0;k<B.length;k++){const c=B[k],d=B[(k+1)%B.length];
      const den=dx*(d[1]-c[1])-dy*(d[0]-c[0]); if(Math.abs(den)<1e-12) continue;
      const t=((c[0]-a[0])*(d[1]-c[1])-(c[1]-a[1])*(d[0]-c[0]))/den; const u=((c[0]-a[0])*dy-(c[1]-a[1])*dx)/den;
      if(t>0&&t<1&&u>=0&&u<=1) ts.push(t);}
    ts.sort((x,y)=>x-y);
    for(let s=0;s+1<ts.length;s++){ if((ts[s+1]-ts[s])*L<=2*D) continue; const tm=(ts[s]+ts[s+1])/2;
      const mx=a[0]+tm*dx,my=a[1]+tm*dy; let nx=-dy/L,ny=dx/L; // left normal
      const p=[mx+nx*D,my+ny*D]; const q=[mx-nx*D,my-ny*D];
      const inA = g.inPoly(p[0],p[1],A)?p:q; // pick side that is A's interior
      if(g.strictlyInside(inA,B,EPS)) return true; }
  }
  return false;
}
function overlap(A,B){ return g.polysCross(A,B)||A.some(v=>g.strictlyInside(v,B))||B.some(v=>g.strictlyInside(v,A))||samplesOverlap(A,B)||samplesOverlap(B,A); }
const R=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const L=[[0,0],[4,0],[4,2],[2,2],[2,4],[0,4]];
const cases={
 identico:[R(0,0,2,2),R(0,0,2,2),true],
 franjaDesplazada:[R(0,0,4,2),R(2,0,6,2),true],
 dentroConBordes:[R(0,0,4,4),R(0,0,4,2),true],
 identicoInverso:[R(0,0,2,2),[[0,0],[0,2],[2,2],[2,0]],true],
 adyacenteLado:[R(0,0,2,2),R(2,0,4,2),false],
 adyacenteParcial:[R(0,0,2,2),R(2,1,4,3),false],
 esquina:[R(0,0,2,2),R(2,2,4,4),false],
 Lnotch:[L,R(2,2,4,4),false],
 LsobreNotch:[L,R(1,1,3,3),true],
 LidenticaBrazo:[L,R(0,0,4,2),true],
 separados:[R(0,0,2,2),R(3,3,5,5),false],
};
let ok=true;for(const [k,[A,B,exp]] of Object.entries(cases)){
 const before=fp.checkSpace({id:'a',name:'a',polygon:A},[{id:'b',name:'b',polygon:B}]);
 const now=overlap(A,B), sym=overlap(B,A);
 console.log(k.padEnd(18),'esperado',exp,'antes',before?before.code:null,'nuevo',now,sym); if(now!==exp||sym!==exp) ok=false;}
console.log('OK',ok);
