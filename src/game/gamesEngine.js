/* X5 · Выручаем — X5 Studio 60 FPS Mini-Games Engine
   Uses pre-rendered X5Sprites (zero system emojis on playfields), Web Audio SFX, and 2.5D studio lighting */
import { X5Sprites } from "./sprites";
import { isSoundOn, setSoundOn, SOUND_CHANGE_EVENT } from "../core/sound";

  /* ==================== PROCEDURAL WEB AUDIO SFX ==================== */
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = !isSoundOn();
      if (typeof window !== "undefined") {
        window.addEventListener(SOUND_CHANGE_EVENT, (ev) => {
          const enabled = ev?.detail?.enabled;
          this.muted = typeof enabled === "boolean" ? !enabled : !isSoundOn();
          if (this.muted && this.ctx && this.ctx.state === "running") {
            this.ctx.suspend().catch(() => {});
          }
        });
      }
    }
    ensure() {
      this.muted = !isSoundOn();
      if (this.muted) return null;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    setMuted(v) {
      this.muted = Boolean(v);
      setSoundOn(!this.muted);
    }
    tone(freq, dur = 0.09, type = "sine", vol = 0.11, slideTo = null, delay = 0) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    click() { this.tone(540, 0.045, "triangle", 0.08, 660); }
    flap() { this.tone(310, 0.085, "sine", 0.1, 560); }
    pickup(combo = 1) {
      const base = 520 * Math.pow(1.06, Math.min(combo, 10));
      this.tone(base, 0.08, "sine", 0.11, base * 1.25);
      this.tone(base * 1.5, 0.1, "triangle", 0.06, base * 1.6, 0.03);
    }
    powerup() {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.1, "triangle", 0.1, null, i * 0.045));
    }
    scan() {
      this.tone(1180, 0.05, "square", 0.045);
      this.tone(1480, 0.05, "square", 0.035, null, 0.05);
    }
    bad() { this.tone(210, 0.16, "sawtooth", 0.085, 92); }
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.17, "triangle", 0.11, null, i * 0.065)); }
    over() { [392, 349, 311, 246].forEach((f, i) => this.tone(f, 0.15, "sine", 0.1, null, i * 0.085)); }
  }

  const sfx = new SoundFX();

  function setupRetinaCanvas(canvas, w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = "100%";
    canvas.style.maxWidth = w + "px";
    canvas.style.aspectRatio = `${w} / ${h}`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function spawnBurst(list, x, y, color, count = 12, speed = 170) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const v = speed * (0.45 + Math.random() * 0.75);
      list.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 45,
        r: 3 + Math.random() * 4.5,
        color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  function spawnFloatText(list, x, y, text, color = "#24570e", size = 17) {
    list.push({ x, y, vy: -64, text, color, size, life: 0.88, maxLife: 0.88 });
  }

  function updateAndDrawFX(ctx, particles, floats, dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 400 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.life -= dt;
      if (f.life <= 0) { floats.splice(i, 1); continue; }
      f.y += f.vy * dt;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.font = `800 ${f.size}px Inter, sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  // Soft 3D glossy floating background spheres (soft X5 studio depth)
  function drawStudioOrb(ctx, x, y, r, c1, c2) {
    const g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.1, x, y, r);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glossy 3D-shaded X5 Mascot (X5 mascot character polish)
  function drawMascot3D(ctx, x, y, radius, gender, flapPhase = 0, happy = false) {
    ctx.save();
    ctx.translate(x, y);

    const isF = gender === "female";
    const cLight = isF ? "#ff8fa3" : "#b8f266";
    const cMid = isF ? "#f02e47" : "#69c72c";
    const cDark = isF ? "#b80416" : "#3a7d12";

    // Animated little ear/wing tabs (bouncy mascot accent tabs)
    const wingAngle = Math.sin(flapPhase) * 0.24;
    ctx.save();
    ctx.rotate(wingAngle);
    ctx.fillStyle = cMid;
    ctx.beginPath();
    ctx.ellipse(-radius * 0.92, -2, radius * 0.52, radius * 0.24, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Soft drop shadow
    ctx.shadowColor = "rgba(0,0,0,0.16)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;

    // 3D Glossy Sphere Head
    const g = ctx.createRadialGradient(-radius * 0.32, -radius * 0.38, 2, 0, 0, radius * 1.1);
    g.addColorStop(0, cLight);
    g.addColorStop(0.55, cMid);
    g.addColorStop(1, cDark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";

    // Top specular highlight
    ctx.fillStyle = "rgba(255,255,255,0.34)";
    ctx.beginPath();
    ctx.ellipse(-radius * 0.22, -radius * 0.52, radius * 0.42, radius * 0.18, -0.2, 0, Math.PI * 2);
    ctx.fill();

    // Cute bow or leaf
    if (isF) {
      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.ellipse(-7, -radius + 1, 7, 4.5, -0.35, 0, Math.PI * 2);
      ctx.ellipse(7, -radius + 1, 7, 4.5, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(0, -radius + 1, 3.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#489919";
      ctx.beginPath();
      ctx.ellipse(5, -radius - 1, 9, 4.5, -0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Large expressive Gold-Apple-style eyes
    const drawEye = (ex, ey, er) => {
      ctx.fillStyle = "#1c1f1a";
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - er * 0.32, ey - er * 0.32, er * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.beginPath();
      ctx.arc(ex + er * 0.25, ey + er * 0.28, er * 0.16, 0, Math.PI * 2);
      ctx.fill();
    };
    drawEye(-5, -1, 5.2);
    drawEye(9, -1, 5.2);

    // Rosy cheeks
    ctx.fillStyle = "rgba(255, 118, 145, 0.42)";
    ctx.beginPath();
    ctx.ellipse(-11, 5.5, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(14, 5.5, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Smile
    ctx.fillStyle = "#2d5a12";
    if (isF) ctx.fillStyle = "#880410";
    ctx.beginPath();
    if (happy) {
      ctx.arc(2, 6, 4.6, 0, Math.PI);
      ctx.fill();
    } else {
      ctx.strokeStyle = isF ? "#880410" : "#1f4709";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.arc(2, 5.5, 3.8, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }

    ctx.restore();
  }

  /* ==================== 1. КОРЗИНА ДОБРОТЫ (X5 ARCADE CATCHER) ==================== */
  export const BASKET_GOOD_ITEMS = [
    { sprite: "mandarin", id: "apples", name: "Мандарины и яблоки X5", color: "#ff8c1a", pts: 15 },
    { sprite: "milk", id: "cream", name: "Молоко «Станция Молочная»", color: "#0284c7", pts: 16 },
    { sprite: "chicken", id: "chicken", name: "Филе куриной грудки", color: "#d97724", pts: 18 },
    { sprite: "cheese", id: "tvorog", name: "Сыр и творог X5", color: "#f59e0b", pts: 15 },
    { sprite: "tea", id: "flour", name: "Чай и выпечка к столу", color: "#4d9d22", pts: 16 },
    { sprite: "cake", id: "apples", name: "Праздничный десерт", color: "#e30613", pts: 20 },
  ];

  export function computeBasketComboMultiplier(combo) {
    return combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
  }

  export { drawStudioOrb };

  function startBasketGame(root, ctxInfo) {
    const W = 440, H = 560;
    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const canvas = document.createElement("canvas");
    canvas.className = "studio-canvas";
    const ctx = setupRetinaCanvas(canvas, W, H);
    root.append(hud, canvas);

    const GOOD = BASKET_GOOD_ITEMS;

    let bx = W / 2, prevBx = W / 2, targetBx = W / 2;
    let score = 0, lives = 3, timeLeft = 35, combo = 0, maxCombo = 0;
    let magnet = 0, chizhik = false, shake = 0, flashBad = 0;
    let caughtCount = 0, stopped = false;
    let elapsed = 0, magnetsSpawned = 0, chizhikSpawned = 0;
    let nextMagnetAt = 7.5, nextChizhikAt = 10.0, lastSpawnX = W / 2;
    const keys = { left: false, right: false };
    const drops = [], particles = [], floats = [];
    let spawnT = 0.25, last = performance.now(), raf = 0;

    const setTarget = (clientX) => {
      const r = canvas.getBoundingClientRect();
      targetBx = Math.max(58, Math.min(W - 58, ((clientX - r.left) / r.width) * W));
    };
    const onPtr = (e) => setTarget(e.clientX);
    const onKeyD = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
    };
    const onKeyU = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
    };
    canvas.addEventListener("pointermove", onPtr);
    canvas.addEventListener("pointerdown", onPtr);
    window.addEventListener("keydown", onKeyD);
    window.addEventListener("keyup", onKeyU);

    const finish = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      const won = score >= 240;
      won ? sfx.win() : sfx.over();
      const drop = won ? GOOD[Math.floor(Math.random() * GOOD.length)] : null;
      ctxInfo.onFinish("basket", score, won, {
        chizhikBoost: chizhik,
        pantryDrop: drop ? { id: drop.id, name: drop.name, unit: "уп", category: "produce" } : null,
        summary: `Собрано ${caughtCount} продуктов (макс. комбо ×${Math.max(1, Math.min(3, 1 + Math.floor(maxCombo / 5)))})!`,
      });
    };

    const drawBasket3D = (x, tilt, now) => {
      ctx.save();
      ctx.translate(x, H - 62);
      ctx.rotate(tilt);

      if (magnet > 0) {
        ctx.strokeStyle = `rgba(99, 102, 241, ${0.32 + 0.25 * Math.sin(now / 120)})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, -10, 74 + Math.sin(now / 130) * 6, Math.PI, Math.PI * 2);
        ctx.stroke();
      }

      // Soft studio floor shadow
      ctx.fillStyle = "rgba(36, 87, 14, 0.16)";
      ctx.beginPath();
      ctx.ellipse(0, 30, 54, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Glossy handle
      ctx.strokeStyle = "#24570e";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, -14, 36, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      // 3D Rounded Basket Shell
      const bg = ctx.createLinearGradient(0, -18, 0, 26);
      bg.addColorStop(0, magnet > 0 ? "#6366f1" : "#7ed93e");
      bg.addColorStop(1, magnet > 0 ? "#3730a3" : "#448c19");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(-54, -16);
      ctx.lineTo(54, -16);
      ctx.quadraticCurveTo(50, 26, 36, 26);
      ctx.lineTo(-36, 26);
      ctx.quadraticCurveTo(-50, 26, -54, -16);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.stroke();

      // Specular top rim
      ctx.fillStyle = "rgba(255,255,255,0.32)";
      ctx.beginPath();
      ctx.roundRect(-44, -12, 88, 6, 3);
      ctx.fill();

      // Pill badge
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.roundRect(-32, -2, 64, 20, 10);
      ctx.fill();
      ctx.fillStyle = magnet > 0 ? "#4338ca" : "#3a7d12";
      ctx.font = "800 10.5px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(magnet > 0 ? "МАГНИТ" : "X5 ДОБРО", 0, 11.5);

      ctx.restore();
    };

    const loop = (now) => {
      if (stopped) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      timeLeft -= dt;
      if (magnet > 0) magnet -= dt;
      if (shake > 0) shake = Math.max(0, shake - dt * 28);
      if (flashBad > 0) flashBad = Math.max(0, flashBad - dt * 2.5);

      if (keys.left) targetBx = Math.max(58, targetBx - 440 * dt);
      if (keys.right) targetBx = Math.min(W - 58, targetBx + 440 * dt);
      prevBx = bx;
      bx += (targetBx - bx) * Math.min(1, dt * 18);
      const tilt = Math.max(-0.22, Math.min(0.22, (bx - prevBx) * 0.017));

      if (timeLeft <= 0 || lives <= 0) { finish(); return; }

      const progress = 1 - timeLeft / 35;
      elapsed += dt;
      spawnT -= dt;
      if (spawnT <= 0) {
        spawnT = Math.max(0.28, 0.48 - progress * 0.16);
        const hasMagnetOnScreen = drops.some((d) => d.kind === "magnet");
        const hasChizhikOnScreen = drops.some((d) => d.kind === "chizhik");
        const canMagnet = magnet <= 0 && !hasMagnetOnScreen && magnetsSpawned < 2 && elapsed >= nextMagnetAt;
        const canChizhik = !chizhik && !hasChizhikOnScreen && chizhikSpawned < 2 && elapsed >= nextChizhikAt;

        const roll = Math.random();
        let kind = "good";
        if (canMagnet && roll > 0.86) {
          kind = "magnet";
          magnetsSpawned += 1;
          nextMagnetAt = elapsed + 15.0;
        } else if (canChizhik && roll < 0.14) {
          kind = "chizhik";
          chizhikSpawned += 1;
          nextChizhikAt = elapsed + 14.0;
        } else if (roll < 0.23) {
          kind = "bad";
        }

        let sx = 42 + Math.random() * (W - 84);
        if (Math.abs(sx - lastSpawnX) < 56) {
          sx = lastSpawnX < W / 2 ? Math.min(W - 42, lastSpawnX + 86) : Math.max(42, lastSpawnX - 86);
        }
        lastSpawnX = sx;

        const g = GOOD[Math.floor(Math.random() * GOOD.length)];
        drops.push({
          x: sx,
          y: -34,
          vy: 180 + progress * 115 + Math.random() * 80,
          rot: (Math.random() - 0.5) * 0.45,
          vrot: (Math.random() - 0.5) * 1.9,
          kind,
          item: g,
        });
      }

      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      // X5 soft pastel studio background
      const fever = combo >= 10;
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      if (fever) {
        sky.addColorStop(0, "#fff2cc");
        sky.addColorStop(1, "#dcfce7");
      } else {
        sky.addColorStop(0, "#ffe8ef");
        sky.addColorStop(0.55, "#fff5f8");
        sky.addColorStop(1, "#eaf7df");
      }
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Soft floating studio 3D orbs in background
      drawStudioOrb(ctx, 52, 130 + Math.sin(now / 1200) * 10, 44, "rgba(255,190,210,0.45)", "rgba(255,130,170,0.12)");
      drawStudioOrb(ctx, W - 46, 260 + Math.cos(now / 1400) * 12, 58, "rgba(180,240,140,0.42)", "rgba(95,175,45,0.08)");
      drawStudioOrb(ctx, 74, H - 150, 32, "rgba(255,220,150,0.38)", "rgba(245,158,11,0.08)");

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        if (magnet > 0 && d.kind !== "bad" && d.y > 100) {
          d.x += (bx - d.x) * Math.min(1, dt * 8);
        }
        d.y += d.vy * dt;
        d.rot += d.vrot * dt;

        const key = d.kind === "bad" ? "bad" : d.kind === "magnet" ? "magnet" : d.kind === "chizhik" ? "chizhik" : d.item.sprite;
        const img = X5Sprites.img(key);
        const sz = d.kind === "bad" ? 56 : 58;

        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        if (img && img.complete) {
          ctx.drawImage(img, -sz / 2, -sz / 2, sz, sz);
        }
        ctx.restore();

        if (d.y >= H - 94 && d.y <= H - 32 && Math.abs(d.x - bx) < 60) {
          if (d.kind === "bad") {
            lives -= 1;
            combo = 0;
            shake = 12;
            flashBad = 0.65;
            sfx.bad();
            spawnBurst(particles, d.x, d.y, "#e30613", 16, 200);
            spawnFloatText(floats, d.x, d.y - 18, "−1 ЖИЗНЬ", "#e30613", 16);
          } else if (d.kind === "magnet") {
            magnet = 6;
            sfx.powerup();
            spawnBurst(particles, d.x, d.y, "#6366f1", 18, 220);
            spawnFloatText(floats, d.x, d.y - 20, "МАГНИТ 6с!", "#4338ca", 16);
          } else if (d.kind === "chizhik") {
            chizhik = true;
            score += 35;
            combo += 1;
            sfx.powerup();
            spawnBurst(particles, d.x, d.y, "#eab308", 18, 220);
            spawnFloatText(floats, d.x, d.y - 20, "ЧИЖИК ×1.1!", "#a16207", 17);
          } else {
            combo += 1;
            maxCombo = Math.max(maxCombo, combo);
            caughtCount += 1;
            const mult = combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
            const add = d.item.pts * mult;
            score += add;
            sfx.pickup(combo);
            spawnBurst(particles, d.x, d.y, d.item.color, 12, 165);
            spawnFloatText(floats, d.x, d.y - 16, mult > 1 ? `+${add} ×${mult}` : `+${add}`, "#24570e", mult > 1 ? 18 : 16);
          }
          drops.splice(i, 1);
        } else if (d.y > H + 36) {
          if (d.kind === "good") combo = 0;
          drops.splice(i, 1);
        }
      }

      drawBasket3D(bx, tilt, now);
      updateAndDrawFX(ctx, particles, floats, dt);

      if (flashBad > 0) {
        ctx.fillStyle = `rgba(227, 6, 19, ${flashBad * 0.22})`;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();

      const mult = combo >= 10 ? 3 : combo >= 5 ? 2 : 1;
      hud.innerHTML = `
        <div class="hud-chip"><b>${score}</b><span>очков</span></div>
        <div class="hud-chip ${mult > 1 ? "hot" : ""}"><b>×${mult}</b><span>комбо</span></div>
        <div class="hud-chip lives">${Array.from({ length: 3 }, (_, idx) => `<i class="heart ${idx < lives ? "on" : ""}"></i>`).join("")}</div>
        <div class="hud-chip"><b>${Math.ceil(timeLeft)}с</b></div>
      `;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointermove", onPtr);
      canvas.removeEventListener("pointerdown", onPtr);
      window.removeEventListener("keydown", onKeyD);
      window.removeEventListener("keyup", onKeyU);
    };
  }

  /* ==================== 2. ПРАЗДНИК НА СТОЛ (X5 MATCH-3 SQUIRCLE STYLE) ==================== */
  function startMatch3Game(root, ctxInfo) {
    const SIZE = 6;
    const TILES = [
      { sprite: "mandarin", glow: "rgba(255, 140, 26, 0.24)" },
      { sprite: "milk", glow: "rgba(2, 132, 199, 0.22)" },
      { sprite: "salad", glow: "rgba(95, 175, 45, 0.24)" },
      { sprite: "chicken", glow: "rgba(217, 119, 36, 0.24)" },
      { sprite: "cake", glow: "rgba(227, 6, 19, 0.20)" },
      { sprite: "gift", glow: "rgba(201, 24, 74, 0.22)" },
    ];
    const DISHES = [
      { at: 60, sprite: "tea", label: "Чай" },
      { at: 150, sprite: "mandarin", label: "Мандарины" },
      { at: 260, sprite: "salad", label: "Оливье" },
      { at: 380, sprite: "chicken", label: "Горячее" },
      { at: 520, sprite: "gift", label: "Полный стол" },
    ];

    let moves = 18, score = 0, selected = null, busy = false, bestCascade = 1;
    let dragStart = null;
    const makeCell = (type = Math.floor(Math.random() * TILES.length), special = null, fresh = false) => ({ type, special, fresh });
    const grid = Array.from({ length: SIZE * SIZE }, () => makeCell());

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const progress = document.createElement("div");
    progress.className = "table-progress-x5";
    const boardWrap = document.createElement("div");
    boardWrap.className = "m3-board-x5";
    const board = document.createElement("div");
    board.className = "m3-grid";
    boardWrap.appendChild(board);
    const hint = document.createElement("div");
    hint.className = "studio-hint";
    hint.textContent = "Свайпай соседние · 4 в ряд = логотип «Пятёрочка» (сносит ряд) · 5 в ряд = «Перекрёсток» (салют 3×3 + цвет)";
    root.append(hud, progress, boardWrap, hint);

    const findMatchGroups = () => {
      const groups = [];
      for (let r = 0; r < SIZE; r++) {
        let c = 0;
        while (c < SIZE) {
          const cell = grid[r * SIZE + c];
          const t = cell.type;
          if (cell.special) { c++; continue; }
          let end = c + 1;
          while (end < SIZE && !grid[r * SIZE + end].special && grid[r * SIZE + end].type === t) end++;
          if (end - c >= 3) groups.push(Array.from({ length: end - c }, (_, k) => r * SIZE + c + k));
          c = end;
        }
      }
      for (let c = 0; c < SIZE; c++) {
        let r = 0;
        while (r < SIZE) {
          const cell = grid[r * SIZE + c];
          const t = cell.type;
          if (cell.special) { r++; continue; }
          let end = r + 1;
          while (end < SIZE && !grid[end * SIZE + c].special && grid[end * SIZE + c].type === t) end++;
          if (end - r >= 3) groups.push(Array.from({ length: end - r }, (_, k) => (r + k) * SIZE + c));
          r = end;
        }
      }
      return groups;
    };

    while (findMatchGroups().length > 0) {
      for (const g of findMatchGroups()) for (const i of g) grid[i] = makeCell();
    }

    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
    let destroyed = false;

    const render = (popping = new Set()) => {
      hud.innerHTML = `
        <div class="hud-chip"><b>${score}</b><span>очков</span></div>
        <div class="hud-chip"><b>×${bestCascade}</b><span>каскад</span></div>
        <div class="hud-chip hot"><b>${moves}</b><span>ходов</span></div>
      `;
      progress.innerHTML = DISHES.map((d) => `
        <div class="table-dish-x5 ${score >= d.at ? "unlocked" : ""}">
          <div class="dish-svg">${X5Sprites.svg(d.sprite)}</div>
          <span>${d.label}</span>
        </div>
      `).join("");

      board.innerHTML = "";
      grid.forEach((cell, idx) => {
        const t = TILES[cell.type] || TILES[0];
        const spriteKey = cell.special === "row" ? "special5ka" : cell.special === "bomb" ? "specialPerek" : t.sprite;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = [
          "m3-squircle",
          selected === idx ? "selected" : "",
          popping.has(idx) ? "popping" : "",
          cell.fresh ? "falling" : "",
          cell.special ? "special-" + cell.special : "",
        ].filter(Boolean).join(" ");
        btn.style.setProperty("--tile-glow", cell.special === "row" ? "rgba(227,6,19,0.34)" : cell.special === "bomb" ? "rgba(95,175,45,0.38)" : t.glow);
        btn.innerHTML = `
          <div class="tile-art">${X5Sprites.svg(spriteKey)}</div>
          ${cell.special === "row" ? '<span class="sp-pill row">5-КА</span>' : cell.special === "bomb" ? '<span class="sp-pill bomb">СУПЕР</span>' : ""}
        `;

        btn.onpointerdown = (e) => { if (!busy) dragStart = { idx, x: e.clientX, y: e.clientY }; };
        btn.onpointerup = (e) => {
          if (busy || !dragStart) return;
          const dx = e.clientX - dragStart.x;
          const dy = e.clientY - dragStart.y;
          const startIdx = dragStart.idx;
          dragStart = null;
          if (Math.hypot(dx, dy) > 20) {
            const r = Math.floor(startIdx / SIZE), c = startIdx % SIZE;
            let nr = r, nc = c;
            if (Math.abs(dx) > Math.abs(dy)) nc += dx > 0 ? 1 : -1;
            else nr += dy > 0 ? 1 : -1;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) trySwap(startIdx, nr * SIZE + nc);
            return;
          }
          handleClick(idx);
        };
        board.appendChild(btn);
      });
    };

    const handleClick = (idx) => {
      if (busy) return;
      sfx.click();
      if (selected === null) { selected = idx; render(); return; }
      if (selected === idx) { selected = null; render(); return; }
      const r1 = Math.floor(selected / SIZE), c1 = selected % SIZE;
      const r2 = Math.floor(idx / SIZE), c2 = idx % SIZE;
      if (Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1) {
        const a = selected;
        selected = null;
        trySwap(a, idx);
      } else {
        selected = idx;
        render();
      }
    };

    const expandSpecialInto = (idx, swappedWithType, toClear) => {
      const sp = grid[idx]?.special;
      if (!sp) return;
      toClear.add(idx);
      if (sp === "row") {
        const r = Math.floor(idx / SIZE);
        for (let c = 0; c < SIZE; c++) toClear.add(r * SIZE + c);
      } else if (sp === "bomb") {
        const r = Math.floor(idx / SIZE), c = idx % SIZE;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) toClear.add(nr * SIZE + nc);
          }
        }
        if (typeof swappedWithType === "number") {
          for (let k = 0; k < grid.length; k++) {
            if (grid[k] && !grid[k].special && grid[k].type === swappedWithType) toClear.add(k);
          }
        }
      }
    };

    const dropGravity = async () => {
      for (let c = 0; c < SIZE; c++) {
        let writeR = SIZE - 1;
        for (let r = SIZE - 1; r >= 0; r--) {
          const cell = grid[r * SIZE + c];
          if (cell) {
            cell.fresh = writeR !== r;
            grid[writeR * SIZE + c] = cell;
            if (writeR !== r) grid[r * SIZE + c] = null;
            writeR--;
          }
        }
        for (let r = writeR; r >= 0; r--) {
          grid[r * SIZE + c] = makeCell(Math.floor(Math.random() * TILES.length), null, true);
        }
      }
      render();
      await sleep(200);
      for (const c of grid) if (c) c.fresh = false;
    };

    const trySwap = async (a, b) => {
      busy = true;
      [grid[a], grid[b]] = [grid[b], grid[a]];
      render();
      await sleep(105);
      if (destroyed) return;

      // Direct activation if either swapped tile is a special (Pyaterochka / Perekrestok)!
      const spA = grid[a]?.special;
      const spB = grid[b]?.special;
      if (spA || spB) {
        moves -= 1;
        const toClear = new Set();
        if (spA) expandSpecialInto(a, grid[b]?.type, toClear);
        if (spB) expandSpecialInto(b, grid[a]?.type, toClear);
        // Chain-detonate any specials caught in the blast
        for (const i of [...toClear]) {
          if (grid[i]?.special && i !== a && i !== b) expandSpecialInto(i, null, toClear);
        }
        score += toClear.size * 22;
        sfx.powerup();
        render(toClear);
        await sleep(240);
        if (destroyed) return;
        for (const i of toClear) grid[i] = null;
        await dropGravity();
        if (destroyed) return;
        await resolveCascade(b);
      } else if (findMatchGroups().length === 0) {
        sfx.bad();
        [grid[a], grid[b]] = [grid[b], grid[a]];
        render();
        busy = false;
        return;
      } else {
        moves -= 1;
        await resolveCascade(b);
      }

      if (destroyed) return;
      busy = false;
      render();

      if (moves <= 0) {
        const dishesCount = DISHES.filter((d) => score >= d.at).length;
        const won = score >= 280;
        won ? sfx.win() : sfx.over();
        ctxInfo.onFinish("match3", score, won, {
          summary: `Накрыто ${dishesCount} из ${DISHES.length} блюд на праздничный стол!`,
        });
      }
    };

    const resolveCascade = async (pivotIdx) => {
      let cascade = 1;
      while (!destroyed) {
        const groups = findMatchGroups();
        if (groups.length === 0) break;
        bestCascade = Math.max(bestCascade, cascade);

        // Merge overlapping same-type groups (detects L/T 5-tile combos too!)
        const merged = [];
        for (const g of groups) {
          const gSet = new Set(g);
          const gType = grid[g[0]].type;
          const overlap = merged.find((m) => m.type === gType && [...gSet].some((x) => m.set.has(x)));
          if (overlap) {
            for (const x of gSet) overlap.set.add(x);
          } else {
            merged.push({ type: gType, set: gSet });
          }
        }

        const toClear = new Set();
        const upgrades = new Map();
        for (const m of merged) {
          const arr = [...m.set];
          for (const i of arr) toClear.add(i);
          if (arr.length === 4) {
            const target = arr.includes(pivotIdx) ? pivotIdx : arr[1];
            upgrades.set(target, { type: m.type, special: "row" });
          } else if (arr.length >= 5) {
            const target = arr.includes(pivotIdx) ? pivotIdx : arr[Math.floor(arr.length / 2)];
            upgrades.set(target, { type: m.type, special: "bomb" });
          }
        }

        score += toClear.size * 16 * cascade;
        if (upgrades.size > 0) sfx.powerup();
        else sfx.pickup(cascade + 1);
        render(toClear);
        await sleep(220);
        if (destroyed) return;

        for (const i of toClear) grid[i] = null;
        for (const [idx, up] of upgrades.entries()) grid[idx] = makeCell(up.type, up.special, false);

        await dropGravity();
        cascade++;
      }
    };

    render();
    return () => { destroyed = true; };
  }

  /* ==================== 3. СТОЛ ПО СЕРТИФИКАТУ (РОССТАТ · GLOSSY STUDIO) ==================== */
  function startCertificateGame(root, ctxInfo) {
    const regionsData = ctxInfo.regionsData;
    const products = (regionsData && regionsData.products && regionsData.products.length)
      ? regionsData.products
      : [
          { id: "chicken", name: "Курица охлаждённая", unit: "1.6 кг", basePrice: 365, tags: ["hot", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "potato", name: "Картофель", unit: "2 кг", basePrice: 108, tags: ["base", "salad", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "mandarin", name: "Мандарины", unit: "1.5 кг", basePrice: 280, tags: ["fruit", "elderly_ok", "no_sugar_ok"], requiresOven: false },
          { id: "tea", name: "Чай листовой", unit: "100 г", basePrice: 185, tags: ["drink", "elderly_ok", "no_sugar_ok"], requiresOven: false },
        ];
    const regions = (regionsData && regionsData.regions && regionsData.regions.length)
      ? regionsData.regions
      : [{ id: "mow", name: "Москва", priceIndex: 1.18, chains: ["5ka", "perekrestok", "chizhik"] }];

    const scenarios = [
      { title: "Пожилому человеку", rule: "elderly_ok", ruleLabel: "Мягкие и щадящие продукты", budget: 2200 },
      { title: "Семье без духовки", rule: "no_oven", ruleLabel: "Только плита или готовое", budget: 2600 },
      { title: "Праздник без сахара", rule: "no_sugar_ok", ruleLabel: "Без лишнего сахара", budget: 2300 },
    ];
    const scenario = scenarios[Math.floor(Math.random() * scenarios.length)];
    let region = regions[Math.floor(Math.random() * regions.length)];
    let useCard = true;
    let activeCat = "all";
    let pickedIds = new Set();
    let timeLeft = 50;
    let timer = null;

    const priceOf = (p) => Math.round(p.basePrice * (region.priceIndex || 1) * (useCard ? 0.95 : 1));
    const isAllowed = (p) => {
      if (scenario.rule === "no_oven") return !p.requiresOven;
      return Array.isArray(p.tags) ? p.tags.includes(scenario.rule) : true;
    };
    const catOf = (p) => {
      const tags = p.tags || [];
      if (tags.includes("hot") || tags.includes("protein")) return "hot";
      if (tags.includes("base") || tags.includes("salad")) return "base";
      return "treat";
    };

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const tableVisual = document.createElement("div");
    tableVisual.className = "cert-table-visual";
    const mission = document.createElement("div");
    mission.className = "cert-mission";
    const catBar = document.createElement("div");
    catBar.className = "cert-cats";
    const gridEl = document.createElement("div");
    gridEl.className = "cert-products";
    const footer = document.createElement("div");
    footer.className = "cert-footer";
    root.append(hud, tableVisual, mission, catBar, gridEl, footer);

    const evaluateAndFinish = () => {
      clearInterval(timer);
      const picked = products.filter((p) => pickedIds.has(p.id));
      const total = picked.reduce((s, p) => s + priceOf(p), 0);
      const overBudget = total > scenario.budget;
      const hasHot = picked.some((p) => catOf(p) === "hot");
      const hasBase = picked.some((p) => catOf(p) === "base");
      const hasTreat = picked.some((p) => catOf(p) === "treat");
      const invalidCount = picked.filter((p) => !isAllowed(p)).length;

      const ratio = Math.min(1, total / scenario.budget);
      let score = Math.round(ratio * 240) + (hasHot ? 65 : 0) + (hasBase ? 65 : 0) + (hasTreat ? 65 : 0) + Math.min(45, timeLeft);
      if (overBudget) score = Math.max(25, Math.round(score * 0.35));
      score = Math.max(20, score - invalidCount * 50);
      const won = !overBudget && hasHot && hasBase && hasTreat && invalidCount === 0 && ratio >= 0.55;
      won ? sfx.win() : sfx.over();

      ctxInfo.onFinish("certificate", score, won, {
        chizhikBoost: (region.chains || []).includes("chizhik"),
        summary: `${region.name} (×${(region.priceIndex || 1).toFixed(2)}): собрано ${picked.length} товаров на ${total} ₽ из ${scenario.budget} ₽.`,
      });
    };

    const render = () => {
      const picked = products.filter((p) => pickedIds.has(p.id));
      const total = picked.reduce((s, p) => s + priceOf(p), 0);
      const pct = Math.min(100, Math.round((total / scenario.budget) * 100));
      const hasHot = picked.some((p) => catOf(p) === "hot");
      const hasBase = picked.some((p) => catOf(p) === "base");
      const hasTreat = picked.some((p) => catOf(p) === "treat");
      const idxDelta = Math.round(((region.priceIndex || 1) - 1) * 100);
      const idxStr = idxDelta >= 0 ? `+${idxDelta}%` : `${idxDelta}%`;

      hud.innerHTML = `
        <div class="hud-chip"><b>${region.name}</b><span>Росстат ${idxStr}</span></div>
        <div class="hud-chip ${total > scenario.budget ? "danger" : "hot"}"><b>${total} ₽</b><span>/ ${scenario.budget} ₽</span></div>
        <div class="hud-chip"><b id="cert-timer-val">${timeLeft}с</b></div>
      `;

      tableVisual.innerHTML = picked.length === 0
        ? `<div class="cert-table-empty">Нажимай на карточки товаров — праздничный стол наполнится блюдами</div>`
        : `<div class="cert-table-cloth">${picked.map((p) => `
            <span class="cert-plate" title="${p.name}">
              ${X5Sprites.svg(X5Sprites.productSpriteKey(p))}
            </span>
          `).join("")}</div>`;

      mission.innerHTML = `
        <div class="cert-controls">
          <div><b>${scenario.title}:</b> <span style="color:var(--x5-secondary)">${scenario.ruleLabel}</span></div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="cert-toggle ${useCard ? "on" : ""}" id="cert-card-btn">${useCard ? "Карта Выручаем −5%" : "Включить −5%"}</button>
            <button type="button" class="cert-toggle" id="cert-reg-btn">Другой регион</button>
          </div>
        </div>
        <div class="cert-bar-wrap"><div class="cert-bar ${total > scenario.budget ? "over" : ""}" style="width:${pct}%"></div></div>
        <div class="cert-checklist">
          <span class="cert-chip ${hasHot ? "ok" : ""}">${hasHot ? "✓" : "•"} Горячее</span>
          <span class="cert-chip ${hasBase ? "ok" : ""}">${hasBase ? "✓" : "•"} Гарнир / салат</span>
          <span class="cert-chip ${hasTreat ? "ok" : ""}">${hasTreat ? "✓" : "•"} Фрукты / чай</span>
          <span class="cert-chip ${total <= scenario.budget ? "ok" : ""}">${total <= scenario.budget ? `Остаток ${scenario.budget - total} ₽` : `Перерасход +${total - scenario.budget} ₽`}</span>
        </div>
      `;
      document.getElementById("cert-card-btn").onclick = () => { sfx.click(); useCard = !useCard; render(); };
      document.getElementById("cert-reg-btn").onclick = () => { sfx.click(); region = regions[Math.floor(Math.random() * regions.length)]; render(); };

      const cats = [
        { id: "all", label: "Все товары" },
        { id: "hot", label: "Горячее" },
        { id: "base", label: "Гарнир и салат" },
        { id: "treat", label: "Фрукты и чай" },
      ];
      catBar.innerHTML = cats.map((c) => `
        <button type="button" class="cert-cat-btn ${activeCat === c.id ? "active" : ""}" data-cat="${c.id}">${c.label}</button>
      `).join("");
      catBar.querySelectorAll("[data-cat]").forEach((b) => {
        b.onclick = () => { sfx.click(); activeCat = b.getAttribute("data-cat"); render(); };
      });

      const list = activeCat === "all" ? products : products.filter((p) => catOf(p) === activeCat);
      gridEl.innerHTML = list.map((p) => {
        const pickedNow = pickedIds.has(p.id);
        const allowed = isAllowed(p);
        const spKey = X5Sprites.productSpriteKey(p);
        return `
          <button type="button" class="cert-prod-x5 ${pickedNow ? "picked" : ""} ${!allowed ? "forbidden" : ""}" data-pid="${p.id}">
            <div class="cert-prod-top">
              <div class="cert-prod-art">${X5Sprites.svg(spKey)}</div>
              <span class="cert-price-tag">${priceOf(p)} ₽</span>
            </div>
            <div class="cert-prod-name">${p.name}</div>
            <div class="cert-prod-meta">${p.unit}${!allowed ? " · не по условию" : ""}</div>
          </button>
        `;
      }).join("");

      gridEl.querySelectorAll("[data-pid]").forEach((btn) => {
        btn.onclick = () => {
          const pid = btn.getAttribute("data-pid");
          if (pickedIds.has(pid)) { pickedIds.delete(pid); sfx.click(); }
          else { pickedIds.add(pid); sfx.scan(); }
          render();
        };
      });

      footer.innerHTML = `
        <span style="font-size:12.5px;color:var(--x5-secondary);">В корзине: <b>${picked.length}</b> · Реальные цены Росстата (85 регионов)</span>
        <button type="button" class="game-play-btn" id="cert-submit" ${picked.length === 0 ? "disabled" : ""}>Пробить Чек добра</button>
      `;
      document.getElementById("cert-submit").onclick = evaluateAndFinish;
    };

    render();
    timer = setInterval(() => {
      timeLeft -= 1;
      if (timeLeft <= 0) evaluateAndFinish();
      else {
        const el = document.getElementById("cert-timer-val");
        if (el) el.textContent = `${timeLeft}с`;
      }
    }, 1000);

    return () => clearInterval(timer);
  }

  /* ==================== 4. ПАРЫ ДОБРА X5 (X5 MEMORIES AQUA STYLE) ==================== */
  function startMemoriesGame(root, ctxInfo) {
    const PAIRS = [
      { sprite: "badge5ka", label: "Пятёрочка" },
      { sprite: "badgePerek", label: "Перекрёсток" },
      { sprite: "chizhik", label: "Чижик ×1.1" },
      { sprite: "badgeFund", label: "Выручаем" },
      { sprite: "gift", label: "Праздник" },
      { sprite: "basketIcon", label: "Корзина" },
      { sprite: "mandarin", label: "Мандарины" },
      { sprite: "milk", label: "Свежесть" },
    ];
    const deck = [...PAIRS, ...PAIRS].sort(() => Math.random() - 0.5);
    const revealed = new Array(deck.length).fill(true);
    const matched = new Array(deck.length).fill(false);
    let lives = 7, found = 0, score = 0, combo = 1, locked = true, open = [];

    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const previewBar = document.createElement("div");
    previewBar.className = "mem-preview-bar";
    previewBar.innerHTML = `<div class="mem-preview-fill"></div>`;
    const grid = document.createElement("div");
    grid.className = "mem-grid-x5";
    root.append(hud, previewBar, grid);

    let previewT = null, flipT = null;

    const cardsDom = deck.map((card, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mem-tile-3d is-flipped";
      btn.innerHTML = `
        <div class="mem-tile-inner">
          <div class="mem-face-x5 mem-back-x5">
            <div class="mem-back-mark">X5</div>
          </div>
          <div class="mem-face-x5 mem-front-x5">
            <div class="mem-art">${X5Sprites.svg(card.sprite)}</div>
            <span class="mem-label-x5">${card.label}</span>
          </div>
        </div>
      `;
      btn.onclick = () => onPick(idx);
      grid.appendChild(btn);
      return btn;
    });

    const syncUI = (wrongPair = null) => {
      hud.innerHTML = `
        <div class="hud-chip"><b>${found}/${PAIRS.length}</b><span>пар</span></div>
        <div class="hud-chip"><b>${score}</b><span>очков</span></div>
        <div class="hud-chip ${combo > 1 ? "hot" : ""}"><b>×${combo}</b><span>комбо</span></div>
        <div class="hud-chip"><b>${lives}</b><span>жизней</span></div>
      `;
      cardsDom.forEach((btn, idx) => {
        const up = revealed[idx] || matched[idx];
        btn.classList.toggle("is-flipped", up);
        btn.classList.toggle("is-matched", matched[idx]);
        btn.classList.toggle("is-wrong", Boolean(wrongPair && wrongPair.includes(idx)));
      });
    };

    const onPick = (idx) => {
      if (locked || revealed[idx] || matched[idx]) return;
      sfx.click();
      revealed[idx] = true;
      open.push(idx);
      syncUI();
      if (open.length === 2) {
        locked = true;
        const [a, b] = open;
        if (deck[a].label === deck[b].label) {
          matched[a] = matched[b] = true;
          found += 1;
          score += 40 * combo;
          sfx.pickup(combo + 2);
          combo = Math.min(4, combo + 1);
          open = [];
          locked = false;
          syncUI();
          if (found === PAIRS.length) {
            sfx.win();
            setTimeout(() => {
              ctxInfo.onFinish("memories", score + lives * 25, true, {
                summary: `Все ${PAIRS.length} пар добра X5 найдены! Осталось жизней: ${lives}`,
              });
            }, 340);
          }
        } else {
          lives -= 1;
          combo = 1;
          sfx.bad();
          syncUI([a, b]);
          flipT = setTimeout(() => {
            revealed[a] = revealed[b] = false;
            open = [];
            locked = false;
            syncUI();
            if (lives <= 0) {
              sfx.over();
              ctxInfo.onFinish("memories", score, false, {
                summary: `Найдено ${found} из ${PAIRS.length} пар. Попробуй ещё раз!`,
              });
            }
          }, 650);
        }
      }
    };

    syncUI();
    requestAnimationFrame(() => {
      const fill = previewBar.querySelector(".mem-preview-fill");
      if (fill) fill.style.width = "0%";
    });
    previewT = setTimeout(() => {
      revealed.fill(false);
      locked = false;
      previewBar.style.display = "none";
      syncUI();
    }, 3000);

    return () => { clearTimeout(previewT); clearTimeout(flipT); };
  }

  /* ==================== 5. ПОЛЁТ ПЯТЁРИКА (FLAPPY X5 · X5 STUDIO STYLE) ==================== */
  function startFlappyGame(root, ctxInfo) {
    const W = 440, H = 560;
    const hud = document.createElement("div");
    hud.className = "studio-hud";
    const canvas = document.createElement("canvas");
    canvas.className = "studio-canvas";
    const ctx = setupRetinaCanvas(canvas, W, H);
    root.append(hud, canvas);

    // Blur any focused button so Space never triggers modal close/buttons
    if (document.activeElement && typeof document.activeElement.blur === "function") {
      document.activeElement.blur();
    }

    const gender = ctxInfo.gender || "male";
    const mascotName = gender === "female" ? "Пятюша" : "Пятёрик";
    let started = false, stopped = false, dying = false, deathTimer = 0;
    let py = 250, vy = 0, flapPhase = 0;
    const px = 122;
    let pipesPassed = 0, bonusPts = 0, chizhik = false;
    let scrollX = 0, shake = 0, prevGapY = 180, pipesCreated = 0;
    const pipes = [], particles = [], floats = [], trail = [];
    let last = performance.now(), raf = 0;

    const circleHitsRect = (cx, cy, r, rx, ry, rw, rh) => {
      const closestX = Math.max(rx, Math.min(cx, rx + rw));
      const closestY = Math.max(ry, Math.min(cy, ry + rh));
      const dx = cx - closestX;
      const dy = cy - closestY;
      return dx * dx + dy * dy < r * r;
    };

    const flap = () => {
      if (stopped || dying) return;
      if (!started) started = true;
      vy = -295;
      flapPhase = 3.0;
      sfx.flap();
      spawnBurst(particles, px - 16, py + 6, "#ffffff", 5, 85);
    };
    const onPtr = (e) => { e.preventDefault(); e.stopPropagation(); flap(); };
    const onKey = (e) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        flap();
      }
    };
    canvas.addEventListener("pointerdown", onPtr);
    window.addEventListener("keydown", onKey, true);

    const addPipe = (xPos) => {
      pipesCreated += 1;
      const gap = Math.max(138, 168 - pipesPassed * 1.1);
      const minGapY = 82;
      const maxGapY = H - 36 - gap - 82;
      // Keep vertical jump reachable from previous pipe!
      const raw = prevGapY + (Math.random() - 0.5) * 240;
      const gapY = Math.max(minGapY, Math.min(maxGapY, raw));
      prevGapY = gapY;
      const isChizhik = !chizhik && pipesCreated % 5 === 0;
      pipes.push({
        x: xPos,
        w: 68,
        gapY,
        gap,
        passed: false,
        itemY: gapY + gap / 2,
        itemKind: isChizhik ? "chizhik" : "mandarin",
        itemTaken: false,
        tag: pipesCreated % 2 === 0 ? "−50%" : "X5",
      });
    };
    addPipe(490);
    addPipe(755);

    const triggerHit = () => {
      if (dying || stopped) return;
      dying = true;
      deathTimer = 0.42;
      shake = 12;
      sfx.bad();
      spawnBurst(particles, px, py, "#e30613", 18, 200);
    };

    const done = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      const totalScore = pipesPassed * 25 + bonusPts;
      const won = pipesPassed >= 5;
      won ? sfx.win() : sfx.over();
      const medal = pipesPassed >= 15 ? "Золото" : pipesPassed >= 8 ? "Серебро" : pipesPassed >= 4 ? "Бронза" : "Старт";
      ctxInfo.onFinish("flappy", totalScore, won, {
        chizhikBoost: chizhik,
        summary: `Медаль «${medal}» · ${mascotName} пролетел ${pipesPassed} стеллажей X5 (+${bonusPts} бонусов)!`,
      });
    };

    const drawGlossyColumn = (p, now) => {
      const drawCap = (x, y, w, h, isTop) => {
        if (h <= 0) return;
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, "#7dd93e");
        g.addColorStop(0.42, "#5faf2d");
        g.addColorStop(1, "#377612");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, isTop ? [0, 0, 20, 20] : [20, 20, 0, 0]);
        ctx.fill();

        ctx.fillStyle = "rgba(255,255,255,0.26)";
        ctx.beginPath();
        ctx.roundRect(x + 10, y + 8, 9, Math.max(0, h - 22), 5);
        ctx.fill();

        const rg = ctx.createLinearGradient(0, isTop ? y + h - 20 : y, 0, isTop ? y + h : y + 20);
        rg.addColorStop(0, "#ffffff");
        rg.addColorStop(1, "#e6f5d8");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.roundRect(x - 4, isTop ? y + h - 20 : y, w + 8, 20, 10);
        ctx.fill();
        ctx.strokeStyle = "rgba(55, 118, 18, 0.24)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      };

      drawCap(p.x, -10, p.w, p.gapY + 10, true);
      drawCap(p.x, p.gapY + p.gap, p.w, H - 36 - (p.gapY + p.gap) + 10, false);

      ctx.fillStyle = "#e30613";
      ctx.beginPath();
      ctx.roundRect(p.x + 12, p.gapY - 18, p.w - 24, 15, 7.5);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "800 9.5px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.tag, p.x + p.w / 2, p.gapY - 7.5);

      if (!p.itemTaken) {
        const bob = Math.sin(now / 220 + p.x) * 4;
        ctx.save();
        ctx.fillStyle = p.itemKind === "chizhik" ? "rgba(254, 240, 138, 0.55)" : "rgba(255, 255, 255, 0.65)";
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.itemY + bob, 22, 0, Math.PI * 2);
        ctx.fill();
        const img = X5Sprites.img(p.itemKind);
        if (img && img.complete) {
          ctx.drawImage(img, p.x + p.w / 2 - 22, p.itemY + bob - 22, 44, 44);
        }
        ctx.restore();
      }
    };

    const loop = (now) => {
      if (stopped) return;
      const dt = Math.min((now - last) / 1000, 0.035);
      last = now;
      if (flapPhase > 0) flapPhase = Math.max(0, flapPhase - dt * 11);
      if (shake > 0) shake = Math.max(0, shake - dt * 30);

      const speed = 152 + Math.min(82, pipesPassed * 3.5);
      if (!dying) scrollX += (started ? speed : 35) * dt;

      if (dying) {
        deathTimer -= dt;
        if (deathTimer <= 0) { done(); return; }
      } else if (started) {
        vy = Math.min(440, vy + 780 * dt);
        py += vy * dt;

        trail.push({ x: px - 16, y: py, life: 0.34 });
        for (let i = trail.length - 1; i >= 0; i--) {
          trail[i].x -= speed * dt;
          trail[i].life -= dt;
          if (trail[i].life <= 0) trail.splice(i, 1);
        }

        // Spawn next pipe strictly relative to rightmost pipe -> NEVER overlaps!
        const lastPipe = pipes[pipes.length - 1];
        if (!lastPipe || lastPipe.x <= W - 210) {
          addPipe(lastPipe ? lastPipe.x + 265 : W + 60);
        }

        for (let i = pipes.length - 1; i >= 0; i--) {
          const p = pipes[i];
          p.x -= speed * dt;

          if (!p.passed && p.x + p.w < px) {
            p.passed = true;
            pipesPassed += 1;
            sfx.pickup(1);
            spawnFloatText(floats, px + 18, py - 28, "+25", "#24570e", 17);
          }
          if (!p.itemTaken && Math.hypot(px - (p.x + p.w / 2), py - p.itemY) < 36) {
            p.itemTaken = true;
            if (p.itemKind === "chizhik") {
              chizhik = true;
              bonusPts += 35;
              sfx.powerup();
              spawnBurst(particles, p.x + p.w / 2, p.itemY, "#eab308", 16, 190);
              spawnFloatText(floats, p.x + p.w / 2, p.itemY - 18, "ЧИЖИК ×1.1!", "#a16207", 16);
            } else {
              bonusPts += 15;
              sfx.pickup(4);
              spawnBurst(particles, p.x + p.w / 2, p.itemY, "#ff8c1a", 12, 165);
              spawnFloatText(floats, p.x + p.w / 2, p.itemY - 16, "+15", "#ea580c", 16);
            }
          }

          // Honest circle-vs-AABB collision with forgiving radius
          const hitTop = circleHitsRect(px, py, 15, p.x, -40, p.w, p.gapY + 40);
          const hitBot = circleHitsRect(px, py, 15, p.x, p.gapY + p.gap, p.w, H - (p.gapY + p.gap));
          if (hitTop || hitBot) {
            triggerHit();
            break;
          }
          if (p.x + p.w < -40) pipes.splice(i, 1);
        }

        if (!dying && (py < 18 || py > H - 52)) {
          triggerHit();
        }
      } else {
        py = 250 + Math.sin(now / 260) * 10;
      }

      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#e2f3ff");
      sky.addColorStop(0.65, "#f5fbf0");
      sky.addColorStop(1, "#e5f4d6");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      drawStudioOrb(ctx, ((90 - scrollX * 0.12) % (W + 180) + W + 180) % (W + 180) - 90, 110, 46, "rgba(255,255,255,0.92)", "rgba(200,235,255,0.28)");
      drawStudioOrb(ctx, ((310 - scrollX * 0.08) % (W + 180) + W + 180) % (W + 180) - 90, 180, 34, "rgba(255,255,255,0.88)", "rgba(200,245,190,0.28)");

      for (const p of pipes) drawGlossyColumn(p, now);

      ctx.fillStyle = "#5faf2d";
      ctx.fillRect(0, H - 36, W, 36);
      ctx.fillStyle = "#76cf3c";
      const sw = 32;
      const off = Math.floor(scrollX) % (sw * 2);
      for (let sx = -sw * 2; sx < W + sw * 2; sx += sw * 2) {
        ctx.fillRect(sx - off, H - 36, sw, 8);
      }

      for (const t of trail) {
        ctx.fillStyle = `rgba(255, 255, 255, ${t.life * 2.2})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, 5.5 * t.life * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(started ? Math.max(-0.4, Math.min(0.6, vy / 520)) : 0);
      drawMascot3D(ctx, 0, 0, 22, gender, started ? flapPhase * 2.6 : now / 180, vy < 0);
      ctx.restore();

      updateAndDrawFX(ctx, particles, floats, dt);

      if (!started) {
        ctx.fillStyle = "rgba(23, 23, 23, 0.80)";
        ctx.beginPath();
        ctx.roundRect(W / 2 - 146, 355, 292, 46, 23);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "700 13.5px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Нажми, тапни или Пробел — взлететь!", W / 2, 383);
      }
      ctx.restore();

      const curScore = pipesPassed * 25 + bonusPts;
      hud.innerHTML = `
        <div class="hud-chip"><b>${pipesPassed}</b><span>стеллажей</span></div>
        <div class="hud-chip hot"><b>${curScore}</b><span>очков</span></div>
        <div class="hud-chip">${chizhik ? "<b>×1.1</b><span>Чижик</span>" : `<b>+${bonusPts}</b><span>бонус</span>`}</div>
      `;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", onPtr);
      window.removeEventListener("keydown", onKey, true);
    };
  }

export const X5GamesEngine = {
    sfx,
    start(gameId, root, ctxInfo) {
      switch (gameId) {
        case "basket": return startBasketGame(root, ctxInfo);
        case "match3": return startMatch3Game(root, ctxInfo);
        case "certificate": return startCertificateGame(root, ctxInfo);
        case "memories": return startMemoriesGame(root, ctxInfo);
        case "flappy": return startFlappyGame(root, ctxInfo);
        default: return () => {};
      }
    },
  };
if (typeof window !== "undefined") {
  window.X5GamesEngine = X5GamesEngine;
}
