import * as THREE from 'three';
import { sample } from './path.js?v=16246420bdfd';

// Original spatial-exhibit proposal. All windows are placed once in world
// space. No entrance animation, retreat, camera following or animated scaling.
// The existing camera alone produces the changes in size and perspective.
const STATIONS = [
  { id: 'about', sections: ['about'], read: .238,
    position: [12, 10.8, 280], width: 24, pixels: 420, yaw: -.3 },
  { id: 'projects', sections: ['projects'], read: .566,
    position: [-12, 10.9, -14], width: 16, pixels: 420, yaw: 0 },
  { id: 'articles', sections: ['articles'], read: .812, anchor: 'top',
    position: [-6, 10.8, -164], width: 11.2, pixels: 420, yaw: 0 },
  { id: 'thoughts', sections: ['thoughts'], read: .812, anchor: 'top',
    position: [6, 10.8, -164], width: 11.2, pixels: 420, yaw: 0 },
];

// Exact door openings from scene.js, including the front/back of thick walls.
// These screen-space clipping apertures keep HTML behind the existing masonry.
const GATES = [
  { x: -2, z: 330, yaw: -.45, cx: 4, w: 44, h: 88, bottom: -4, thickness: 26 },
  { x: 0, z: 40, yaw: 0, cx: -2, w: 34, h: 104, bottom: -4, thickness: 30 },
  { x: 0, z: -124, yaw: 0, cx: 0, w: 12, h: 26, bottom: 1.2, thickness: 6 },
  { x: 0, z: -130, yaw: 0, cx: 0, w: 12, h: 26, bottom: 1.2, thickness: 8 },
];

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const transform = new THREE.Matrix4();
const viewProjection = new THREE.Matrix4();
const viewport = new THREE.Matrix4();
const model = new THREE.Matrix4();
const flip = new THREE.Matrix4().makeScale(1, -1, 1);
const origin = new THREE.Matrix4();
const point = new THREE.Vector3();
const center = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const scale = new THREE.Vector3();
const clipPoint = new THREE.Vector4();
const compactQuery = matchMedia('(max-width: 899px), (max-height: 500px) and (pointer: coarse)');

function aperture(gate, face, camera) {
  const normal = new THREE.Vector3(Math.sin(gate.yaw), 0, Math.cos(gate.yaw));
  const plane = new THREE.Vector3(gate.x, 0, gate.z).addScaledVector(normal, face);
  const cameraSide = normal.dot(camera.position.clone().sub(plane));
  const panelSide = normal.dot(center.clone().sub(plane));
  if (cameraSide < .5 || panelSide > 0) return 'none';

  const radius = gate.w / 2, spring = gate.h - radius;
  const outline = [[gate.cx - radius, gate.bottom], [gate.cx + radius, gate.bottom]];
  for (let n = 0; n <= 24; n++) {
    const angle = Math.PI * n / 24;
    outline.push([gate.cx + Math.cos(angle) * radius, spring + Math.sin(angle) * radius]);
  }
  const polygon = [];
  for (const [x, y] of outline) {
    point.set(gate.x + Math.cos(gate.yaw) * x + Math.sin(gate.yaw) * face,
      y, gate.z - Math.sin(gate.yaw) * x + Math.cos(gate.yaw) * face);
    clipPoint.set(point.x, point.y, point.z, 1).applyMatrix4(viewProjection);
    // A nearby portal can wrap around the camera: its aperture then fills
    // the view. Do not project vertices from behind the near plane.
    if (clipPoint.w <= camera.near) return 'none';
    const sx = (clipPoint.x / clipPoint.w + 1) * innerWidth / 2;
    const sy = (1 - clipPoint.y / clipPoint.w) * innerHeight / 2;
    polygon.push(`${sx.toFixed(2)}px ${sy.toFixed(2)}px`);
  }
  return `polygon(${polygon.join(',')})`;
}

export function createPortalPanels(camera) {
  const desk = document.querySelector('#desk');
  desk.classList.add('spatial-desk');
  const stations = STATIONS.map(config => {
    const slot = document.createElement('div');
    slot.className = 'portal-slot';
    slot.dataset.station = config.id;
    slot.inert = true;
    let parent = slot;
    const masks = [];
    for (const gate of GATES) for (const face of [gate.thickness / 2, -gate.thickness / 2]) {
      const mask = document.createElement('div');
      mask.className = 'portal-aperture';
      parent.append(mask);
      parent = mask;
      masks.push({ element: mask, gate, face });
    }
    const plane = document.createElement('div');
    plane.className = 'portal-plane';
    plane.style.width = `${config.pixels}px`;
    for (const id of config.sections) plane.append(document.getElementById(id));
    parent.append(plane);
    desk.append(slot);
    return { ...config, slot, plane, masks, height: plane.offsetHeight };
  });
  desk.querySelectorAll('.lane').forEach(lane => lane.remove());

  const navigation = document.querySelector('#journey-nav');
  const navigationLinks = [...navigation.querySelectorAll('a')];
  const readCamera = new THREE.PerspectiveCamera();
  const forward = new THREE.Vector3();
  const original = new THREE.Vector3();
  let compact = compactQuery.matches;
  let navigationCurrent;

  const measure = () => {
    compact = compactQuery.matches;
    for (const station of stations) {
      const columns = compact && innerWidth > innerHeight && station.read === .812;
      const pixels = compact ? columns ? Math.min(360, (innerWidth - 56) / 2)
        : Math.min(420, innerWidth - 40) : station.pixels;
      station.plane.style.width = `${pixels}px`;
      station.height = station.plane.offsetHeight;
      station.measuredWidth = pixels;
      station.layoutPosition = station.position;
      station.layoutWidth = station.width;
      station.layoutRotation = null;
      station.layoutAnchor = station.anchor;
    }
    navigation.setAttribute('aria-label', navigationLinks.map(link => link.textContent).join(' · '));
    if (!compact) return;

    // Place each phone exhibit once using its reading viewpoint. It remains in
    // world space throughout the journey, with the original camera and gates.
    // The nave exhibits stack in portrait and sit side by side in landscape.
    const safeTop = innerHeight <= 500 ? 60 : 72;
    const navigationBox = navigation.getBoundingClientRect();
    const safeBottom = navigationBox.height ? Math.max(84, innerHeight - navigationBox.top + 16) : 84;
    for (const read of [...new Set(stations.map(station => station.read))]) {
      const group = stations.filter(station => station.read === read);
      const pose = sample(read);
      readCamera.position.fromArray(pose.pos);
      readCamera.up.set(0, 1, 0);
      readCamera.lookAt(...pose.tgt);
      readCamera.rotateZ(pose.roll);
      readCamera.fov = pose.fov * (innerHeight > innerWidth ? 1.35 : 1);
      readCamera.updateMatrixWorld();
      readCamera.getWorldDirection(forward);
      original.fromArray(group[0].position).sub(readCamera.position);
      const depth = Math.max(30, original.dot(forward));
      const units = 2 * depth * Math.tan(THREE.MathUtils.degToRad(readCamera.fov / 2)) / innerHeight;
      const columns = innerWidth > innerHeight && group.length > 1;
      const groupHeight = columns ? Math.max(...group.map(station => station.height))
        : group.reduce((height, station) => height + station.height, 0) + (group.length - 1) * 16;
      const groupWidth = group.reduce((width, station) => width + station.measuredWidth, 0)
        + (group.length - 1) * 16;
      let left = (innerWidth - groupWidth) / 2;
      let top = safeTop + Math.max(0, (innerHeight - safeTop - safeBottom - groupHeight) / 2);
      for (const station of group) {
        const x = columns ? left + station.measuredWidth / 2 - innerWidth / 2 : 0;
        const position = new THREE.Vector3(x * units, (innerHeight / 2 - top) * units, -depth);
        position.applyQuaternion(readCamera.quaternion).add(readCamera.position);
        station.layoutPosition = position.toArray();
        station.layoutWidth = station.measuredWidth * units;
        station.layoutRotation = readCamera.quaternion.clone();
        station.layoutAnchor = 'top';
        if (columns) left += station.measuredWidth + 16;
        else top += station.height + 16;
      }
    }
  };
  new ResizeObserver(measure).observe(desk);
  for (const station of stations) new ResizeObserver(measure).observe(station.plane);
  compactQuery.addEventListener('change', measure);
  addEventListener('resize', measure, { passive: true });
  addEventListener('site-language-change', measure);
  document.fonts.ready.then(measure);
  measure();

  const jump = id => {
    const station = stations.find(s => s.sections.includes(id));
    if (!station) return;
    const max = document.getElementById('runway').offsetHeight - innerHeight * .15;
    scrollTo({ top: station.read * max, behavior: 'instant' });
  };
  const onHash = () => {
    const id = location.hash.slice(1);
    if (['about', 'projects', 'articles', 'thoughts'].includes(id)) jump(id);
  };
  addEventListener('hashchange', onHash);
  addEventListener('pageshow', () => requestAnimationFrame(onHash));
  requestAnimationFrame(onHash);
  navigation.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    jump(link.hash.slice(1));
  });
  addEventListener('popstate', onHash);

  return {
    jump,
    update(progress) {
      camera.updateMatrixWorld();
      viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      viewport.set(innerWidth / 2, 0, 0, innerWidth / 2,
        0, -innerHeight / 2, 0, innerHeight / 2,
        0, 0, 1, 0, 0, 0, 0, 1);
      const current = progress < .12 ? null : progress < .402 ? '#about'
        : progress < .689 ? '#projects' : '#articles';
      if (current !== navigationCurrent) {
        navigationCurrent = current;
        for (const link of navigationLinks) {
          if (link.hash === current) link.setAttribute('aria-current', 'location');
          else link.removeAttribute('aria-current');
        }
      }
      for (const station of stations) {
        center.fromArray(station.layoutPosition);
        const distance = center.distanceTo(camera.position);
        point.copy(center).applyMatrix4(camera.matrixWorldInverse);
        const inFront = point.z < -camera.near;
        const projectedWidth = inFront
          ? station.layoutWidth * camera.projectionMatrix.elements[5] * innerHeight / (-2 * point.z)
          : 0;
        // Distant exhibits retain their outline; their text becomes legible as
        // the original camera approaches. This changes clarity, not placement.
        const alpha = inFront ? 1 - .72 * smooth(110, 650, distance) : 0;
        station.plane.style.setProperty('--detail-opacity', smooth(100, 270, projectedWidth).toFixed(4));
        const units = station.layoutWidth / station.measuredWidth;
        if (station.layoutRotation) rotation.copy(station.layoutRotation);
        else rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), station.yaw);
        scale.setScalar(units);
        model.compose(center, rotation, scale).multiply(flip);
        origin.makeTranslation(-station.measuredWidth / 2,
          station.layoutAnchor === 'top' ? 0 : -station.height / 2, 0);
        model.multiply(origin);
        transform.copy(viewport).multiply(viewProjection).multiply(model);
        station.plane.style.transform = `matrix3d(${transform.elements.join(',')})`;
        station.slot.style.opacity = alpha.toFixed(4);
        station.slot.style.visibility = alpha > .001 ? 'visible' : 'hidden';
        station.slot.inert = !inFront || projectedWidth < 160;
        station.slot.style.zIndex = String(Math.round(2000 - distance));
        station.slot.dataset.phase = 'placed';
        for (const { element, gate, face } of station.masks) {
          element.style.clipPath = aperture(gate, face, camera);
        }
      }
    },
  };
}
