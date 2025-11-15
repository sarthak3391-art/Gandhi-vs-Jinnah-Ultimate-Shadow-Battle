// Simple 2-player shadow fight style game
// Author: ChatGPT — drop-in, play, modify.

// Canvas setup
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = 960;
canvas.height = 540;

// UI hooks
const health1El = document.getElementById('health1');
const health2El = document.getElementById('health2');
const overlay = document.getElementById('overlay');
const resultEl = document.getElementById('result');
const restartBtn = document.getElementById('restart');
const messageEl = document.getElementById('message');

// Audio (tiny hit beep using WebAudio)
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function hitBeep(freq = 220, dur = 0.06){
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.frequency.value = freq;
  o.type = 'sine';
  o.connect(g);
  g.connect(audioCtx.destination);
  g.gain.value = 0.02;
  o.start();
  o.stop(audioCtx.currentTime + dur);
}

// Utility
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }

// Game constants
const G = 1500; // gravity
const GROUND = canvas.height - 70;
const FRICTION = 0.88;
const SCALE = 1;
const ATTACK_KNOCK = 220;
const ROUND_TIME = 99; // seconds

let keys = {};
window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; /* prevent default for arrows */ if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) e.preventDefault(); });
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) e.preventDefault(); });

// Player factory
function createPlayer(opts){
  return {
    name: opts.name,
    x: opts.x,
    y: opts.y,
    w: 36,
    h: 86,
    vx: 0,
    vy: 0,
    color: opts.color,
    facing: opts.x < canvas.width/2 ? 1 : -1, // 1 => right
    onGround: false,
    health: 100,
    attacking: false,
    attackTime: 0,
    lastHit: -999,
    controls: opts.controls,
    silhouette: opts.silhouette || 0 // different body proportions
  };
}

// controls mapping
const p1Controls = { left:'a', right:'d', jump:'w', attack:'s' };
const p2Controls = { left:'arrowleft', right:'arrowright', jump:'arrowup', attack:'arrowdown' };

let p1 = createPlayer({name:'Gandhi', x: 180, y: GROUND - 86, color:'#ffd166', controls:p1Controls});
let p2 = createPlayer({name:'Jinnah', x: 760, y: GROUND - 86, color:'#06d6a0', controls:p2Controls});

let lastTime = performance.now();
let running = true;
let winner = null;
let timeLeft = ROUND_TIME;
let lastTick = performance.now();

// Reset
function reset(){
  p1 = createPlayer({name:'Gandhi', x: 180, y: GROUND - 86, color:'#ffd166', controls:p1Controls});
  p2 = createPlayer({name:'Jinnah', x: 760, y: GROUND - 86, color:'#06d6a0', controls:p2Controls});
  running = true;
  winner = null;
  overlay.classList.add('hidden');
  timeLeft = ROUND_TIME;
  messageEl.innerText = 'Fight!';
}

// Attack box (in front of player)
function getAttackBox(player){
  const reach = 52 + (player.attacking ? 12 : 0);
  const w = reach;
  const h = 30;
  const cx = player.x + (player.facing > 0 ? player.w + 4 : -w - 4);
  const cy = player.y + 40;
  return { x: cx, y: cy, w, h };
}

// Simple rectangle collision
function rectsOverlap(a,b){
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// Apply damage and knockback
function applyHit(attacker, target){
  const now = performance.now();
  if(now - target.lastHit < 350) return false; // brief invuln
  target.lastHit = now;
  const damage = 8 + Math.floor(Math.random()*6);
  target.health = clamp(target.health - damage, 0, 100);
  const dir = (attacker.x < target.x) ? 1 : -1;
  target.vx =  Math.max(-400, Math.min(400, dir * ATTACK_KNOCK * 0.6));
  target.vy = -260;
  // sound
  hitBeep(200 + Math.random()*120, 0.05);
  // particles
  spawnHitParticles(target.x + target.w/2, target.y + 30, target.color);
  return true;
}

// Particles for hit effects
const particles = [];
function spawnHitParticles(x,y, color){
  for(let i=0;i<18;i++){
    particles.push({
      x, y,
      vx: (Math.random()-0.5)*380,
      vy: -Math.random()*300,
      life: 0.5 + Math.random()*0.6,
      size: 2 + Math.random()*4,
      color
    });
  }
}

// Update & physics
function update(dt){
  // timer
  timeLeft -= dt;
  if(timeLeft <= 0){
    running = false;
    // higher health wins; tie -> draw
    if(p1.health > p2.health) winner = p1;
    else if(p2.health > p1.health) winner = p2;
    else winner = null;
    endRound();
    return;
  }

  // Each player input & movement
  [p1, p2].forEach(p => {
    const c = p.controls;
    // horizontal input
    let inputLeft = keys[c.left] || false;
    let inputRight = keys[c.right] || false;
    if(inputLeft && !inputRight) {
      p.vx -= 2200 * dt;
      p.facing = -1;
    } else if(inputRight && !inputLeft) {
      p.vx += 2200 * dt;
      p.facing = 1;
    } else {
      p.vx *= Math.pow(FRICTION, dt*60);
    }

    // clamp horizontal speed
    p.vx = clamp(p.vx, -420, 420);

    // jump
    if((keys[c.jump] || false) && p.onGround){
      p.vy = -560;
      p.onGround = false;
    }

    // attack
    if((keys[c.attack] || false) && !p.attacking && (performance.now() - p.attackTime > 220)){
      p.attacking = true;
      p.attackTime = performance.now();
      // short attack animation
      setTimeout(()=>{ p.attacking = false; }, 160);
    }

    // gravity
    p.vy += G * dt;

    // integrate
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // ground collision
    if(p.y + p.h >= GROUND){
      p.y = GROUND - p.h;
      p.vy = 0;
      p.onGround = true;
    } else {
      p.onGround = false;
    }

    // arena bounds
    p.x = clamp(p.x, 20, canvas.width - p.w - 20);
  });

  // handle attacking collisions
  [ [p1,p2], [p2,p1] ].forEach(pair => {
    const attacker = pair[0], target = pair[1];
    if(attacker.attacking){
      const ab = getAttackBox(attacker);
      const tb = { x: target.x, y: target.y + 20, w: target.w, h: target.h - 30 };
      if(rectsOverlap(ab, tb)){
        if(applyHit(attacker, target)){
          // reduce health UI instantly
          updateHealthUI();
        }
      }
    }
  });

  // particles
  for(let i = particles.length -1; i>=0; i--){
    const p = particles[i];
    p.life -= dt;
    if(p.life <= 0) particles.splice(i,1);
    p.vy += 1200 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  // check for death
  if(p1.health <= 0 || p2.health <= 0){
    running = false;
    winner = (p1.health <= 0) ? p2 : p1;
    endRound();
  }
}

// Draw silhouette player
function drawPlayer(p){
  // shadow body
  ctx.save();
  ctx.translate(p.x + p.w/2, p.y + p.h/2);
  const scaleX = p.facing;
  ctx.scale(scaleX,1);
  ctx.fillStyle = 'rgba(0,0,0,0.95)';
  // body
  ctx.beginPath();
  ctx.ellipse(-p.w/2, -p.h/4, p.w*0.9, p.h*0.5, 0, 0, Math.PI*2);
  ctx.fill();
  // torso (stylized)
  ctx.fillRect(-p.w*0.6, -p.h*0.6, p.w*1.1, p.h*0.5);
  // head
  ctx.beginPath();
  ctx.ellipse(0, -p.h*0.95, p.w*0.6, p.w*0.6, 0, 0, Math.PI*2);
  ctx.fill();
  // arm (attack pose)
  if(p.attacking){
    ctx.save();
    ctx.translate(p.w*0.5, -p.h*0.25);
    ctx.rotate(-0.35);
    ctx.fillRect(0, 0, p.w*1.0, p.h*0.12);
    ctx.restore();
  } else {
    ctx.fillRect(-p.w*0.68, -p.h*0.18, p.w*0.4, p.h*0.12);
    ctx.fillRect(p.w*0.28, -p.h*0.18, p.w*0.4, p.h*0.12);
  }
  // legs
  ctx.fillRect(-p.w*0.55, -p.h*0.05, p.w*0.36, p.h*0.6);
  ctx.fillRect(p.w*0.18, -p.h*0.05, p.w*0.36, p.h*0.6);

  // subtle colored rim to hint identity
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 2;
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeRect(-p.w*0.6, -p.h*0.6, p.w*1.2, p.h*1.0);
  ctx.restore();
}

// Draw attack box (for debug style flair)
function drawAttackBox(ab){
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(ab.x, ab.y, ab.w, ab.h);
  ctx.globalAlpha = 1;
  ctx.restore();
}

// Floor & background
function drawBackground(){
  // sky gradient already set; add soft spotlight
  const g = ctx.createLinearGradient(0,0,0,canvas.height);
  g.addColorStop(0, 'rgba(10,20,40,0.3)');
  g.addColorStop(0.5, 'rgba(8,14,28,0.1)');
  g.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = g;
  ctx.fillRect(0,0,canvas.width,canvas.height);

  // ground
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, GROUND, canvas.width, canvas.height - GROUND);

  // runway spotlight
  const sg = ctx.createRadialGradient(canvas.width/2, GROUND-20, 20, canvas.width/2, GROUND+40, 360);
  sg.addColorStop(0, 'rgba(255,255,255,0.06)');
  sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, GROUND-80, canvas.width, 180);

  // decorative pillars / silhouette crowd
  for(let i=0;i<8;i++){
    const w = 12 + (i%3)*4;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(30 + i*110, GROUND-30 - (i%2)*8, w, 40 + (i%3)*8);
  }
}

// HUD update
function updateHealthUI(){
  health1El.style.width = p1.health + '%';
  health2El.style.width = p2.health + '%';
}

// render
function render(){
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawBackground();

  // draw players' shadows for depth
  [p1,p2].forEach(p=>{
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(p.x + p.w/2, GROUND - 12, p.w*1.4, 8, 0, 0, Math.PI*2);
    ctx.fill();
    ctx.restore();
  });

  // attack boxes (soft)
  if(p1.attacking) drawAttackBox(getAttackBox(p1));
  if(p2.attacking) drawAttackBox(getAttackBox(p2));

  // draw players
  drawPlayer(p1);
  drawPlayer(p2);

  // draw particles
  particles.forEach(pt=>{
    ctx.beginPath();
    ctx.fillStyle = pt.color || '#fff';
    ctx.globalAlpha = clamp(pt.life,0,1);
    ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI*2);
    ctx.fill();
    ctx.globalAlpha = 1;
  });

  // time & center UI overlay
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(canvas.width/2 - 64, 12, 128, 30);
  ctx.fillStyle = '#e6eef7';
  ctx.font = '600 16px Inter, Arial';
  ctx.textAlign = 'center';
  ctx.fillText(Math.ceil(timeLeft) + 's', canvas.width/2, 34);

  // names on canvas (subtle)
  ctx.textAlign = 'left';
  ctx.font = '700 14px Inter';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillText(p1.name, p1.x - 6, p1.y - 12);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillText(p2.name, p2.x + p2.w + 6, p2.y - 12);
}

// Round end
function endRound(){
  overlay.classList.remove('hidden');
  if(winner){
    resultEl.innerText = `${winner.name} wins!`;
  } else {
    resultEl.innerText = `Draw`;
  }
}

// Main loop
function loop(now){
  const dt = Math.min(0.03, (now - lastTime)/1000);
  lastTime = now;
  if(running){
    update(dt);
  }
  render();
  updateHealthUI();
  requestAnimationFrame(loop);
}

// init
reset();
requestAnimationFrame(loop);

// restart handler
restartBtn.addEventListener('click', ()=>{
  reset();
});

// small tip: press space to nudge time? (fun)
window.addEventListener('keydown', (e)=>{
  if(e.code === 'Space'){
    messageEl.innerText = 'You pressed Space — have fun!';
  }
});
