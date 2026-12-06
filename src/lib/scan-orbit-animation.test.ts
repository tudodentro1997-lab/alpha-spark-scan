import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { findOrbitEmergenceAngle, SCAN_TRAIL_SECONDS, trailOpacity } from './scan-orbit-animation';

describe('scan orbit emergence', () => {
  it.each([0, 1, 2, 3, 4, 5])('starts orbit %i behind the sphere and leaves the occlusion', (index) => {
    const plane = new THREE.Group();
    plane.rotation.set(1.12 + (index % 3) * 0.12, (index - 2.5) * 0.09, (index - 2.5) * 0.15);
    const camera = new THREE.Vector3(0, 0.25, 4.05);
    const sphere = new THREE.Sphere(new THREE.Vector3(), 1.01);
    const radius = 1.2 + (index % 3) * 0.11;
    const start = findOrbitEmergenceAngle(plane, radius, camera, sphere);
    expect(start).not.toBeNull();
    const occluded = (angle: number) => {
      const point = new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0).applyMatrix4(plane.matrixWorld);
      const hit = new THREE.Ray(camera, point.clone().sub(camera).normalize()).intersectSphere(sphere, new THREE.Vector3());
      return !!hit && camera.distanceTo(hit) < camera.distanceTo(point);
    };
    expect(occluded(start!)).toBe(true);
    expect(occluded(start! - 0.45)).toBe(false);
  });

  it('grows only behind the head and fades to zero', () => {
    expect(trailOpacity(0, 0)).toBe(1);
    expect(trailOpacity(1, 0.5)).toBe(0);
    expect(trailOpacity(1, 2)).toBeLessThan(trailOpacity(0, 2));
    expect(trailOpacity(SCAN_TRAIL_SECONDS, 4)).toBe(0);
  });

  it.each([0, 1, 2, 3, 4, 5])('keeps orbit %i within a 360px mobile viewport throughout its turn', (index) => {
    const plane = new THREE.Group();
    plane.rotation.set(1.12 + (index % 3) * 0.12, (index - 2.5) * 0.09, (index - 2.5) * 0.15);
    plane.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(32, 315 / 240, 0.1, 30);
    camera.position.set(0, 0.25, 4.05);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const radius = 1.2 + (index % 3) * 0.11;
    for (let i = 0; i < 720; i++) {
      const angle = i * Math.PI / 360;
      const point = new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0).applyMatrix4(plane.matrixWorld).project(camera);
      expect(Math.abs(point.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(1);
    }
  });
});
