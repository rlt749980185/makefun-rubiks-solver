import * as fs from 'node:fs';
import * as path from 'node:path';

// Kociemba two-phase solver, plain JS, deterministic, no clock/random in solver path; env only selects input/output paths.
// Cubie definitions standard Kociemba.
const moveCp = [
 [3,0,1,2,4,5,6,7],
 [4,1,2,0,7,5,6,3],
 [1,5,2,3,0,4,6,7],
 [0,1,2,3,5,6,7,4],
 [0,2,6,3,4,1,5,7],
 [0,1,3,7,4,5,2,6]
];
const moveCo = [
 [0,0,0,0,0,0,0,0],
 [2,0,0,1,1,0,0,2],
 [1,2,0,0,2,1,0,0],
 [0,0,0,0,0,0,0,0],
 [0,1,2,0,0,2,1,0],
 [0,0,1,2,0,0,2,1]
];
const moveEp = [
 [3,0,1,2,4,5,6,7,8,9,10,11],
 [8,1,2,3,11,5,6,7,4,9,10,0],
 [0,9,2,3,4,8,6,7,1,5,10,11],
 [0,1,2,3,5,6,7,4,8,9,10,11],
 [0,1,10,3,4,5,9,7,8,2,6,11],
 [0,1,2,11,4,5,6,10,8,9,3,7]
];
const moveEo = [
 [0,0,0,0,0,0,0,0,0,0,0,0],
 [0,0,0,0,0,0,0,0,0,0,0,0],
 [0,1,0,0,0,1,0,0,1,1,0,0],
 [0,0,0,0,0,0,0,0,0,0,0,0],
 [0,0,0,0,0,0,0,0,0,0,0,0],
 [0,0,0,1,0,0,0,1,0,0,1,1]
];
const cornerFacelet=[[8,9,20],[6,18,38],[0,36,47],[2,45,11],[29,26,15],[27,44,24],[33,53,42],[35,17,51]];
const cornerColor=[[0,1,2],[0,2,4],[0,4,5],[0,5,1],[3,2,1],[3,4,2],[3,5,4],[3,1,5]];
const edgeFacelet=[[5,10],[7,19],[3,37],[1,46],[32,16],[28,25],[30,43],[34,52],[23,12],[21,41],[50,39],[48,14]];
const edgeColor=[[0,1],[0,2],[0,4],[0,5],[3,1],[3,2],[3,4],[3,5],[2,1],[2,4],[5,4],[5,1]];
const faceMap={U:0,R:1,F:2,D:3,L:4,B:5};

function applyMove(c, m){ // m 0..5 quarter
 const cp=new Array(8),co=new Array(8),ep=new Array(12),eo=new Array(12);
 const mc=moveCp[m],mo=moveCo[m],me=moveEp[m],meo=moveEo[m];
 for(let i=0;i<8;i++){cp[i]=c.cp[mc[i]];co[i]=(c.co[mc[i]]+mo[i])%3;}
 for(let i=0;i<12;i++){ep[i]=c.ep[me[i]];eo[i]=(c.eo[me[i]]+meo[i])%2;}
 return {cp,co,ep,eo};
}
function applyMovePow(c,m,p){let r=c;for(let i=0;i<p;i++)r=applyMove(r,m);return r;}
function solvedCubie(){return {cp:[0,1,2,3,4,5,6,7],co:[0,0,0,0,0,0,0,0],ep:[0,1,2,3,4,5,6,7,8,9,10,11],eo:[0,0,0,0,0,0,0,0,0,0,0,0]};}

function faceletToCubie(s){
 const f=[];for(let i=0;i<54;i++){const v=faceMap[s[i]];if(v===undefined)return null;f.push(v);}
 const cp=new Array(8),co=new Array(8),ep=new Array(12),eo=new Array(12);
 for(let i=0;i<8;i++){
   let found=false;
   for(let o=0;o<3&&!found;o++){
     const cols=[f[cornerFacelet[i][o]],f[cornerFacelet[i][(o+1)%3]],f[cornerFacelet[i][(o+2)%3]]];
     for(let j=0;j<8;j++){if(cornerColor[j][0]===cols[0]&&cornerColor[j][1]===cols[1]&&cornerColor[j][2]===cols[2]){cp[i]=j;co[i]=o;found=true;break;}}
   }
   if(!found)return null;
 }
 for(let i=0;i<12;i++){
   let found=false;
   for(let o=0;o<2&&!found;o++){
     const cols=[f[edgeFacelet[i][o]],f[edgeFacelet[i][1-o]]];
     for(let j=0;j<12;j++){if(edgeColor[j][0]===cols[0]&&edgeColor[j][1]===cols[1]){ep[i]=j;eo[i]=o;found=true;break;}}
   }
   if(!found)return null;
 }
 return {cp,co,ep,eo};
}
// coordinates
function getTwist(c){let t=0;for(let i=0;i<7;i++)t=t*3+c.co[i];return t;}
function setTwist(c,t){let sum=0;for(let i=6;i>=0;i--){c.co[i]=t%3;sum+=c.co[i];t=(t/3)|0;}c.co[7]=(3-(sum%3))%3;}
function getFlip(c){let f=0;for(let i=0;i<11;i++)f=f*2+c.eo[i];return f;}
function setFlip(c,f){let sum=0;for(let i=10;i>=0;i--){c.eo[i]=f%2;sum+=c.eo[i];f=(f/2)|0;}c.eo[11]=(2-(sum%2))%2;}
// binomial
const Cnk=[];for(let n=0;n<=12;n++){Cnk.push(new Array(13).fill(0));Cnk[n][0]=1;for(let k=1;k<=n;k++)Cnk[n][k]=Cnk[n-1][k-1]+Cnk[n-1][k];}
function getSlice(c){
 // positions of slice edges (ep>=8), encode subset: sum C(pos, idx) with pos increasing
 // Use standard combination rank: iterate positions 0..11, k=1..
 let slice=0,k=0;
 for(let i=0;i<12;i++){if(c.ep[i]>=8){k++;slice+=Cnk[i][k];}}
 return slice; // solved positions 8,9,10,11 => C8,1+C9,2+C10,3+C11,4=8+36+120+330=494
}
const SLICE_GOAL=494;
function setSlice(c,slice){
 // decode subset of size4 with rank slice (as above)
 const pos=[];
 let k=4;
 for(let i=11;i>=0&&k>0;i--){if(Cnk[i][k]<=slice){slice-=Cnk[i][k];pos.push(i);k--;}}
 pos.reverse();
 // place slice edges 8..11 at pos, others 0..7 elsewhere
 const isSlice=new Array(12).fill(false);for(const p of pos)isSlice[p]=true;
 let a=0,b=8;
 for(let i=0;i<12;i++){c.ep[i]=isSlice[i]?(b++):(a++);}
}
function permRank(arr){ // Lehmer, arr is perm of 0..n-1
 const n=arr.length;let rank=0;
 for(let i=0;i<n;i++){let cnt=0;for(let j=i+1;j<n;j++)if(arr[j]<arr[i])cnt++;rank=rank*(n-i)+cnt;}
 return rank;
}
function permUnrank(rank,n){
 const elems=[];for(let i=0;i<n;i++)elems.push(i);
 const arr=new Array(n);
 for(let i=0;i<n;i++){const f=factorial(n-1-i);const idx=(rank/f)|0;rank%=f;arr[i]=elems.splice(idx,1)[0];}
 return arr;
}
const fact=[1,1,2,6,24,120,720,5040,40320];
function factorial(n){return fact[n];}
function getCornerPerm(c){return permRank(c.cp);}
function getUDEdgePerm(c){return permRank(c.ep.slice(0,8));}
function getSlicePerm(c){return permRank(c.ep.slice(8,12).map(x=>x-8));}

// move tables
const twistMove=new Int32Array(2187*18);
const flipMove=new Int32Array(2048*18);
const sliceMove=new Int32Array(495*18);
const cornerPermMove=new Int32Array(40320*10);
const udEdgePermMove=new Int32Array(40320*10);
const slicePermMove=new Int32Array(24*10);
// phase2 moves: indices into 18-move list: U,U2,U',D,D2,D',R2,L2,F2,B2
// 18-move encoding: move = axis*3 + (power-1) where power 1,2,3 (3 = ')
const phase2Moves=[0,1,2, 9,10,11, 4,13,7,16]; // U:0,1,2 ; D axis3 =>9,10,11 ; R2 axis1 power2 =>4 ; L2 axis4=>13 ; F2 axis2=>7 ; B2 axis5=>16
function buildTables(){
 let c;
 for(let t=0;t<2187;t++){c=solvedCubie();setTwist(c,t);for(let m=0;m<6;m++){let cc=c;for(let p=0;p<3;p++){cc=applyMove(cc,m);twistMove[t*18+m*3+p]=getTwist(cc);}}}
 for(let t=0;t<2048;t++){c=solvedCubie();setFlip(c,t);for(let m=0;m<6;m++){let cc=c;for(let p=0;p<3;p++){cc=applyMove(cc,m);flipMove[t*18+m*3+p]=getFlip(cc);}}}
 for(let t=0;t<495;t++){c=solvedCubie();setSlice(c,t);for(let m=0;m<6;m++){let cc=c;for(let p=0;p<3;p++){cc=applyMove(cc,m);sliceMove[t*18+m*3+p]=getSlice(cc);}}}
 for(let t=0;t<40320;t++){c=solvedCubie();c.cp=permUnrank(t,8);for(let i=0;i<10;i++){const mv=phase2Moves[i];const axis=(mv/3)|0,power=(mv%3)+1;const cc=applyMovePow(c,axis,power);cornerPermMove[t*10+i]=getCornerPerm(cc);}}
 for(let t=0;t<40320;t++){c=solvedCubie();const p=permUnrank(t,8);for(let i=0;i<8;i++)c.ep[i]=p[i];for(let i=0;i<10;i++){const mv=phase2Moves[i];const axis=(mv/3)|0,power=(mv%3)+1;const cc=applyMovePow(c,axis,power);udEdgePermMove[t*10+i]=getUDEdgePerm(cc);}}
 for(let t=0;t<24;t++){c=solvedCubie();const p=permUnrank(t,4);for(let i=0;i<4;i++)c.ep[8+i]=p[i]+8;for(let i=0;i<10;i++){const mv=phase2Moves[i];const axis=(mv/3)|0,power=(mv%3)+1;const cc=applyMovePow(c,axis,power);slicePermMove[t*10+i]=getSlicePerm(cc);}}
}
// pruning BFS
function bfsPrune(size, goalIdx, trans){ // trans(idx, moveIdx) -> next idx, moves count = trans.moves
 const dist=new Uint8Array(size).fill(255);
 const q=new Int32Array(size);let qh=0,qt=0;
 dist[goalIdx]=0;q[qt++]=goalIdx;
 const moves=trans.moves;
 while(qh<qt){const idx=q[qh++];const d=dist[idx]+1;for(let m=0;m<moves;m++){const n=trans(idx,m);if(dist[n]===255){dist[n]=d;q[qt++]=n;}}}
 return dist;
}
let twistSlicePrun, flipSlicePrun, cornerSlicePrun, edgeSlicePrun;
function buildPrune(){
 twistSlicePrun=bfsPrune(2187*495, 0*495+SLICE_GOAL, Object.assign((idx,m)=>{const tw=(idx/495)|0, sl=idx%495;return twistMove[tw*18+m]*495+sliceMove[sl*18+m];},{moves:18}));
 flipSlicePrun=bfsPrune(2048*495, 0*495+SLICE_GOAL, Object.assign((idx,m)=>{const fl=(idx/495)|0, sl=idx%495;return flipMove[fl*18+m]*495+sliceMove[sl*18+m];},{moves:18}));
 cornerSlicePrun=bfsPrune(40320*24, 0, Object.assign((idx,m)=>{const cp=(idx/24)|0, sp=idx%24;return cornerPermMove[cp*10+m]*24+slicePermMove[sp*10+m];},{moves:10}));
 edgeSlicePrun=bfsPrune(40320*24, 0, Object.assign((idx,m)=>{const ep=(idx/24)|0, sp=idx%24;return udEdgePermMove[ep*10+m]*24+slicePermMove[sp*10+m];},{moves:10}));
}
buildTables();
buildPrune();

// Search
const moveNames=['U','R','F','D','L','B'];
function moveToStr(mv){const axis=(mv/3)|0,p=mv%3;return moveNames[axis]+(p===0?'':p===1?'2':"'");}

// Phase2 IDA, returns array of phase2 move indices (into phase2Moves) or null. Node budget via object {nodes, limit}
function phase2Search(cp,ep,sp,maxDepth,budget){
 // iterative deepening from lower bound
 const lb0=Math.max(cornerSlicePrun[cp*24+sp], edgeSlicePrun[ep*24+sp]);
 for(let depth=lb0;depth<=maxDepth;depth++){
   const path=[];
   let found=null;
   function dfs(cp2,ep2,sp2,depthLeft,prevAxis){
     if(found)return true;
     if(budget.nodes++>budget.limit)return false;
     if(depthLeft===0){if(cp2===0&&ep2===0&&sp2===0){found=path.slice();return true;}return false;}
     const pr=Math.max(cornerSlicePrun[cp2*24+sp2], edgeSlicePrun[ep2*24+sp2]);
     if(pr>depthLeft)return false;
     for(let i=0;i<10;i++){
       const mv=phase2Moves[i];const axis=(mv/3)|0;
       if(axis===prevAxis)continue;
       if(prevAxis!==-1 && axis===prevAxis+3)continue; // avoid opposite after? phase2 axes: U/D opposite, allow only one order: skip D after U? Actually U then D is redundant order-wise but needed sometimes? Standard pruning: if axis is opposite, enforce order. Simplify: skip if axis+3===prevAxis (i.e., U after D) to enforce D before U? Keep simple: skip same axis only, plus skip opposite if prev was opposite and ... We'll keep only same-axis skip for correctness (slightly slower).
       // undo above opposite skip: we already continued for axis===prev+3, that means D(3) after U(0) skipped, U after D allowed. That's a valid canonical ordering (commuting faces).
       path.push(i);
       if(dfs(cornerPermMove[cp2*10+i],udEdgePermMove[ep2*10+i],slicePermMove[sp2*10+i],depthLeft-1,axis))return true;
       path.pop();
       if(budget.nodes>budget.limit)return false;
     }
     return false;
   }
   dfs(cp,ep,sp,depth,-1);
   if(found)return found;
   if(budget.nodes>budget.limit)return null;
 }
 return null;
}

function solveCubie(cubie){
 // check solved
 let solved=true;
 for(let i=0;i<8;i++)if(cubie.cp[i]!==i||cubie.co[i]!==0)solved=false;
 for(let i=0;i<12;i++)if(cubie.ep[i]!==i||cubie.eo[i]!==0)solved=false;
 if(solved)return [];
 const twist0=getTwist(cubie), flip0=getFlip(cubie), slice0=getSlice(cubie);
 let best=null; // array of 18-moves
 let bestLen=100;
 const NODE_BUDGET=4000000; // fixed deterministic per cube for improvement search
 let nodesUsed=0;
 // Phase1 IDA iterative deepening, collect solutions
 const lb0=Math.max(twistSlicePrun[twist0*495+slice0], flipSlicePrun[flip0*495+slice0]);
 // try phase1 depths from lb0 upward
 for(let p1Depth=lb0;p1Depth<=12;p1Depth++){
   if(best && p1Depth>=bestLen)break;
   const path1=[];
   let stopAll=false;
   function dfs1(tw,fl,sl,depthLeft,prevAxis){
     if(stopAll)return;
     if(nodesUsed++>NODE_BUDGET && best){stopAll=true;return;}
     if(depthLeft===0){
       if(tw===0&&fl===0&&sl===SLICE_GOAL){
         // compute phase2 coords by applying path1 to cubie
         let cc=cubie;
         for(const mv of path1)cc=applyMovePow(cc,(mv/3)|0,(mv%3)+1);
         const cp=getCornerPerm(cc),ep=getUDEdgePerm(cc),sp=getSlicePerm(cc);
         const maxP2=best? (bestLen-path1.length-1) : 18;
         if(maxP2<0)return;
         const budget={nodes:0,limit:400000};
         const p2=phase2Search(cp,ep,sp,maxP2,budget);
         nodesUsed+=budget.nodes;
         if(p2){
           const total=path1.concat(p2.map(i=>phase2Moves[i]));
           // merge adjacent same-axis moves at junction / within (phase1->phase2 boundary)
           const merged=mergeMoves(total);
           if(merged.length<bestLen){best=merged;bestLen=merged.length;}
           if(bestLen<=19)stopAll=true; // good enough, save budget
         }
       }
       return;
     }
     const pr=Math.max(twistSlicePrun[tw*495+sl], flipSlicePrun[fl*495+sl]);
     if(pr>depthLeft)return;
     // if even with 0 phase2 we cannot beat best, prune? phase2 lb unknown here, skip
     for(let mv=0;mv<18;mv++){
       const axis=(mv/3)|0;
       if(axis===prevAxis)continue;
       if(prevAxis!==-1 && axis===prevAxis+3)continue; // canonical: opposite face only in one order (e.g., D after U skipped, U after D allowed) - commuting faces
       path1.push(mv);
       dfs1(twistMove[tw*18+mv],flipMove[fl*18+mv],sliceMove[sl*18+mv],depthLeft-1,axis);
       path1.pop();
       if(stopAll)return;
     }
   }
   dfs1(twist0,flip0,slice0,p1Depth,-1);
   if(stopAll)break;
   if(best && p1Depth>=bestLen-1)break;
   // longer phase1 often yields shorter phase2; keep going until node budget or p1Depth>=bestLen
 }
 return best||[];
}
function mergeMoves(moves){
 const out=[];
 for(const mv of moves){
   if(out.length && ((out[out.length-1]/3)|0)===((mv/3)|0)){
     const prev=out.pop();
     const power=((prev%3)+1 + (mv%3)+1)%4;
     if(power!==0)out.push(((mv/3)|0)*3 + (power-1));
   }else out.push(mv);
 }
 return out;
}

function solveFaceletString(s){
 if(!s||s.length<54)return [];
 s=s.slice(0,54);
 const cubie=faceletToCubie(s);
 if(!cubie)return [];
 const moves=solveCubie(cubie);
 return moves.map(moveToStr);
}

function main(){
 const inputDir=process.argv[2]||process.env.MAKEFUN_INPUT_DIR||'/input';
 const outputDir=process.argv[3]||process.env.MAKEFUN_OUTPUT_DIR||'/output';
 let entries=[];
 try{entries=fs.readdirSync(inputDir,{withFileTypes:true});}catch(e){return;}
 const dirs=entries.filter(e=>e.isDirectory()).map(e=>e.name).sort();
 if(dirs.length===0){
   // files directly in inputDir named *.txt ?
   const files=entries.filter(e=>e.isFile()).map(e=>e.name).sort();
   for(const f of files){
     const id=f.replace(/\.txt$/,'');
     let content='';try{content=fs.readFileSync(path.join(inputDir,f),'utf8');}catch(e){}
     writeSolution(outputDir,id,content);
   }
   return;
 }
 for(const id of dirs){
   let content='';
   try{content=fs.readFileSync(path.join(inputDir,id,'cube.txt'),'utf8');}catch(e){content='';}
   writeSolution(outputDir,id,content);
 }
}
function writeSolution(outputDir,id,content){
 const outDir=path.join(outputDir,id);
 try{fs.mkdirSync(outDir,{recursive:true});}catch(e){}
 let sol=[];
 try{sol=solveFaceletString((content||'').trim().replace(/\s+/g,''));}catch(e){sol=[];}
 try{fs.writeFileSync(path.join(outDir,'solution.txt'),sol.join(' '),'utf8');}catch(e){}
}
main();
