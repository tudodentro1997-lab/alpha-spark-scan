import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

const EARTH_TURN_SECONDS = 150;
const CLOUD_TURN_SECONDS = 92;

function prefersStaticScene() {
  if (typeof window === 'undefined') return true;
  const memory = Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory);
  const cores = Number(navigator.hardwareConcurrency);
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    || window.matchMedia('(max-width: 480px)').matches
    || (Number.isFinite(memory) && memory > 0 && memory <= 4)
    || (Number.isFinite(cores) && cores > 0 && cores <= 4);
}

function makeCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (!context) return null;

  const image = context.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y += 1) {
    const v = y / canvas.height;
    for (let x = 0; x < canvas.width; x += 1) {
      const u = x / canvas.width;
      const bands = Math.sin(u * 17 + Math.sin(v * 12) * 1.4) * 0.38
        + Math.cos(u * 31 - v * 9) * 0.23
        + Math.sin((u + v) * 43) * 0.17
        + Math.cos(v * 35 + Math.sin(u * 8)) * 0.22;
      const latitudeFade = Math.max(0, 1 - Math.abs(v - 0.5) * 1.9);
      const alpha = Math.max(0, Math.min(52, (bands - 0.35) * 75)) * latitudeFade;
      const index = (y * canvas.width + x) * 4;
      image.data[index] = 219;
      image.data[index + 1] = 231;
      image.data[index + 2] = 236;
      image.data[index + 3] = alpha;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addOrbit(scene: THREE.Scene, color: number, tilt: [number, number, number], scale: [number, number]) {
  const group = new THREE.Group();
  group.rotation.set(...tilt);
  const curve = new THREE.EllipseCurve(0, 0, scale[0], scale[1], 0, Math.PI * 2, false, 0);
  const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(160).map((point) => new THREE.Vector3(point.x, point.y, 0)));
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false }));
  group.add(line);
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 10, 8),
    new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  );
  marker.position.set(scale[0] * 0.82, scale[1] * 0.57, 0);
  group.add(marker);
  scene.add(group);
  return { group, geometry, material: line.material, markerGeometry: marker.geometry, markerMaterial: marker.material };
}

export default function MacroEarth() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [staticMode, setStaticMode] = useState(prefersStaticScene);
  const [fallback, setFallback] = useState(true);
  const [contextVersion, setContextVersion] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const refreshMode = () => setStaticMode(prefersStaticScene());
    reduced.addEventListener('change', refreshMode);
    window.addEventListener('resize', refreshMode);
    refreshMode();
    return () => {
      reduced.removeEventListener('change', refreshMode);
      window.removeEventListener('resize', refreshMode);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (staticMode) {
      host.dataset.motion = 'static';
      setFallback(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
    } catch {
      host.dataset.motion = 'fallback';
      setFallback(true);
      return;
    }

    host.dataset.motion = 'loading';
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setClearColor(0x000000, 0);
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
    camera.position.set(0, 0.08, 3.35);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0x8caabd, 1.45));
    const key = new THREE.DirectionalLight(0xf7e5c0, 2.0);
    key.position.set(-2.8, 2.4, 3.6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x2e8296, 0.72);
    fill.position.set(3.2, -1.2, -2.5);
    scene.add(fill);

    const earth = new THREE.Group();
    earth.rotation.set(0.04, -1.55, -0.05);
    const loader = new THREE.TextureLoader();
    let surfaceTexture: THREE.Texture | null = null;
    let cityTexture: THREE.Texture | null = null;
    const cloudTexture: THREE.Texture | null = makeCloudTexture();
    let alive = true;
    let failed = false;
    let visible = true;
    let lost = false;
    let frame = 0;
    let elapsed = 0;
    let previousTime = 0;
    let loadedSurface = false;

    const surfaceMaterial = new THREE.MeshStandardMaterial({
      color: 0xe2edf2,
      emissive: 0x886b36,
      emissiveIntensity: 0.48,
      roughness: 0.94,
      metalness: 0,
    });
    const surface = new THREE.Mesh(new THREE.SphereGeometry(1, 56, 40), surfaceMaterial);
    earth.add(surface);
    scene.add(earth);

    const clouds = cloudTexture ? new THREE.Mesh(
      new THREE.SphereGeometry(1.008, 40, 28),
      new THREE.MeshLambertMaterial({ map: cloudTexture, transparent: true, opacity: 0.52, depthWrite: false }),
    ) : null;
    if (clouds) scene.add(clouds);

    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.07, 40, 28),
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { glowColor: { value: new THREE.Color(0x3d93a6) } },
        vertexShader: 'varying vec3 vNormal; void main(){ vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 glowColor; varying vec3 vNormal; void main(){ float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0,0.0,1.0)), 0.0), 2.7); gl_FragColor = vec4(glowColor, rim * 0.43); }',
      }),
    );
    scene.add(atmosphere);

    const orbits = [
      addOrbit(scene, 0xe8bd65, [1.18, -0.16, -0.2], [1.34, 0.56]),
      addOrbit(scene, 0x56a5b3, [0.88, 0.46, 0.24], [1.26, 0.72]),
    ];

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const canRender = () => alive && !failed && !lost && visible && !document.hidden;
    const draw = (time: number) => {
      if (!canRender()) { previousTime = 0; return; }
      if (previousTime) elapsed += Math.max(0, (time - previousTime) / 1000);
      previousTime = time;
      const earthAngle = elapsed * Math.PI * 2 / EARTH_TURN_SECONDS;
      earth.rotation.y = -1.55 + earthAngle;
      if (clouds) clouds.rotation.y = -elapsed * Math.PI * 2 / CLOUD_TURN_SECONDS;
      orbits[0].group.rotation.y = -0.16 + elapsed * Math.PI * 2 / 360;
      orbits[1].group.rotation.y = 0.46 - elapsed * Math.PI * 2 / 430;
      host.dataset.earthRotation = earthAngle.toFixed(4);
      host.dataset.cloudRotation = (clouds?.rotation.y || 0).toFixed(4);
      renderer.render(scene, camera);
      frame = requestAnimationFrame(draw);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      previousTime = 0;
      if (canRender() && !failed && !lost && loadedSurface) frame = requestAnimationFrame(draw);
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      host.dataset.motion = 'fallback';
      cancelAnimationFrame(frame);
      setFallback(true);
    };
    const onContextRestored = () => {
      lost = false;
      setContextVersion((version) => version + 1);
    };
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      visible = Boolean(entry?.isIntersecting);
      if (visible) start();
      else { cancelAnimationFrame(frame); previousTime = 0; }
    }, { threshold: 0.01 });
    const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { resize(); start(); });
    observer?.observe(host);
    resizeObserver?.observe(host);
    if (!observer) window.addEventListener('resize', resize);
    const onVisibility = () => { if (!document.hidden) start(); else { cancelAnimationFrame(frame); previousTime = 0; } };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);
    document.addEventListener('visibilitychange', onVisibility);
    resize();

    surfaceTexture = loader.load('/brand/scan-earth-natural.jpg', (texture) => {
      if (!alive) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      surfaceMaterial.map = texture;
      surfaceMaterial.needsUpdate = true;
      loadedSurface = true;
      host.dataset.motion = 'animated';
      setFallback(false);
      start();
    }, undefined, () => {
      failed = true;
      host.dataset.motion = 'fallback';
      setFallback(true);
    });
    cityTexture = loader.load('/brand/scan-earth-night-2048.jpg', (texture) => {
      if (!alive) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      surfaceMaterial.emissiveMap = texture;
      surfaceMaterial.needsUpdate = true;
    });

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      surface.geometry.dispose();
      surfaceMaterial.dispose();
      clouds?.geometry.dispose();
      if (clouds?.material instanceof THREE.Material) clouds.material.dispose();
      cloudTexture?.dispose();
      atmosphere.geometry.dispose();
      atmosphere.material.dispose();
      orbits.forEach((orbit) => {
        orbit.geometry.dispose();
        orbit.material.dispose();
        orbit.markerGeometry.dispose();
        orbit.markerMaterial.dispose();
      });
      surfaceTexture?.dispose();
      cityTexture?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [staticMode, contextVersion]);

  return <div ref={hostRef} className={`andros-macro-earth-scene${fallback ? ' is-fallback' : ''}`} aria-hidden="true">
    <span className="andros-macro-earth-static" />
  </div>;
}
