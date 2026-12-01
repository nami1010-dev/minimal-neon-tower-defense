(() => {
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const waveDisplay = document.getElementById('wave-display');
  const livesDisplay = document.getElementById('lives-display');
  const goldDisplay = document.getElementById('gold-display');
  const startWaveBtn = document.getElementById('start-wave-btn');
  const speedBtn = document.getElementById('speed-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const muteBtn = document.getElementById('mute-btn');
  const gameOverOverlay = document.getElementById('game-over-overlay');
  const finalWaveText = document.getElementById('final-wave-text');
  const restartBtn = document.getElementById('restart-btn');

  const turretCards = document.querySelectorAll('.turret-card');
  const turretPopup = document.getElementById('turret-popup');
  const popupTitle = document.getElementById('popup-title');
  const upgradeBtn = document.getElementById('upgrade-btn');
  const sellBtn = document.getElementById('sell-btn');

  // Web Audio API 효과음 합성기
  const SoundFX = (() => {
    let audioCtx = null;
    let isMuted = false;

    function getCtx() {
      if (!audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) audioCtx = new Ctx();
      }
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
      }
      return audioCtx;
    }

    function playLaser() {
      if (isMuted) return;
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.09);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }

    function playExplosion() {
      if (isMuted) return;
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const bufferSize = ac.sampleRate * 0.22;
      const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const noise = ac.createBufferSource();
      noise.buffer = buffer;

      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(600, now);
      filter.frequency.exponentialRampToValueAtTime(90, now + 0.22);

      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      noise.start(now);
    }

    function playBuild() {
      if (isMuted) return;
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      [440, 660].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.09, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.1);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.1);
      });
    }

    function playWaveClear() {
      if (isMuted) return;
      const ac = getCtx();
      if (!ac) return;
      const now = ac.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = 'triangle';
        const start = now + idx * 0.08;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.1, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(start);
        osc.stop(start + 0.18);
      });
    }

    function toggleMute() {
      isMuted = !isMuted;
      return isMuted;
    }

    return { playLaser, playExplosion, playBuild, playWaveClear, toggleMute };
  })();

  // 그리드 및 맵 상수
  const TILE_SIZE = 40;
  const COLS = canvas.width / TILE_SIZE; // 20
  const ROWS = canvas.height / TILE_SIZE; // 14

  // 게임 밸런스 상수
  const INITIAL_LIVES = 20;
  const INITIAL_GOLD = 150;
  const PROJECTILE_SPEED = 420;
  const MAX_TURRET_LEVEL = 4;

  // 포탑 3종 정의
  const TURRET_TYPES = {
    pulse: {
      name: '펄스 포탑',
      cost: 50,
      range: 135,
      fireRate: 0.6,
      damage: 22,
      color: '#00f0ff',
    },
    cannon: {
      name: '캐논 포탑',
      cost: 100,
      range: 145,
      fireRate: 1.5,
      damage: 45,
      splashRadius: 65,
      color: '#fbbf24',
    },
    frost: {
      name: '프로스트 포탑',
      cost: 80,
      range: 120,
      fireRate: 1.4,
      damage: 8,
      slowFactor: 0.5,
      slowDuration: 3.0,
      color: '#38bdf8',
    },
  };

  // 적 유형 정의
  const ENEMY_TYPES = {
    normal: {
      shape: 'circle',
      color: '#ff2a85',
      radius: 11,
      hpMult: 1.0,
      speedMult: 1.0,
      rewardMult: 1.0,
    },
    rusher: {
      shape: 'triangle',
      color: '#f97316',
      radius: 10,
      hpMult: 0.65,
      speedMult: 1.65,
      rewardMult: 0.9,
    },
    tank: {
      shape: 'hexagon',
      color: '#a855f7',
      radius: 14,
      hpMult: 2.4,
      speedMult: 0.62,
      rewardMult: 1.8,
    },
  };

  // 시작점(Spawn) -> 도착점(Base) 구불구불한 경로
  const WAYPOINTS = [
    { col: 0, row: 2 },
    { col: 4, row: 2 },
    { col: 4, row: 10 },
    { col: 9, row: 10 },
    { col: 9, row: 3 },
    { col: 14, row: 3 },
    { col: 14, row: 11 },
    { col: 19, row: 11 },
  ];

  const pathTiles = new Set();
  function buildPathTiles() {
    pathTiles.clear();
    for (let i = 0; i < WAYPOINTS.length - 1; i++) {
      const a = WAYPOINTS[i];
      const b = WAYPOINTS[i + 1];
      const dc = Math.sign(b.col - a.col);
      const dr = Math.sign(b.row - a.row);
      let c = a.col;
      let r = a.row;
      pathTiles.add(`${c},${r}`);
      while (c !== b.col || r !== b.row) {
        c += dc;
        r += dr;
        pathTiles.add(`${c},${r}`);
      }
    }
  }
  buildPathTiles();

  function tileCenter(col, row) {
    return {
      x: col * TILE_SIZE + TILE_SIZE / 2,
      y: row * TILE_SIZE + TILE_SIZE / 2,
    };
  }

  let state = {
    lives: INITIAL_LIVES,
    gold: INITIAL_GOLD,
    wave: 0,
    isWaveActive: false,
    isGameOver: false,
    isPaused: false,
    gameSpeed: 1,
    selectedType: 'pulse',
    selectedTurret: null,
    spawnQueue: [],
    spawnTimer: 0,
    spawnInterval: 0.85,
    turrets: [],
    enemies: [],
    projectiles: [],
    effects: [], // 폭발 및 냉기 파동 원형 이펙트
    particles: [],
    floatingTexts: [],
    hoverTile: null,
  };

  function resetGame() {
    state = {
      lives: INITIAL_LIVES,
      gold: INITIAL_GOLD,
      wave: 0,
      isWaveActive: false,
      isGameOver: false,
      isPaused: false,
      gameSpeed: state.gameSpeed,
      selectedType: state.selectedType,
      selectedTurret: null,
      spawnQueue: [],
      spawnTimer: 0,
      spawnInterval: 0.85,
      turrets: [],
      enemies: [],
      projectiles: [],
      effects: [],
      particles: [],
      floatingTexts: [],
      hoverTile: null,
    };
    pauseBtn.textContent = '일시정지';
    pauseBtn.classList.remove('active-toggle');
    hideTurretPopup();
    gameOverOverlay.classList.add('hidden');
    startWaveBtn.disabled = false;
    updateHUD();
  }

  function updateHUD() {
    waveDisplay.textContent = state.wave;
    livesDisplay.textContent = state.lives;
    goldDisplay.textContent = state.gold;
    startWaveBtn.disabled = state.isWaveActive || state.isGameOver;
    if (state.selectedTurret) {
      refreshTurretPopup();
    }
  }

  function getUpgradeCost(turret) {
    return Math.round(TURRET_TYPES[turret.type].cost * (0.75 + turret.level * 0.25));
  }

  function getSellRefund(turret) {
    return Math.round(TURRET_TYPES[turret.type].cost * 0.7);
  }

  function showTurretPopup(turret) {
    state.selectedTurret = turret;
    refreshTurretPopup();

    const popupX = Math.max(95, Math.min(canvas.width - 95, turret.x));
    const popupY = Math.max(95, turret.y - 22);
    turretPopup.style.left = `${popupX}px`;
    turretPopup.style.top = `${popupY}px`;
    turretPopup.classList.remove('hidden');
  }

  function refreshTurretPopup() {
    const turret = state.selectedTurret;
    if (!turret) return;
    const spec = TURRET_TYPES[turret.type];
    popupTitle.textContent = `${spec.name} Lv.${turret.level}`;

    if (turret.level >= MAX_TURRET_LEVEL) {
      upgradeBtn.textContent = '최대 레벨 (MAX)';
      upgradeBtn.disabled = true;
    } else {
      const upgCost = getUpgradeCost(turret);
      upgradeBtn.textContent = `업그레이드 (${upgCost}G)`;
      upgradeBtn.disabled = state.gold < upgCost;
    }

    const refund = getSellRefund(turret);
    sellBtn.textContent = `판매 (+${refund}G)`;
  }

  function hideTurretPopup() {
    state.selectedTurret = null;
    turretPopup.classList.add('hidden');
  }

  // 웨이브 구성 및 시작
  function buildWaveQueue(wave) {
    const count = 6 + wave * 3;
    const queue = [];
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      if (wave >= 3 && roll < 0.22) {
        queue.push('tank');
      } else if (wave >= 2 && roll < 0.5) {
        queue.push('rusher');
      } else {
        queue.push('normal');
      }
    }
    return queue;
  }

  function startWave() {
    if (state.isWaveActive || state.isGameOver) return;
    state.wave += 1;
    state.isWaveActive = true;
    state.spawnQueue = buildWaveQueue(state.wave);
    state.spawnInterval = Math.max(0.35, 0.85 - state.wave * 0.04);
    state.spawnTimer = 0.1;
    updateHUD();
  }

  function spawnEnemy(typeKey) {
    const start = tileCenter(WAYPOINTS[0].col, WAYPOINTS[0].row);
    const spec = ENEMY_TYPES[typeKey] || ENEMY_TYPES.normal;
    const baseHp = 50 + state.wave * 24;
    const baseSpeed = 62 + Math.min(65, state.wave * 3.5);
    const baseReward = 14 + Math.floor(state.wave / 2) * 3;

    const maxHp = Math.round(baseHp * spec.hpMult);
    state.enemies.push({
      type: typeKey,
      shape: spec.shape,
      color: spec.color,
      radius: spec.radius,
      x: start.x,
      y: start.y,
      waypointIndex: 1,
      hp: maxHp,
      maxHp,
      speed: baseSpeed * spec.speedMult,
      reward: Math.round(baseReward * spec.rewardMult),
      slowTimer: 0,
      slowFactor: 1,
      progress: 0,
    });
  }

  function createParticles(x, y, color, count = 10, geometric = false) {
    const shapes = ['triangle', 'square', 'diamond'];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 45 + Math.random() * 110;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        geometric,
        shape: shapes[i % shapes.length],
        size: geometric ? 3 + Math.random() * 3 : 2.5,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 10,
      });
    }
  }

  function addFloatingText(x, y, text, color = '#f8fafc') {
    state.floatingTexts.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y - 14,
      text,
      color,
      life: 0.65,
      maxLife: 0.65,
    });
  }

  function damageEnemy(enemy, amount, color = '#f8fafc') {
    enemy.hp -= amount;
    addFloatingText(enemy.x, enemy.y, `-${amount}`, color);
    if (enemy.hp <= 0) {
      const idx = state.enemies.indexOf(enemy);
      if (idx !== -1) {
        state.enemies.splice(idx, 1);
        state.gold += enemy.reward;
        createParticles(enemy.x, enemy.y, enemy.color, 14, true);
        updateHUD();
      }
    }
  }

  // 업데이트 루프
  function update(dt) {
    if (state.isGameOver) return;

    // 적 스폰
    if (state.isWaveActive && state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const nextType = state.spawnQueue.shift();
        spawnEnemy(nextType);
        state.spawnTimer = state.spawnInterval;
      }
    }

    // 적 이동 및 슬로우 타이머
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const enemy = state.enemies[i];
      if (enemy.slowTimer > 0) {
        enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
        if (enemy.slowTimer === 0) enemy.slowFactor = 1;
      }

      const targetWp = WAYPOINTS[enemy.waypointIndex];
      const target = tileCenter(targetWp.col, targetWp.row);
      const dx = target.x - enemy.x;
      const dy = target.y - enemy.y;
      const dist = Math.hypot(dx, dy);
      const step = enemy.speed * enemy.slowFactor * dt;

      if (dist <= step) {
        enemy.x = target.x;
        enemy.y = target.y;
        enemy.progress += dist;
        enemy.waypointIndex += 1;

        if (enemy.waypointIndex >= WAYPOINTS.length) {
          state.enemies.splice(i, 1);
          state.lives = Math.max(0, state.lives - 1);
          createParticles(target.x, target.y, '#ff2a85', 14);
          updateHUD();

          if (state.lives <= 0) {
            state.isGameOver = true;
            hideTurretPopup();
            finalWaveText.textContent = `도달 웨이브: ${state.wave}`;
            gameOverOverlay.classList.remove('hidden');
            updateHUD();
            return;
          }
        }
      } else {
        enemy.x += (dx / dist) * step;
        enemy.y += (dy / dist) * step;
        enemy.progress += step;
      }
    }

    // 포탑 공격
    for (const turret of state.turrets) {
      turret.cooldown = Math.max(0, turret.cooldown - dt);

      if (turret.type === 'frost') {
        // 프로스트 포탑: 사거리 내 적이 있으면 냉기 파동 발동
        const inRange = state.enemies.filter(
          (e) => Math.hypot(e.x - turret.x, e.y - turret.y) <= turret.range
        );
        if (inRange.length > 0 && turret.cooldown <= 0) {
          turret.cooldown = turret.fireRate;
          state.effects.push({
            x: turret.x,
            y: turret.y,
            radius: 10,
            maxRadius: turret.range,
            color: '#38bdf8',
            life: 0.35,
            maxLife: 0.35,
          });
          for (const enemy of inRange) {
            enemy.slowFactor = TURRET_TYPES.frost.slowFactor;
            enemy.slowTimer = TURRET_TYPES.frost.slowDuration;
            damageEnemy(enemy, turret.damage, '#38bdf8');
          }
          SoundFX.playLaser();
        }
        continue;
      }

      // 펄스 / 캐논 포탑: 사거리 내 가장 앞선 적 조준
      let bestTarget = null;
      let bestProgress = -1;
      for (const enemy of state.enemies) {
        const dist = Math.hypot(enemy.x - turret.x, enemy.y - turret.y);
        if (dist <= turret.range && enemy.progress > bestProgress) {
          bestProgress = enemy.progress;
          bestTarget = enemy;
        }
      }

      if (bestTarget) {
        turret.angle = Math.atan2(bestTarget.y - turret.y, bestTarget.x - turret.x);
        if (turret.cooldown <= 0) {
          turret.cooldown = turret.fireRate;
          if (turret.type === 'pulse') SoundFX.playLaser();
          state.projectiles.push({
            type: turret.type,
            x: turret.x + Math.cos(turret.angle) * 14,
            y: turret.y + Math.sin(turret.angle) * 14,
            target: bestTarget,
            speed: turret.type === 'cannon' ? 320 : PROJECTILE_SPEED,
            damage: turret.damage,
            splashRadius: turret.splashRadius || 0,
            color: TURRET_TYPES[turret.type].color,
          });
        }
      }
    }

    // 투사체 이동 및 명중
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const proj = state.projectiles[i];
      const target = proj.target;

      if (!state.enemies.includes(target)) {
        state.projectiles.splice(i, 1);
        continue;
      }

      const dx = target.x - proj.x;
      const dy = target.y - proj.y;
      const dist = Math.hypot(dx, dy);
      const step = proj.speed * dt;

      if (dist <= step + target.radius * 0.5) {
        state.projectiles.splice(i, 1);

        if (proj.type === 'cannon') {
          // 광역 스플래시 데미지 + 폭발 원형 이펙트
          state.effects.push({
            x: target.x,
            y: target.y,
            radius: 8,
            maxRadius: proj.splashRadius,
            color: '#fbbf24',
            life: 0.3,
            maxLife: 0.3,
          });
          createParticles(target.x, target.y, '#fbbf24', 12);
          SoundFX.playExplosion();

          const targetsHit = state.enemies.filter(
            (e) => Math.hypot(e.x - target.x, e.y - target.y) <= proj.splashRadius
          );
          for (const e of targetsHit) {
            damageEnemy(e, proj.damage, '#fbbf24');
          }
        } else {
          createParticles(target.x, target.y, '#00f0ff', 5);
          damageEnemy(target, proj.damage, '#00f0ff');
        }
      } else {
        proj.x += (dx / dist) * step;
        proj.y += (dy / dist) * step;
      }
    }

    // 원형 이펙트 업데이트
    for (let i = state.effects.length - 1; i >= 0; i--) {
      const ef = state.effects[i];
      ef.life -= dt;
      const t = 1 - ef.life / ef.maxLife;
      ef.radius = ef.maxRadius * t;
      if (ef.life <= 0) {
        state.effects.splice(i, 1);
      }
    }

    // 파티클 업데이트
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.rotSpeed * dt;
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
      }
    }

    // 플로팅 대미지 텍스트 업데이트
    for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) {
        state.floatingTexts.splice(i, 1);
      }
    }

    // 웨이브 종료 확인
    if (state.isWaveActive && state.spawnQueue.length === 0 && state.enemies.length === 0) {
      state.isWaveActive = false;
      SoundFX.playWaveClear();
      updateHUD();
    }
  }

  // 렌더링
  function drawGrid() {
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= COLS; c++) {
      ctx.beginPath();
      ctx.moveTo(c * TILE_SIZE, 0);
      ctx.lineTo(c * TILE_SIZE, canvas.height);
      ctx.stroke();
    }
    for (let r = 0; r <= ROWS; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * TILE_SIZE);
      ctx.lineTo(canvas.width, r * TILE_SIZE);
      ctx.stroke();
    }
  }

  function drawPath() {
    for (const key of pathTiles) {
      const [col, row] = key.split(',').map(Number);
      ctx.fillStyle = 'rgba(15, 25, 45, 0.95)';
      ctx.fillRect(col * TILE_SIZE + 1, row * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }

    ctx.save();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    WAYPOINTS.forEach((wp, idx) => {
      const pt = tileCenter(wp.col, wp.row);
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    const spawn = tileCenter(WAYPOINTS[0].col, WAYPOINTS[0].row);
    const base = tileCenter(
      WAYPOINTS[WAYPOINTS.length - 1].col,
      WAYPOINTS[WAYPOINTS.length - 1].row
    );

    ctx.save();
    ctx.fillStyle = '#22c55e';
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(spawn.x, spawn.y, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ff2a85';
    ctx.shadowColor = '#ff2a85';
    ctx.shadowBlur = 14;
    ctx.fillRect(base.x - 11, base.y - 11, 22, 22);
    ctx.restore();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SPAWN', spawn.x, spawn.y - 14);
    ctx.fillText('BASE', base.x, base.y - 15);
  }

  function drawRangeCircle(x, y, range, color = 'rgba(0, 240, 255, 0.65)') {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(x, y, range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawHoverAndSelection() {
    if (state.selectedTurret) {
      const t = state.selectedTurret;
      drawRangeCircle(t.x, t.y, t.range, TURRET_TYPES[t.type].color);
    }

    if (!state.hoverTile || state.isGameOver) return;
    const { col, row } = state.hoverTile;
    const key = `${col},${row}`;
    const existingTurret = state.turrets.find((t) => t.col === col && t.row === row);

    if (existingTurret) {
      if (existingTurret !== state.selectedTurret) {
        drawRangeCircle(
          existingTurret.x,
          existingTurret.y,
          existingTurret.range,
          'rgba(255, 255, 255, 0.45)'
        );
      }
      return;
    }

    if (pathTiles.has(key)) return;

    const spec = TURRET_TYPES[state.selectedType];
    const center = tileCenter(col, row);
    const canAfford = state.gold >= spec.cost;
    ctx.fillStyle = canAfford ? 'rgba(0, 240, 255, 0.16)' : 'rgba(255, 42, 133, 0.16)';
    ctx.fillRect(col * TILE_SIZE + 2, row * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4);

    if (canAfford) {
      drawRangeCircle(center.x, center.y, spec.range, 'rgba(0, 240, 255, 0.35)');
    }
  }

  function drawTurrets() {
    for (const turret of state.turrets) {
      const color = TURRET_TYPES[turret.type].color;
      ctx.save();
      ctx.translate(turret.x, turret.y);

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (turret.type === 'frost') {
        // 프로스트 코어 결정
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.rotate(turret.angle);
        ctx.fillStyle = color;
        const barrelWidth = turret.type === 'cannon' ? 8 : 5;
        ctx.fillRect(0, -barrelWidth / 2, 17, barrelWidth);
      }

      // 레벨 표시 점
      ctx.fillStyle = '#f8fafc';
      for (let i = 0; i < turret.level; i++) {
        ctx.beginPath();
        ctx.arc(-6 + i * 4, 17, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawPolygon(x, y, radius, sides, rotation = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const angle = rotation + (i * Math.PI * 2) / sides;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawEnemies() {
    for (const enemy of state.enemies) {
      ctx.save();
      ctx.fillStyle = enemy.color;
      ctx.shadowColor = enemy.slowTimer > 0 ? '#38bdf8' : enemy.color;
      ctx.shadowBlur = enemy.slowTimer > 0 ? 14 : 10;

      if (enemy.shape === 'triangle') {
        drawPolygon(enemy.x, enemy.y, enemy.radius, 3, -Math.PI / 2);
        ctx.fill();
      } else if (enemy.shape === 'hexagon') {
        drawPolygon(enemy.x, enemy.y, enemy.radius, 6, 0);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, enemy.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 파란색 슬로우 시각 효과
      if (enemy.slowTimer > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(enemy.x, enemy.y, enemy.radius + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // 체력바 (HP Bar)
      const barWidth = 28;
      const barHeight = 4;
      const barX = enemy.x - barWidth / 2;
      const barY = enemy.y - enemy.radius - 10;
      const hpRatio = Math.max(0, enemy.hp / enemy.maxHp);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(barX, barY, barWidth, barHeight);
      ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : hpRatio > 0.25 ? '#fbbf24' : '#ff2a85';
      ctx.fillRect(barX, barY, barWidth * hpRatio, barHeight);
    }
  }

  function drawProjectiles() {
    for (const proj of state.projectiles) {
      ctx.save();
      ctx.fillStyle = proj.color;
      ctx.shadowColor = proj.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.type === 'cannon' ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawEffects() {
    for (const ef of state.effects) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ef.life / ef.maxLife) * 0.7;
      ctx.strokeStyle = ef.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ef.x, ef.y, ef.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of state.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.geometric) {
        if (p.shape === 'triangle') {
          drawPolygon(0, 0, p.size, 3, 0);
          ctx.fill();
        } else if (p.shape === 'diamond') {
          drawPolygon(0, 0, p.size, 4, Math.PI / 4);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        }
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloatingTexts() {
    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 4;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    drawPath();
    drawHoverAndSelection();
    drawTurrets();
    drawEnemies();
    drawProjectiles();
    drawEffects();
    drawParticles();
    drawFloatingTexts();

    if (state.isPaused && !state.isGameOver) {
      ctx.save();
      ctx.fillStyle = 'rgba(6, 8, 15, 0.45)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#00f0ff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 14;
      ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2);
      ctx.restore();
    }
  }

  function getTileFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) return null;
    return { col, row };
  }

  canvas.addEventListener('mousemove', (e) => {
    state.hoverTile = getTileFromEvent(e);
  });

  canvas.addEventListener('mouseleave', () => {
    state.hoverTile = null;
  });

  canvas.addEventListener('click', (e) => {
    if (state.isGameOver) return;
    const tile = getTileFromEvent(e);
    if (!tile) return;

    const existingTurret = state.turrets.find(
      (t) => t.col === tile.col && t.row === tile.row
    );
    if (existingTurret) {
      showTurretPopup(existingTurret);
      return;
    }

    hideTurretPopup();

    const key = `${tile.col},${tile.row}`;
    if (pathTiles.has(key)) return;

    const spec = TURRET_TYPES[state.selectedType];
    if (state.gold < spec.cost) return;

    const center = tileCenter(tile.col, tile.row);
    state.gold -= spec.cost;
    state.turrets.push({
      type: state.selectedType,
      level: 1,
      col: tile.col,
      row: tile.row,
      x: center.x,
      y: center.y,
      range: spec.range,
      fireRate: spec.fireRate,
      damage: spec.damage,
      splashRadius: spec.splashRadius || 0,
      angle: 0,
      cooldown: 0,
    });
    createParticles(center.x, center.y, spec.color, 8);
    SoundFX.playBuild();
    updateHUD();
  });

  // 하단 포탑 선택 패널 이벤트
  turretCards.forEach((card) => {
    card.addEventListener('click', () => {
      turretCards.forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      state.selectedType = card.dataset.type;
      hideTurretPopup();
    });
  });

  // 업그레이드 & 판매 팝업 이벤트
  upgradeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const turret = state.selectedTurret;
    if (!turret || turret.level >= MAX_TURRET_LEVEL) return;

    const cost = getUpgradeCost(turret);
    if (state.gold < cost) return;

    state.gold -= cost;
    turret.level += 1;
    turret.damage = Math.round(turret.damage * 1.35);
    turret.range = Math.round(turret.range + 15);
    createParticles(turret.x, turret.y, TURRET_TYPES[turret.type].color, 12);
    SoundFX.playBuild();
    updateHUD();
  });

  sellBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const turret = state.selectedTurret;
    if (!turret) return;

    const refund = getSellRefund(turret);
    state.gold += refund;
    state.turrets = state.turrets.filter((t) => t !== turret);
    createParticles(turret.x, turret.y, '#ff2a85', 10);
    hideTurretPopup();
    updateHUD();
  });

  speedBtn.addEventListener('click', () => {
    state.gameSpeed = state.gameSpeed === 1 ? 2 : 1;
    speedBtn.textContent = `${state.gameSpeed}x`;
    speedBtn.classList.toggle('active-toggle', state.gameSpeed === 2);
  });

  pauseBtn.addEventListener('click', () => {
    if (state.isGameOver) return;
    state.isPaused = !state.isPaused;
    pauseBtn.textContent = state.isPaused ? '재개' : '일시정지';
    pauseBtn.classList.toggle('active-toggle', state.isPaused);
  });

  muteBtn.addEventListener('click', () => {
    const muted = SoundFX.toggleMute();
    muteBtn.textContent = muted ? '🔇' : '🔊';
    muteBtn.classList.toggle('active-toggle', muted);
  });

  startWaveBtn.addEventListener('click', startWave);
  restartBtn.addEventListener('click', resetGame);

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (!state.isPaused) {
      update(dt * state.gameSpeed);
    }
    render();
    requestAnimationFrame(gameLoop);
  }

  updateHUD();
  requestAnimationFrame(gameLoop);
})();
