let moleculeSerial = 0;

function drawMolecule3d(svg, model, name) {
  const ns = 'http://www.w3.org/2000/svg';
  const node = (tag, attrs, text) => {
    const element = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const serial = ++moleculeSerial;
  const palette = {
    C: ['#eef3f8', '#8b9bab', '#3e4c5c'],
    H: ['#ffffff', '#f4f7fb', '#d5dee8'],
    O: ['#ffe4e0', '#e15a56', '#8f2d2b']
  };
  let yaw = 0.55;
  let pitch = -0.42;
  let drag = null;
  svg.setAttribute('viewBox', '0 0 150 124');
  svg.setAttribute('tabindex', '0');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', `${name}. Drag or use arrow keys to rotate.`);
  svg.setAttribute('overflow', 'visible');
  svg.classList.add('molecule-3d');

  const background = node('rect', {width: 150, height: 124, fill: 'transparent'});
  const defs = node('defs', {});
  const fills = {};
  for (const [element, stops] of Object.entries(palette)) {
    const id = `mol-${serial}-${element}`;
    const gradient = node('radialGradient', {id, cx: '34%', cy: '30%', r: '70%'});
    stops.forEach((color, index) => {
      gradient.appendChild(node('stop', {offset: ['0%', '42%', '100%'][index], 'stop-color': color}));
    });
    defs.appendChild(gradient);
    fills[element] = `url(#${id})`;
  }
  const drawing = node('g', {'aria-hidden': 'true'});
  svg.replaceChildren(background, defs, drawing);

  function project() {
    return model.atoms.map(([element, charge, x, y, z]) => {
      const horizontal = x * Math.cos(yaw) + z * Math.sin(yaw);
      const depth = z * Math.cos(yaw) - x * Math.sin(yaw);
      const front = y * Math.sin(pitch) + depth * Math.cos(pitch);
      const scale = 21 / (1 - front / 16);
      const radius = scale * (element === 'H' ? 0.2 : 0.34);
      return {
        element, charge, front, scale, radius,
        x: 75 + horizontal * scale,
        y: 62 - (y * Math.cos(pitch) - depth * Math.sin(pitch)) * scale
      };
    });
  }

  function stick(a, b, offset) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length;
    const uy = dy / length;
    const insetA = Math.min(a.radius * 0.9, length * 0.46);
    const insetB = Math.min(b.radius * 0.9, length * 0.46);
    return {
      x1: a.x + ux * insetA - uy * offset,
      y1: a.y + uy * insetA + ux * offset,
      x2: b.x - ux * insetB - uy * offset,
      y2: b.y - uy * insetB + ux * offset
    };
  }

  function paint() {
    if (!model) return;
    const atoms = project();
    const bonds = model.bonds.map(([from, to, order]) => {
      const a = atoms[from];
      const b = atoms[to];
      const width = Math.max(2.4, (a.scale + b.scale) * 0.055);
      const gap = order === 1 ? [0] : order === 3 ? [-1, 0, 1] : [-1, 1];
      const lines = gap.map(slot => node('line', {
        ...stick(a, b, slot * width * 0.85),
        stroke: '#7d8c9b',
        'stroke-width': order === 1 ? width : width * 0.72,
        'stroke-linecap': 'round'
      }));
      return {depth: (a.front + b.front) / 2, nodes: lines};
    });
    const spheres = atoms.map(atom => {
      const {x, y, element, charge, radius, front} = atom;
      const body = node('circle', {
        cx: x, cy: y, r: radius,
        fill: fills[element] || fills.C,
        stroke: element === 'H' ? '#8ea0b3' : '#243140',
        'stroke-width': element === 'H' ? 0.8 : 0.6
      });
      const shine = node('circle', {
        cx: x - radius * 0.28, cy: y - radius * 0.32, r: radius * 0.28,
        fill: '#fff', opacity: '0.55'
      });
      const shapes = [body, shine];
      if (charge) {
        shapes.push(node('text', {
          x: x + radius * 0.95,
          y: y - radius * 0.95,
          fill: 'currentColor',
          'font-size': '12',
          'font-weight': '700',
          'text-anchor': 'middle',
          'dominant-baseline': 'central'
        }, charge > 0 ? '+' : '−'));
      }
      return {depth: front, nodes: shapes};
    });
    drawing.replaceChildren(
      ...bonds.sort((a, b) => a.depth - b.depth).flatMap(mark => mark.nodes),
      ...spheres.sort((a, b) => a.depth - b.depth).flatMap(mark => mark.nodes)
    );
  }

  svg.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
    try { svg.setPointerCapture(event.pointerId); } catch {}
  });
  svg.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    yaw += (event.clientX - drag.x) * 0.012;
    pitch += (event.clientY - drag.y) * 0.012;
    drag.x = event.clientX;
    drag.y = event.clientY;
    paint();
  });
  const endDrag = event => {
    if (!drag || event.pointerId !== drag.id) return;
    drag = null;
  };
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('keydown', event => {
    const rotation = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
    if (!Array.isArray(rotation)) return;
    event.preventDefault();
    event.stopPropagation();
    yaw += rotation[0] * 0.28;
    pitch += rotation[1] * 0.28;
    paint();
  });
  paint();
}

const hydrationSpeciesNames = {
  'CC=C': 'Propene', 'CC(O)C': 'Propan-2-ol', '[OH3+]': 'Hydronium',
  'C[CH+]C': 'Secondary carbocation', O: 'Water', 'CC([OH2+])C': 'Protonated propan-2-ol'
};

function renderHydrationStep(panel, step) {
  panel.hidden = step === null;
  if (step === null || panel.dataset.step === String(step)) return;
  panel.dataset.step = step;
  const species = [['CC=C', '[OH3+]'], ['C[CH+]C', 'O'], ['CC([OH2+])C', 'O'], ['CC(O)C']];
  panel.querySelector('.molecule-3d-row').replaceChildren(...species[step].map(key => {
    const figure = document.createElement('figure');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const label = document.createElement('figcaption');
    label.textContent = hydrationSpeciesNames[key];
    drawMolecule3d(svg, hydrationModels[key], label.textContent);
    figure.append(svg, label);
    return figure;
  }));
}
