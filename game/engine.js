(function (root) {
  const W=2000, FLOOR=500, GRAVITY=1650;
  const classes={knight:{name:'騎士',color:'#f06c78',hp:125,speed:265,damage:13,range:82,rate:.48,projectile:false,skill:'突進斬り'},mage:{name:'魔法使い',color:'#bb82ff',hp:95,speed:250,damage:12,range:390,rate:.72,projectile:true,skill:'魔法の爆発'},sniper:{name:'狙撃手',color:'#74d9f4',hp:100,speed:275,damage:16,range:540,rate:.86,projectile:true,skill:'貫通弾'}};
  const platforms=[{x:340,y:385,w:240,h:16},{x:720,y:315,w:220,h:16},{x:1080,y:385,w:240,h:16},{x:1480,y:320,w:230,h:16}];

  function emptyInput(){return{left:false,right:false,jump:false,attack:false,skill:false}}
  function fighter(kind,x,face,ai=false){const c=classes[kind];return{kind,x,y:FLOOR-58,vx:0,vy:0,face,hp:c.hp,maxHp:c.hp,speed:c.speed,ground:true,jumps:0,attackCd:0,skillCd:0,invuln:0,ai,aiThink:0,aiMove:0,aiJump:0,anim:0}}

  function createMatch(playerKind,enemyKind,playerIndex=0,ai=false){
    const state={
      player:fighter(playerKind,playerIndex===0?270:1730,playerIndex===0?1:-1),
      enemy:fighter(enemyKind,playerIndex===0?1730:270,playerIndex===0?-1:1,ai),
      projectiles:[],particles:[],elapsed:0,screenShake:0
    };
    let localInput=emptyInput(),remoteInput=emptyInput();
    const {player,enemy,projectiles,particles}=state;

    function burst(x,y,n,color){for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,s=35+Math.random()*180;particles.push({x,y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,life:.25+Math.random()*.4,max:.65,color,r:2+Math.random()*3})}}
    function jump(f){if(f.jumps>=2)return;f.vy=-630;f.ground=false;f.jumps++;burst(f.x,f.y+58,8,f.jumps===2?'#b9a8ff':'#d7e8ff')}
    function hit(target,damage,dir,knock=115){if(target.invuln>0)return;target.hp=Math.max(0,target.hp-damage);target.invuln=.22;target.x=Math.max(35,Math.min(W-35,target.x+dir*knock));target.vy=-150;state.screenShake=7;burst(target.x,target.y+26,10,'#ffb3a5')}
    function attack(a,b,isAi){const c=classes[a.kind];if(a.attackCd>0)return;a.attackCd=c.rate*(isAi?1.2:1);if(c.projectile){const speed=a.kind==='sniper'?850:520;projectiles.push({x:a.x+a.face*28,y:a.y+24,vx:a.face*speed,owner:a,damage:c.damage,r:a.kind==='sniper'?5:10,color:c.color,life:1.4,skill:false});burst(a.x+a.face*22,a.y+25,4,c.color)}else{const dist=Math.abs(a.x-b.x);if(dist<c.range&&Math.abs(a.y-b.y)<76){const dir=Math.sign(b.x-a.x)||a.face;hit(b,c.damage,dir);burst(b.x,b.y+30,9,'#ffe9a8')}}}
    function skill(a,b){if(a.skillCd>0)return;const c=classes[a.kind];a.skillCd= a.kind==='knight'?4.5:6.5;if(a.kind==='knight'){a.x+=a.face*125;hit(b,22,a.face,92);burst(a.x,a.y+25,13,'#fff0ad')}else if(a.kind==='mage'){projectiles.push({x:a.x+a.face*25,y:a.y+20,vx:a.face*360,owner:a,damage:21,r:25,color:'#d49aff',life:1.1,skill:true});burst(a.x+a.face*25,a.y+20,10,'#edc9ff')}else{projectiles.push({x:a.x+a.face*28,y:a.y+25,vx:a.face*1050,owner:a,damage:27,r:7,color:'#9cf2ff',life:1.2,skill:true});burst(a.x+a.face*25,a.y+25,8,'#c7fbff')}}

    function setInput(side,input){
      if(side!=='player'&&side!=='enemy')throw new Error('Invalid fighter side: '+side);
      const local=side==='player',f=local?player:enemy,target=local?enemy:player,previous=local?localInput:remoteInput;
      if(input.jump&&!previous.jump)jump(f);
      if(input.attack&&!previous.attack)attack(f,target,false);
      if(input.skill&&!previous.skill)skill(f,target);
      if(local)localInput={...input};else remoteInput={...input};
    }
    function applyInput(f,target,input){f.vx=0;if(input.left)f.vx=-f.speed;if(input.right)f.vx=f.speed;if(f.vx)f.face=Math.sign(f.vx);else f.face=Math.sign(target.x-f.x)||f.face;if(input.attack)attack(f,target,false);if(input.skill)skill(f,target)}
    function aiUpdate(dt){enemy.aiThink-=dt;const dist=player.x-enemy.x,abs=Math.abs(dist),c=classes[enemy.kind];enemy.face=Math.sign(dist)||enemy.face;if(enemy.aiThink<=0){enemy.aiThink=.12+Math.random()*.16;enemy.aiMove=abs>c.range*.72?Math.sign(dist):abs<c.range*.4?-Math.sign(dist):0;if(Math.random()<.14&&enemy.ground&&Math.abs(player.y-enemy.y)>55)enemy.aiJump=.18}
      enemy.vx=enemy.aiMove*enemy.speed*.78;if(enemy.aiJump>0){enemy.aiJump-=dt;if(enemy.ground)jump(enemy)}if(player.y<enemy.y-55&&enemy.ground&&Math.random()<dt*.75)jump(enemy);if(abs<c.range*1.12&&Math.abs(player.y-enemy.y)<150)attack(enemy,player,true);if(abs<390&&enemy.skillCd<=0&&Math.random()<dt*.7)skill(enemy,player)
    }
    function updateFighter(f,dt,height){f.attackCd=Math.max(0,f.attackCd-dt);f.skillCd=Math.max(0,f.skillCd-dt);f.invuln=Math.max(0,f.invuln-dt);f.anim+=dt*9;f.vy+=GRAVITY*dt;f.x+=f.vx*dt;f.y+=f.vy*dt;f.x=Math.max(35,Math.min(W-35,f.x));
      let landed=false;const oldBottom=f.y+58;if(f.vy>=0&&oldBottom>=FLOOR&&oldBottom-f.vy*dt<=FLOOR){f.y=FLOOR-58;f.vy=0;f.ground=true;f.jumps=0;landed=true}
      for(const p of platforms){const bottom=f.y+58;if(f.vy>=0&&bottom>=p.y&&bottom-f.vy*dt<=p.y&&f.x>p.x-24&&f.x<p.x+p.w+24){f.y=p.y-58;f.vy=0;f.ground=true;f.jumps=0;landed=true}}
      if(!landed&&f.y+58<FLOOR)f.ground=false;if(f.y>height+300){f.y=FLOOR-58;f.vy=0;f.hp-=8}
    }
    function update(dt,height){
      state.elapsed+=dt;applyInput(player,enemy,localInput);if(ai)aiUpdate(dt);else applyInput(enemy,player,remoteInput);updateFighter(player,dt,height);updateFighter(enemy,dt,height);
      for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];p.x+=p.vx*dt;p.life-=dt;const target=p.owner===player?enemy:player;if(Math.abs(p.x-target.x)<p.r+22&&Math.abs(p.y-(target.y+28))<p.r+28){hit(target,p.damage,Math.sign(p.vx),p.skill?145:90);burst(p.x,p.y,8,p.color);projectiles.splice(i,1);continue}if(p.life<=0||p.x<0||p.x>W)projectiles.splice(i,1)}
      for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=400*dt;p.life-=dt;if(p.life<=0)particles.splice(i,1)}
      state.screenShake=Math.max(0,state.screenShake-dt*28);
      return player.hp<=0||enemy.hp<=0||state.elapsed>=60;
    }
    return {state,setInput,update};
  }
  root.SkyboundGame={W,FLOOR,classes,platforms,emptyInput,createMatch};
})(globalThis);
