import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type GremlinPart = {
  geometry: THREE.BufferGeometry;
  color: number;
  position: [number, number, number];
  scale: [number, number, number];
  rotation?: [number, number, number];
};

function createGremlinPart(part: GremlinPart): THREE.BufferGeometry {
  const geometry = part.geometry;
  geometry.scale(...part.scale);
  if (part.rotation) {
    geometry.rotateX(part.rotation[0]);
    geometry.rotateY(part.rotation[1]);
    geometry.rotateZ(part.rotation[2]);
  }
  geometry.translate(...part.position);
  const color = new THREE.Color(part.color);
  const colors = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let vertex = 0; vertex < colors.length / 3; vertex++) {
    colors[vertex * 3] = color.r;
    colors[vertex * 3 + 1] = color.g;
    colors[vertex * 3 + 2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function createLumpyHead(): THREE.SphereGeometry {
  const geometry = new THREE.SphereGeometry(0.44, 10, 8);
  const positions = geometry.getAttribute('position');
  for (let vertex = 0; vertex < positions.count; vertex++) {
    const x = positions.getX(vertex);
    const y = positions.getY(vertex);
    const z = positions.getZ(vertex);
    const lump = 1 + 0.045 * Math.sin(x * 29 + y * 17) * Math.cos(z * 23 - y * 11);
    positions.setXYZ(vertex, x * lump, y * lump, z * lump);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

const parts: GremlinPart[] = [
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0x67765f, position: [0, 0.57, 0], scale: [0.31, 0.38, 0.24] },
  { geometry: createLumpyHead(), color: 0x777d68, position: [0, 1.18, 0], scale: [1, 1, 0.9] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0xf2e5ce, position: [-0.17, 1.31, -0.39], scale: [0.24, 0.25, 0.13] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0x54a95d, position: [-0.17, 1.31, -0.51], scale: [0.105, 0.13, 0.055] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0x151c1c, position: [-0.17, 1.31, -0.56], scale: [0.047, 0.075, 0.03] },
  { geometry: new THREE.SphereGeometry(1, 7, 5), color: 0xf2e5ce, position: [0.22, 1.32, -0.4], scale: [0.09, 0.07, 0.055] },
  { geometry: new THREE.SphereGeometry(1, 7, 5), color: 0x151c1c, position: [0.22, 1.32, -0.45], scale: [0.035, 0.045, 0.025] },
  { geometry: new THREE.BoxGeometry(1, 1, 1), color: 0x39382d, position: [0.01, 1.57, -0.39], scale: [0.47, 0.07, 0.11], rotation: [0, 0, -0.16] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0x914e53, position: [0.01, 0.96, -0.43], scale: [0.3, 0.13, 0.09] },
  { geometry: new THREE.BoxGeometry(1, 1, 1), color: 0xf8e4ba, position: [-0.075, 0.9, -0.51], scale: [0.09, 0.11, 0.045] },
  { geometry: new THREE.BoxGeometry(1, 1, 1), color: 0xf8e4ba, position: [0.045, 0.9, -0.51], scale: [0.09, 0.11, 0.045] },
  { geometry: new THREE.ConeGeometry(0.15, 0.5, 6), color: 0x899174, position: [-0.51, 1.2, 0], scale: [1, 1, 0.62], rotation: [0, 0, Math.PI / 2] },
  { geometry: new THREE.ConeGeometry(0.15, 0.5, 6), color: 0x899174, position: [0.51, 1.2, 0], scale: [1, 1, 0.62], rotation: [0, 0, -Math.PI / 2] },
  { geometry: new THREE.ConeGeometry(0.08, 0.31, 6), color: 0x9c6a69, position: [0.04, 1.13, -0.5], scale: [1, 1, 0.75], rotation: [0.15, 0.12, -0.34] },
  { geometry: new THREE.CapsuleGeometry(0.075, 0.25, 3, 6), color: 0xff63c5, position: [-0.35, 1.52, 0.03], scale: [1, 1, 1], rotation: [0, 0, 0.55] },
  { geometry: new THREE.CapsuleGeometry(0.075, 0.25, 3, 6), color: 0xf048ad, position: [0.36, 1.53, 0.04], scale: [1, 1, 1], rotation: [0, 0, -0.42] },
  { geometry: new THREE.TorusGeometry(0.26, 0.035, 5, 12), color: 0xffcf5b, position: [0, 1.57, -0.18], scale: [1, 0.46, 1] },
  { geometry: new THREE.ConeGeometry(0.065, 0.19, 5), color: 0xffcf5b, position: [-0.15, 1.71, -0.18], scale: [1, 1, 0.6] },
  { geometry: new THREE.ConeGeometry(0.065, 0.19, 5), color: 0xffcf5b, position: [0.16, 1.69, -0.18], scale: [1, 1, 0.6] },
  { geometry: new THREE.CylinderGeometry(0.29, 0.55, 0.3, 9), color: 0xff68c4, position: [0, 0.58, 0], scale: [1, 1, 0.86] },
  { geometry: new THREE.CapsuleGeometry(0.075, 0.29, 3, 6), color: 0x73785e, position: [-0.37, 0.57, -0.01], scale: [1, 1, 1], rotation: [0, 0, 0.55] },
  { geometry: new THREE.CapsuleGeometry(0.075, 0.29, 3, 6), color: 0x73785e, position: [0.37, 0.57, -0.01], scale: [1, 1, 1], rotation: [0, 0, -0.55] },
  { geometry: new THREE.CapsuleGeometry(0.12, 0.32, 3, 6), color: 0x757b68, position: [-0.21, 0.22, -0.15], scale: [1, 1, 1], rotation: [Math.PI / 2.4, 0, 0] },
  { geometry: new THREE.CapsuleGeometry(0.12, 0.32, 3, 6), color: 0x757b68, position: [0.21, 0.22, -0.15], scale: [1, 1, 1], rotation: [Math.PI / 2.4, 0, 0] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0xff4b8f, position: [-0.3, 0.09, -0.31], scale: [0.32, 0.17, 0.45] },
  { geometry: new THREE.SphereGeometry(1, 8, 6), color: 0xff4b8f, position: [0.3, 0.09, -0.31], scale: [0.32, 0.17, 0.45] },
];

const mergedGremlinGeometry = mergeGeometries(parts.map(createGremlinPart), false);
if (!mergedGremlinGeometry) throw new Error('Unable to build the shared gremlin geometry.');
mergedGremlinGeometry.computeBoundingSphere();

export const gremlinGeometry = mergedGremlinGeometry;
export const gremlinMaterial = new THREE.MeshLambertMaterial({
  vertexColors: true,
  flatShading: true,
});
