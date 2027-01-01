const R=require(process.argv[2]);const K=R.T;
for(const Tc of [12,8,6,3]){
  const game={T:K,hunted:Tc===3,cycle:{T:Tc,anchor:{t:0,p:0,T:Tc,index:0,start:0},p:0}};
  let bs;try{bs=R.beatsBetween(0,Tc*3,game,{minGain:K.MASK_GAIN});}catch(e){console.log('err',e.message);continue}
  const ts=bs.map(b=>b.t).sort((a,b)=>a-b);
  // coverage fraction
  let cov=0,N=0;for(let t=Tc;t<Tc*2;t+=0.002){N++;if(ts.some(x=>Math.abs(x-t)<=K.STEP_WIN))cov++;}
  const inC=ts.filter(t=>t>=Tc&&t<Tc*2);const gaps=inC.slice(1).map((t,i)=>t-inC[i]).filter(g=>g>1e-6);
  gaps.sort((a,b)=>a-b);
  console.log('一圈',Tc,'秒：可蓋腳步的拍',inC.length,'個；隨機時間點落在窗內比例',(cov/N*100).toFixed(0)+'%','；拍距中位',gaps[Math.floor(gaps.length/2)].toFixed(2),'最小',gaps[0].toFixed(2),'最大',gaps[gaps.length-1].toFixed(2));
}
