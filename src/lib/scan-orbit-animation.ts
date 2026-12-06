import * as THREE from 'three';

export const SCAN_TRAIL_SECONDS = 3;

export function findOrbitEmergenceAngle(plane: THREE.Group, radius: number, cameraPosition: THREE.Vector3, globe: THREE.Sphere): number | null {
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  const point = new THREE.Vector3();
  const direction = new THREE.Vector3();
  plane.updateMatrixWorld(true);
  const hidden = (angle: number) => {
    point.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0).applyMatrix4(plane.matrixWorld);
    ray.set(cameraPosition, direction.subVectors(point, cameraPosition).normalize());
    return Boolean(ray.intersectSphere(globe, hit) && cameraPosition.distanceTo(hit) < cameraPosition.distanceTo(point));
  };
  for (let i = 0; i < 720; i++) {
    const angle = i * Math.PI / 360;
    if (hidden(angle) && hidden(angle - 0.08) && !hidden(angle - 0.45)) return angle;
  }
  return null;
}

export function trailOpacity(secondsBehind: number, age: number): number {
  if (secondsBehind > age || secondsBehind >= SCAN_TRAIL_SECONDS) return 0;
  return Math.pow(1 - secondsBehind / SCAN_TRAIL_SECONDS, 2);
}
