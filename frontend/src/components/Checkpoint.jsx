import { useEffect, useRef } from "react";
import {
  AmbientLight, BoxGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Fog, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PointLight, SRGBColorSpace, Scene, WebGLRenderer,
} from "three";
import { arrive } from "../lib/boot";
import { faceCells, mrz, verdictOf } from "../lib/passport";

const PAGE = "#141415";
const GAP = 4.8;
const START = -31;
const END = 12.2;

/** Draws a passport data page. The stamp is added once the gate has decided. */
function drawPage(subject, issued, stamped) {
  const w = 1024;
  const h = 720;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  c.fillStyle = "#e9e6dc";
  c.fillRect(0, 0, w, h);

  // Guilloche: the fine security printing on real data pages.
  c.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    c.strokeStyle = i % 2 ? "rgba(190,150,30,.20)" : "rgba(70,90,90,.13)";
    c.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = 290 + Math.sin(x / 92 + i * 0.24) * (70 + i * 5) + Math.sin(x / 37 + i) * 9;
      if (x) c.lineTo(x, y); else c.moveTo(x, y);
    }
    c.stroke();
  }

  const mono = "'JetBrains Mono', monospace";
  const sans = "'Schibsted Grotesk', sans-serif";
  c.fillStyle = "#19191b";
  c.font = `600 34px ${sans}`;
  c.fillText("Machine passport", 52, 74);
  c.textAlign = "right";
  c.fillText("AKR", w - 52, 74);
  c.textAlign = "left";
  c.fillRect(52, 98, w - 104, 3);

  const cell = 50;
  c.fillStyle = "#d7d3c5";
  c.fillRect(52, 136, 290, 330);
  c.fillStyle = "#19191b";
  faceCells(subject.keyId).forEach(([x, y]) => c.fillRect(72 + x * cell, 176 + y * cell, cell + 0.5, cell + 0.5));

  const row = (label, value, y, size = 34) => {
    c.fillStyle = "#6c6858";
    c.font = `400 22px ${sans}`;
    c.fillText(label, 386, y);
    c.fillStyle = "#19191b";
    c.font = `500 ${size}px ${mono}`;
    c.fillText(value, 386, y + 40);
  };
  row("Name", subject.name, 156, 40);
  row("Scope", subject.scopes.join(" "), 262);
  row("Presented from", subject.ip, 368);

  c.fillStyle = "#dedacc";
  c.fillRect(0, 540, w, 180);
  c.fillStyle = "#19191b";
  c.font = `500 35.5px ${mono}`;
  mrz({ name: subject.name, id: subject.keyId, issued }).forEach((line, i) => c.fillText(line, 42, 608 + i * 62, w - 84));

  if (stamped) {
    const verdict = verdictOf(subject.action);
    c.save();
    c.translate(700, 424);
    c.rotate(-0.2);
    c.globalAlpha = 0.9;
    c.strokeStyle = c.fillStyle = verdict.ink;
    c.lineWidth = 9;
    c.strokeRect(-190, -74, 380, 148);
    c.lineWidth = 3;
    c.strokeRect(-176, -60, 352, 120);
    c.textAlign = "center";
    c.font = `600 66px ${sans}`;
    c.fillText(verdict.word, 0, 12);
    c.font = `500 26px ${mono}`;
    c.fillText(`Risk ${subject.score}/100`, 0, 46);
    c.restore();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The hanging wayfinding sign, in the manner of an airport concourse. */
function drawSign() {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 256;
  const c = canvas.getContext("2d");
  c.fillStyle = "#f4c430";
  c.fillRect(0, 0, 1536, 256);
  c.fillStyle = c.strokeStyle = "#0f0f10";
  c.lineWidth = 16;
  const arrow = (x, y, turn) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.beginPath();
    c.moveTo(-44, 0); c.lineTo(40, 0);
    c.moveTo(4, -38); c.lineTo(42, 0); c.lineTo(4, 38);
    c.stroke();
    c.restore();
  };
  c.fontStretch = "semi-expanded";
  arrow(110, 128, Math.PI / 2);
  c.textBaseline = "middle";
  c.font = "800 88px 'Archivo', sans-serif";
  c.fillText("All machines", 196, 134);
  c.fillRect(936, 0, 600, 256);
  c.fillStyle = c.strokeStyle = "#f4c430";
  c.font = "800 66px 'Archivo', sans-serif";
  c.fillText("Detained", 1000, 134);
  arrow(1430, 128, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Machine passports moving through an inspection gate. Verdicts are recorded
 * from the real risk engine; the scene only plays them back.
 *
 * `director` is a plain object that the page's scroll timeline writes to and
 * the render loop reads every frame: camera, framing and the two lead passports.
 */
export default function Checkpoint({ subjects, issued, director, paused, onInspect, className }) {
  const host = useRef(null);
  const live = useRef({ paused, onInspect });
  useEffect(() => { live.current = { paused, onInspect }; });

  useEffect(() => {
    const el = host.current;
    let renderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    } catch {
      return; // No WebGL: the hero copy and the verdict card still carry the page.
    }
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";

    const size = { width: 1, height: 1 };
    const scene = new Scene();
    scene.background = new Color(PAGE);
    scene.fog = new Fog(PAGE, 12, 34);
    const camera = new PerspectiveCamera(34, 1, 0.1, 60);

    scene.add(new AmbientLight("#ffffff", 0.75));
    const key = new DirectionalLight("#fff4dc", 2.1);
    key.position.set(-5, 9, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 40 });
    scene.add(key);
    const lamp = new PointLight("#f4c430", 9, 9);
    lamp.position.set(0, 2.3, 1.9);
    scene.add(lamp);

    const owned = [];
    const own = (thing) => { owned.push(thing); return thing; };
    const add = (geometry, material, x, y, z, parent = scene) => {
      material.dithering = true; // Dark gradients band badly without it.
      const mesh = new Mesh(own(geometry), own(material));
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };

    const floor = add(new PlaneGeometry(80, 80), new MeshStandardMaterial({ color: "#1b1b1d", roughness: 0.85 }), 0, -0.02, -10);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    // Floor markings: lane edges and the hold line in front of the gate.
    const metal = () => new MeshStandardMaterial({ color: "#3a3a3e", roughness: 0.42, metalness: 0.65 });
    const paint = (width, depth, x, z, color = "#4b4b4f") => {
      const mark = add(new PlaneGeometry(width, depth), new MeshBasicMaterial({ color }), x, 0.002, z);
      mark.rotation.x = -Math.PI / 2;
    };
    paint(0.05, 50, -1.5, -13);
    paint(0.05, 50, 1.5, -13);
    paint(3.05, 0.14, 0, -1.9, "#f4c430");

    // The holding bay, where detained passports are set down.
    const bay = { x: 2.4, z: 0.9 };
    [[2.1, 0.05, 0, -0.75], [2.1, 0.05, 0, 0.75], [0.05, 1.55, -1.05, 0], [0.05, 1.55, 1.05, 0]]
      .forEach(([w, d, x, z]) => paint(w, d, bay.x + x, bay.z + z, "#8f3538"));

    // The hall: ceiling lights running into the distance, queue posts with belts, and the sign.
    for (let z = 2; z > -32; z -= 4) {
      [-3.4, 3.4].forEach((x) => add(new BoxGeometry(0.16, 0.05, 2.4), new MeshBasicMaterial({ color: "#a8a496" }), x, 5, z));
      [-4.6, 4.6].forEach((x) => { add(new BoxGeometry(0.4, 5.4, 0.4), new MeshStandardMaterial({ color: "#26262a", roughness: 0.8 }), x, 2.7, z - 2); });
    }
    [-1.95, 1.95].forEach((x) => {
      for (let z = -3; z > -20; z -= 2.4) {
        add(new CylinderGeometry(0.035, 0.035, 0.95, 12), metal(), x, 0.475, z).castShadow = true;
        add(new CylinderGeometry(0.17, 0.19, 0.04, 20), metal(), x, 0.02, z);
        if (z - 2.4 > -20) add(new BoxGeometry(0.015, 0.07, 2.34), new MeshStandardMaterial({ color: "#8a6f1c", roughness: 0.9 }), x, 0.88, z - 1.2);
      }
    });
    const signTexture = own(drawSign());
    const signFace = own(new MeshBasicMaterial({ map: signTexture }));
    const signEdge = own(new MeshBasicMaterial({ color: "#5c4a12" }));
    const sign = new Mesh(own(new BoxGeometry(3.9, 0.65, 0.1)), [signEdge, signEdge, signEdge, signEdge, signFace, signEdge]);
    sign.position.set(0, 3.62, 0.1);
    scene.add(sign);
    [-1.5, 1.5].forEach((x) => add(new CylinderGeometry(0.015, 0.015, 2.4, 6), metal(), x, 1.48, 0, sign));

    const gate = new Group();
    scene.add(gate);
    [-1.62, 1.62].forEach((x) => { add(new BoxGeometry(0.2, 2.9, 0.5), metal(), x, 1.45, 0, gate).castShadow = true; });
    add(new BoxGeometry(3.44, 0.24, 0.5), metal(), 0, 2.92, 0, gate).castShadow = true;
    const bar = add(new BoxGeometry(3.0, 0.05, 0.06), new MeshBasicMaterial({ color: "#f4c430" }), 0, 2.77, 0.23, gate);
    const beam = add(
      new PlaneGeometry(3.04, 2.76),
      new MeshBasicMaterial({ color: "#f4c430", transparent: true, opacity: 0.07, side: DoubleSide, depthWrite: false }),
      0, 1.4, 0, gate
    );

    const textures = subjects.map((s) => [own(drawPage(s, issued, false)), own(drawPage(s, issued, true))]);
    const sheet = own(new BoxGeometry(1.9, 1.336, 0.035));
    const edge = own(new MeshStandardMaterial({ color: "#c9c5b6", roughness: 0.9 }));
    const back = own(new MeshStandardMaterial({ color: "#5d1f2a", roughness: 0.75 }));

    const leads = ["travel", "ledger"].map((id) => {
      const index = subjects.findIndex((s) => s.id === id);
      const face = own(new MeshStandardMaterial({ roughness: 0.8, map: textures[index][0] }));
      const mesh = new Mesh(sheet, [edge, edge, edge, edge, face, back]);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, face, index, id, stamped: false };
    });

    const count = Math.ceil((END - START) / GAP);
    const pages = Array.from({ length: count }, (_, i) => {
      const face = own(new MeshStandardMaterial({ roughness: 0.8 }));
      const mesh = new Mesh(sheet, [edge, edge, edge, edge, face, back]);
      mesh.castShadow = true;
      scene.add(mesh);
      return { mesh, face, z: START + i * GAP, subject: i % subjects.length, stamped: null };
    });

    const base = new Color("#f4c430");
    const flash = new Color();
    let glow = 0;

    const place = (p, t) => {
      const subject = subjects[p.subject];
      const past = p.z > 0;
      if (p.stamped !== past) {
        p.face.map = textures[p.subject][past ? 1 : 0];
        p.face.needsUpdate = true;
        if (past && p.stamped === false && director.solo < 0.5) {
          flash.set(verdictOf(subject.action).hex);
          glow = 1;
          live.current.onInspect?.(subject);
        }
        p.stamped = past;
      }
      const ease = (from, to) => {
        const k = Math.min(Math.max((p.z - from) / (to - from), 0), 1);
        return k * k * (3 - 2 * k);
      };
      const bob = still ? 0 : Math.sin(t * 1.3 + p.z * 1.7) * 0.03;
      if (subject.action === "CONTAINED") {
        // Pulled out of the lane, held in the bay, then lowered out of circulation.
        const pull = ease(0.3, 2.4);
        const sink = ease(5.6, 7.4);
        p.mesh.position.set(pull * bay.x, 1.12 + bob * (1 - pull) - pull * 0.3 - sink * 2.2, Math.min(p.z, bay.z));
        p.mesh.rotation.set(-0.07, -0.16 - pull * 0.12, 0);
      } else {
        // Cleared passports are laid flat as they leave, so they never hide the bay.
        const lay = ease(1.6, 4.4);
        p.mesh.position.set(-lay * 0.5, 1.12 + bob * (1 - lay) - lay * 0.98, p.z);
        p.mesh.rotation.set(-0.07 - lay * 1.36, -0.16 * (1 - lay), 0);
      }
    };

    const placeLead = (lead) => {
      const d = director[lead.id];
      lead.mesh.visible = d.y > -1.4 && director.solo > 0.02;
      lead.mesh.position.set(d.x, d.y, d.z);
      lead.mesh.rotation.set(d.rx, d.ry, 0);
      const stamped = d.stamp > 0.5;
      if (stamped !== lead.stamped) {
        lead.stamped = stamped;
        lead.face.map = textures[lead.index][stamped ? 1 : 0];
        if (stamped) {
          flash.set(verdictOf(subjects[lead.index].action).hex);
          glow = 1;
        }
      }
    };

    const frame = () => {
      const { width: w, height: h } = size;
      camera.position.copy(director.cam);
      camera.lookAt(director.look.x, director.look.y, director.look.z);
      camera.setViewOffset(w, h, -director.shiftX * w, director.shiftY * h, w, h);
    };

    const step = (dt, t) => {
      for (const p of pages) {
        p.z += dt * 0.95;
        if (p.z > END) {
          p.z -= count * GAP;
          p.subject = (p.subject + count) % subjects.length;
          p.stamped = null;
        }
        place(p, t);
        p.mesh.position.y -= director.solo * 3; // The crowd leaves the stage while one passport has it.
        p.mesh.visible = director.solo < 0.98;
      }
      leads.forEach(placeLead);
      frame();
      glow = Math.max(0, glow - dt * 0.8);
      bar.material.color.copy(base).lerp(flash, glow);
      beam.material.color.copy(bar.material.color);
      beam.material.opacity = 0.06 + glow * 0.2 + director.scan * 0.16;
      lamp.color.copy(bar.material.color);
      lamp.intensity = 9 + glow * 16;
    };

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      size.width = w;
      size.height = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      sign.visible = w >= 1024; // On a phone the gate fills the screen and the sign would hang off it.
      frame();
      renderer.render(scene, camera);
    };

    let raf = 0;
    let last = 0;
    let visible = true;
    // Slow machines get a lighter picture: fewer pixels first, then no shadows.
    let quality = 0;
    let drawn = 0;
    let slow = 0;
    const adapt = (ms) => {
      if (quality === 2 || ms > 1000) return;
      slow = ms > 34 ? slow + 1 : Math.max(0, slow - 1);
      if (slow < 12) return;
      slow = 0;
      quality += 1;
      if (quality === 1) {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1) * 0.75);
        resize();
      } else {
        key.castShadow = false;
      }
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const gap = now - last;
      const dt = Math.min(gap / 1000, 0.05);
      last = now;
      if (!visible || document.hidden) return;
      adapt(gap);
      if (drawn < 4 && ++drawn === 4) arrive("view"); // The first frames compile shaders and stall.
      step(live.current.paused ? 0 : dt, now / 1000);
      renderer.render(scene, camera);
    };

    let gone = false;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    const sizer = new ResizeObserver(resize);
    // Canvas text needs the web fonts, so redraw the pages once they arrive.
    const redraw = () => {
      if (gone) return;
      subjects.forEach((s, i) => [false, true].forEach((stamped, j) => {
        const fresh = drawPage(s, issued, stamped);
        textures[i][j].image = fresh.image;
        textures[i][j].needsUpdate = true;
        fresh.dispose();
      }));
      const board = drawSign();
      signTexture.image = board.image;
      signTexture.needsUpdate = true;
      board.dispose();
      renderer.render(scene, camera);
    };
    Promise.all(["500 20px 'JetBrains Mono'", "600 20px 'Schibsted Grotesk'", "400 20px 'Schibsted Grotesk'", "800 20px 'Archivo'"].map((f) => document.fonts.load(f)))
      .then(redraw, () => {});

    step(0, 0);
    if (still) arrive("view");
    sizer.observe(el);
    observer.observe(el);
    if (!still) raf = requestAnimationFrame((now) => { last = now; loop(now); });

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      sizer.disconnect();
      owned.forEach((o) => o.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [subjects, issued, director]);

  return (
    <div
      ref={host}
      className={className}
      role="img"
      aria-label="Machine passports moving through an inspection gate, where each is stamped cleared or detained"
    />
  );
}
