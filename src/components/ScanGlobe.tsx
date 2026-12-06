import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { findOrbitEmergenceAngle, SCAN_TRAIL_SECONDS, trailOpacity } from '@/lib/scan-orbit-animation';

const EARTH_PERIOD = 120;
const ORBIT_PERIODS = [38, 52];
const ORBIT_COLORS = [0xe1bd70, 0xa89061];
type Orbit = { plane: THREE.Group; dot: THREE.Mesh; trail: THREE.Line; color: THREE.Color; period: number; radius: number; startAngle: number | null };

function createEarth(scene: THREE.Scene, onTextureReady: () => void, isAlive: () => boolean) {
  const earth = new THREE.Group();
  const loader = new THREE.TextureLoader();
  const loaded = () => { if (isAlive()) onTextureReady(); };
  const texture = loader.load('/brand/scan-earth-natural.jpg', loaded);
  const night = loader.load('/brand/scan-earth-night-2048.jpg', loaded);
  texture.colorSpace = THREE.SRGBColorSpace;
  night.colorSpace = THREE.SRGBColorSpace;
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.MeshStandardMaterial({ map: texture, color: 0x667a91, emissive: 0xd6ae61, emissiveMap: night, emissiveIntensity: 0.9, roughness: 0.96, metalness: 0.02 }),
  );
  earth.add(surface);
  scene.add(earth);
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(1.045, 48, 32),
    new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false,
      uniforms: { glowColor: { value: new THREE.Color(0x5886b0) } },
      vertexShader: 'varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 glowColor; varying vec3 vNormal; void main(){ float a = pow(1.0 - abs(dot(normalize(vNormal),vec3(0.,0.,1.))), 2.5); gl_FragColor = vec4(glowColor, a*0.35); }',
    }),
  );
  scene.add(atmosphere);
  return earth;
}

function createOrbits(scene: THREE.Scene, cameraPosition: THREE.Vector3, globe: THREE.Sphere): Orbit[] {
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = 32; glowCanvas.height = 32;
  const glowContext = glowCanvas.getContext('2d');
  if (glowContext) {
    const gradient = glowContext.createRadialGradient(16, 16, 1, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,0.9)');
    gradient.addColorStop(0.2, 'rgba(255,255,255,0.5)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    glowContext.fillStyle = gradient;
    glowContext.fillRect(0, 0, 32, 32);
  }
  const glowTexture = glowContext ? new THREE.CanvasTexture(glowCanvas) : null;
  return ORBIT_PERIODS.map((period, index) => {
    const plane = new THREE.Group();
    plane.rotation.set(1.14 + index * 0.2, index === 0 ? -0.18 : 0.28, index === 0 ? -0.16 : 0.18);
    scene.add(plane);
    const radius = 1.23 + index * 0.12;
    const startAngle = findOrbitEmergenceAngle(plane, radius, cameraPosition, globe);
    const railPoints = Array.from({ length: 97 }, (_, pointIndex) => {
      const angle = pointIndex / 96 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    });
    const rail = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(railPoints),
      new THREE.LineBasicMaterial({ color: ORBIT_COLORS[index], transparent: true, opacity: 0.16, depthWrite: false }),
    );
    plane.add(rail);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), new THREE.MeshBasicMaterial({ color: ORBIT_COLORS[index] }));
    plane.add(dot);
    if (glowTexture) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: ORBIT_COLORS[index], transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.set(0.14, 0.14, 1);
      dot.add(glow);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(32 * 3), 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(32 * 4), 4));
    const trail = new THREE.Line(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    plane.add(trail);
    return { plane, dot, trail, color: new THREE.Color(ORBIT_COLORS[index]), period, radius, startAngle };
  });
}

export function ScanGlobe() {
  const container = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [contextVersion, setContextVersion] = useState(0);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'low-power' });
    } catch {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    const pixelRatioLimit = window.innerWidth <= 620 ? 1 : 1.35;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioLimit));
    if (import.meta.env.DEV) host.dataset.pixelRatio = String(renderer.getPixelRatio());
    renderer.setClearColor(0x000000, 0);
    host.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30);
    camera.position.set(0, 0.25, 4.05);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0x9bafc4, 0.82));
    const light = new THREE.DirectionalLight(0xf2dfb4, 1.25);
    light.position.set(3, 4, 5);
    scene.add(light);
    const fill = new THREE.DirectionalLight(0x34758c, 0.42);
    fill.position.set(-3, -1, -2);
    scene.add(fill);
    let alive = true;
    let refreshAfterTexture = () => {};
    const earth = createEarth(scene, () => refreshAfterTexture(), () => alive);
    earth.rotation.y = -1.55;
    const globeBounds = new THREE.Sphere(new THREE.Vector3(), 1.01);
    const orbits = createOrbits(scene, camera.position, globeBounds);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let elapsed = 0;
    let previous = 0;
    let lost = false;
    let visible = typeof IntersectionObserver === 'undefined';
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const draw = (time: number) => {
      if (lost || document.hidden || !visible) { previous = 0; return; }
      if (previous && !reduced.matches) elapsed += (time - previous) / 1000;
      previous = time;
      earth.rotation.y = -1.55 + elapsed * Math.PI * 2 / EARTH_PERIOD;
      if (import.meta.env.DEV) {
        host.dataset.earthRotation = String(earth.rotation.y);
        host.dataset.decorativeOrbits = String(orbits.length);
        host.dataset.orbitElapsed = elapsed.toFixed(2);
      }
      orbits.forEach((orbit) => {
        orbit.plane.visible = orbit.startAngle !== null;
        if (orbit.startAngle === null) return;
        const age = elapsed;
        const speed = Math.PI * 2 / orbit.period;
        const angle = orbit.startAngle - age * speed;
        orbit.dot.position.set(Math.cos(angle) * orbit.radius, Math.sin(angle) * orbit.radius, 0);
        const positions = orbit.trail.geometry.attributes.position as THREE.BufferAttribute;
        const colors = orbit.trail.geometry.attributes.color as THREE.BufferAttribute;
        for (let i = 0; i < positions.count; i++) {
          const secondsBehind = i * SCAN_TRAIL_SECONDS / (positions.count - 1);
          const tailAngle = angle + Math.min(secondsBehind, age) * speed;
          positions.setXYZ(i, Math.cos(tailAngle) * orbit.radius, Math.sin(tailAngle) * orbit.radius, 0);
          colors.setXYZW(i, orbit.color.r, orbit.color.g, orbit.color.b, trailOpacity(secondsBehind, age) * 0.72);
        }
        positions.needsUpdate = true;
        colors.needsUpdate = true;
      });
      renderer.render(scene, camera);
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
      if (visible && !document.hidden && !lost) frame = requestAnimationFrame(draw);
    };
    refreshAfterTexture = () => { if (reduced.matches) start(); };
    const onLost = (event: Event) => { event.preventDefault(); lost = true; cancelAnimationFrame(frame); setUnavailable(true); };
    const onRestored = () => setContextVersion((v) => v + 1);
    const onResize = () => { resize(); start(); };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    if (observer) observer.observe(host);
    else window.addEventListener('resize', onResize);
    const visibilityObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) start();
      else { cancelAnimationFrame(frame); frame = 0; previous = 0; }
    }, { threshold: 0.01 });
    visibilityObserver?.observe(host);
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);
    document.addEventListener('visibilitychange', start);
    reduced.addEventListener('change', start);
    resize();
    start();
    return () => {
      cancelAnimationFrame(frame);
      alive = false;
      observer?.disconnect();
      visibilityObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', start);
      reduced.removeEventListener('change', start);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      scene.traverse((object) => {
        const item = object as THREE.Mesh;
        item.geometry?.dispose();
        const materials = Array.isArray(item.material) ? item.material : item.material ? [item.material] : [];
        materials.forEach((material) => {
          if ('map' in material && material.map instanceof THREE.Texture) material.map.dispose();
          if ('emissiveMap' in material && material.emissiveMap instanceof THREE.Texture) material.emissiveMap.dispose();
          material.dispose();
        });
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [contextVersion]);

  return <div className={`scan-globe${unavailable ? ' is-fallback' : ''}`} ref={container} aria-hidden="true">
    {unavailable && <div className="scan-globe-fallback" />}
    <div className="scan-globe-center"><img src="/brand/andros-mark.svg" alt="" /></div>
  </div>;
}
