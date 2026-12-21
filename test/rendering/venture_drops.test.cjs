const {test}=require('node:test');
const assert=require('node:assert/strict');
const {path,draw}=require('../../src/rendering/venture_drops.js');

test('all projectile paths reach the same point at the scoring instant',()=>{
  for(const length of [0,12,540])for(const player of [true,false])for(const power of [1,1.12,1.45]){
    for(let op=0;op<4;op++) for(let i=0;i<[3,1,4,2][op];i++){
      const at=u=>path(op,player,power,i,length,u);
      assert.equal(at(0).x,0);
      assert.ok(Math.abs(at(0).y)<1e-8);
      assert.equal(at(1).x,length);
      assert.ok(Math.abs(at(1).y)<1e-8);
      let x=0;
      for(let j=1;j<=100;j++) {
        const point=at(j/100);
        assert.ok(Number.isFinite(point.y) && point.x>=x);
        x=point.x;
      }
    }
  }
});

test('burst, spread, helix, Twin Arc and Nova retain distinct trajectories',()=>{
  const at=(op,i,t=0.5)=>path(op,false,1,i,400,t);
  assert.deepEqual([0,1,2].map(i=>at(0,i).x),[200,179,158]);
  assert.equal(at(1,0).y,0);
  assert.deepEqual([0,1,2,3].map(i=>at(2,i).y),[-21,-7,7,21]);
  assert.ok(at(3,0,0.2).y*at(3,1,0.2).y<0);
  assert.ok(at(3,0,0.2).y*at(3,0,0.3).y<0);
  assert.equal(path(0,true,1,0,400,0.25).y,0);
  assert.ok(path(0,true,1.12,0,400,0.25).y>0);
  assert.equal(path(0,true,1.45,0,400,0.5).y,38);
});

test('contact emits a flat sheet and directional spray that expires on game time',()=>{
  function sample(kind,t) {
    const drops=[];
    const ctx={
      save(){},restore(){},beginPath(){},fill(){},stroke(){},moveTo(){},lineTo(){},
      arc(){},quadraticCurveTo(){},rotate(){},drawImage(){},
      createLinearGradient(){return {addColorStop(){}};},
      translate(x,y){this.pos=[x,y];},
      scale(w,h){drops.push([...this.pos,w,h]);}
    };
    draw(ctx,{armour:{}},0,0,320,0,t,0.18,0,kind,1);
    return drops;
  }
  const impact=sample('hit',0.205);
  assert.equal(impact.length,21);
  assert.ok(impact[0][2]>4*impact[0][3]);
  assert.ok(impact.filter(([x])=>x<0).length>=16);
  assert.ok(impact.some(([,y])=>y>1) && impact.some(([,y])=>y< -1));
  assert.equal(sample('ship-hit',0.025).length,21);
  assert.equal(sample('hit',0.10).length,7);
  assert.equal(sample('hit',0.74).length,0);
  assert.equal(sample('ship-hit',0.56).length,0);
});
