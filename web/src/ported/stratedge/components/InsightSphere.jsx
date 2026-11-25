import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { STATE } from '../lib/caseComparison';

// ─────────────────────────────────────────────────────────────────────────────
// Insight Sphere — your case performance as geometry.
//
// The shape is not decorative; every dimension encodes something:
//
//   NUCLEUS (fixed wireframe at r=1)  the casebook's necessary insights. A floor,
//                                     not a template — reaching a sector by a
//                                     different route still lights it up.
//   SURFACE bulging past r=1          you covered that sector unprompted, or
//                                     extended beyond the benchmark.
//   SURFACE flush at r=1              reached, but only after a nudge.
//   SURFACE dented inward             the interviewer had to supply it, or you
//                                     missed it entirely. Depth = severity.
//   RED SPIKES                        claims you made confidently that don't hold.
//
// So two people can produce completely different-shaped spheres and both be
// strong — which was the whole point. A large, smooth sphere bulging past the
// nucleus with few spikes is a good case, whatever path produced it.
// ─────────────────────────────────────────────────────────────────────────────

const RADIUS = {
  [STATE.SELF]: 1.34,      // raised unprompted — bulge
  [STATE.PROMPTED]: 1.02,  // reached after a nudge — flush with the benchmark
  [STATE.SUPPLIED]: 0.66,  // handed to you — dent
  [STATE.MISSED]: 0.40,    // never reached — deep dent
  extension: 1.62,         // material original insight — beyond the benchmark
};

const COLOR = {
  [STATE.SELF]: 0x00d4aa,
  [STATE.PROMPTED]: 0xf59e0b,
  [STATE.SUPPLIED]: 0xf97316,
  [STATE.MISSED]: 0x475569,
  extension: 0x8b5cf6,
  unsound: 0xef4444,
};

export const LEGEND = [
  { key: STATE.SELF, label: 'Raised unprompted', color: '#1FC1A1' },
  { key: STATE.PROMPTED, label: 'Needed a nudge', color: '#E5A22E' },
  { key: STATE.SUPPLIED, label: 'Interviewer supplied', color: '#F97316' },
  { key: STATE.MISSED, label: 'Missed entirely', color: '#475569' },
  { key: 'extension', label: 'Beyond the casebook', color: '#997BE0' },
  { key: 'unsound', label: 'Unsound claim', color: '#DE5E5E' },
];

/** Evenly distributed points on a sphere — avoids the clustering of naive lat/long. */
function fibonacciPoints(n) {
  const pts = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = golden * i;
    pts.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r));
  }
  return pts;
}

export default function InsightSphere({ comparison, height = 420 }) {
  const mountRef = useRef(null);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !comparison?.hasDialogue) return;

    const sectors = comparison.sectors ?? [];
    const extensions = (comparison.extensions ?? []).filter(e => e.material);
    const unsound = comparison.unsound ?? [];
    const nodes = [
      ...sectors.map(s => ({ kind: 'sector', label: s.label, state: s.status, radius: RADIUS[s.status], color: COLOR[s.status], note: s.note, confident: s.confident })),
      ...extensions.map(e => ({ kind: 'extension', label: e.label, state: 'extension', radius: RADIUS.extension, color: COLOR.extension, note: e.rationale, confident: true })),
    ];
    if (!nodes.length) return;

    const width = mount.clientWidth || 600;
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 4.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(3, 4, 5);
    scene.add(key);

    // ── nucleus: the benchmark, fixed ────────────────────────────────────────
    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 32),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, wireframe: true, transparent: true, opacity: 0.16 }),
    );
    scene.add(nucleus);

    // ── candidate surface: radius interpolated between sector directions ─────
    const dirs = fibonacciPoints(nodes.length);
    const geo = new THREE.SphereGeometry(1, 96, 64);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Vector3();
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).normalize();

      // Inverse-distance weighting gives a smooth surface rather than facets.
      let wSum = 0, rSum = 0, rgb = [0, 0, 0];
      for (let j = 0; j < dirs.length; j++) {
        const d = Math.max(0.0001, 1 - tmp.dot(dirs[j]));   // 0 at the sector centre
        const w = 1 / Math.pow(d, 3.2);
        wSum += w;
        rSum += w * nodes[j].radius;
        c.setHex(nodes[j].color);
        rgb[0] += w * c.r; rgb[1] += w * c.g; rgb[2] += w * c.b;
      }
      const r = rSum / wSum;
      pos.setXYZ(i, tmp.x * r, tmp.y * r, tmp.z * r);
      colors[i * 3] = rgb[0] / wSum;
      colors[i * 3 + 1] = rgb[1] / wSum;
      colors[i * 3 + 2] = rgb[2] / wSum;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const surface = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true, transparent: true, opacity: 0.82,
        roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide,
      }),
    );
    scene.add(surface);

    // ── unsound claims: red spikes, deliberately breaking the smooth surface ──
    const spikeDirs = fibonacciPoints(Math.max(unsound.length, 1));
    unsound.forEach((u, i) => {
      const len = u.severity === 'major' ? 0.9 : 0.5;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, len, 10),
        new THREE.MeshStandardMaterial({ color: COLOR.unsound, roughness: 0.4 }),
      );
      const dir = spikeDirs[i % spikeDirs.length].clone();
      spike.position.copy(dir.clone().multiplyScalar(1.15 + len / 2));
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      scene.add(spike);
    });

    // ── interaction ──────────────────────────────────────────────────────────
    let dragging = false, px = 0, py = 0;
    let rotX = 0.25, rotY = 0.4, autoSpin = true;

    const down = (e) => { dragging = true; autoSpin = false; px = e.clientX; py = e.clientY; };
    const move = (e) => {
      if (!dragging) return;
      rotY += (e.clientX - px) * 0.006;
      rotX += (e.clientY - py) * 0.006;
      rotX = Math.max(-1.4, Math.min(1.4, rotX));
      px = e.clientX; py = e.clientY;
    };
    const up = () => { dragging = false; };
    const wheel = (e) => {
      e.preventDefault();
      camera.position.z = Math.max(3, Math.min(8, camera.position.z + e.deltaY * 0.002));
    };

    renderer.domElement.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    renderer.domElement.addEventListener('wheel', wheel, { passive: false });

    let raf;
    const tick = () => {
      if (autoSpin) rotY += 0.0022;
      const group = [nucleus, surface, ...scene.children.filter(o => o.isMesh)];
      group.forEach(o => { o.rotation.x = rotX; o.rotation.y = rotY; });
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    const onResize = () => {
      const w = mount.clientWidth || 600;
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      renderer.domElement.removeEventListener('pointerdown', down);
      renderer.domElement.removeEventListener('wheel', wheel);
      renderer.dispose();
      geo.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, [comparison, height]);

  if (!comparison?.hasDialogue) return null;

  return (
    <div>
      <div ref={mountRef} style={{ width: '100%', height, cursor: 'grab', touchAction: 'none' }} />
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
        {LEGEND.map(l => (
          <span
            key={l.key}
            onMouseEnter={() => setHover(l.key)}
            onMouseLeave={() => setHover(null)}
            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: hover === l.key ? '#E2E8F0' : 'rgba(226,232,240,0.5)' }}
          >
            <span style={{ width: 9, height: 9, borderRadius: 2, background: l.color, display: 'inline-block' }} />
            {l.label}
          </span>
        ))}
      </div>
      <div style={{ textAlign: 'center', fontSize: 10, color: 'rgba(226,232,240,0.3)', marginTop: 6 }}>
        drag to rotate · scroll to zoom · the grey wireframe is the casebook's benchmark
      </div>
    </div>
  );
}
