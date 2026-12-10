// A ruled surface joins two fixed endpoints. Each strand follows the same route
// with a different offset from its spine, so the fabric can turn without tearing.
const TAU = Math.PI * 2;
const STRANDS = 58;
const SLICES = 100;
const START = { x: .075, y: .63 };
const END = { x: .927, y: .36 };

export function mountChainField(container) {
  const canvas = container.querySelector('canvas');
  const toggle = container.querySelector('[data-motion-toggle]');
  const context = canvas.getContext('2d');
  if (!context) {
    toggle.hidden = true;
    return () => {};
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let manual = null;
  let elapsed = 0;
  let width = 0, height = 0, frame = 0, last = 0;
  let visible = true, aim = 0, lean = 0;
  const points = new Float32Array((SLICES + 1) * 5);
  const envelope = Array.from({ length: SLICES + 1 }, (_, i) => Math.sin(Math.PI * i / SLICES));
  const palette = Array.from({ length: STRANDS }, (_, i) => {
    const v = Math.abs(i / (STRANDS - 1) * 2 - 1);
    return 'rgba(255,' + Math.round(111 + 69 * v) + ',' + Math.round(29 + 53 * v) + ',' + (.48 + .43 * v) + ')';
  });
  function running() { return manual ?? !reduced.matches; }

  function draw() {
    if (!width || !height) return;
    context.clearRect(0, 0, width, height);
    const breath = Math.sin(elapsed * .42), roll = Math.sin(elapsed * .29 + .5);
    for (let i = 0; i <= SLICES; i++) {
      const t = i / SLICES, e = envelope[i];
      const twist = 2.4 * Math.PI * t - .46 + .54 * breath + .22 * lean;
      const arch = Math.sin(TAU * t - .6 + .34 * roll) * e;
      const j = i * 5;
      points[j] = (START.x + (END.x - START.x) * t + .02 * e * roll) * width;
      points[j + 1] = (START.y + (END.y - START.y) * t + .13 * arch + .018 * e * lean) * height;
      points[j + 2] = Math.sin(twist) * e * width * .115;
      points[j + 3] = Math.cos(twist) * e * height * .302;
      points[j + 4] = e * height * .063 * Math.sin(4.5 * t + .55 * breath);
    }
    function x(i, v) { return points[5 * i] + points[5 * i + 2] * v; }
    function y(i, v) {
      return points[5 * i + 1] + points[5 * i + 3] * v + (1 - v * v) * points[5 * i + 4];
    }
    context.lineJoin = 'round';
    context.lineCap = 'round';
    // Widely spaced cross threads show the surface turning edge-on.
    context.strokeStyle = 'rgba(228,141,69,.16)';
    context.lineWidth = .65;
    for (let i = 4; i < SLICES; i += 4) {
      context.beginPath();
      for (let k = 0; k <= 16; k++) {
        const v = k / 8 - 1;
        if (k === 0) context.moveTo(x(i,v),y(i,v)); else context.lineTo(x(i,v),y(i,v));
      }
      context.stroke();
    }
    for (let k = 0; k < STRANDS; k++) {
      const v = k / (STRANDS - 1) * 2 - 1;
      context.lineWidth = k === 0 || k === STRANDS - 1 ? 1.5 : .83;
      context.strokeStyle = palette[k];
      context.beginPath();
      context.moveTo(x(0,v),y(0,v));
      for (let i = 1; i <= SLICES; i++) context.lineTo(x(i,v), y(i,v));
      context.stroke();
    }
    // Tracers travel from the Solana terminal to the Bitcoin terminal.
    for (let k = 0; k < 7; k++) {
      const v = -.87 + k * .28;
      const pos = ((elapsed * .12 + k * .147 + .2) % 1.14) * SLICES;
      const first = Math.max(0, Math.floor(pos - 6)), end = Math.min(SLICES, Math.floor(pos));
      if (first >= end) continue;
      context.strokeStyle = 'rgba(255,238,201,.88)';
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(x(first,v), y(first,v));
      for (let i = first + 1; i <= end; i++) context.lineTo(x(i,v),y(i,v));
      context.stroke();
    }
    for (const node of [START, END]) {
      const px = node.x * width, py = node.y * height;
      const labelY = node === START ? .78 * height : .265 * height;
      context.beginPath(); context.strokeStyle = 'rgba(225,183,128,.56)';
      context.lineWidth = .8; context.moveTo(px,py); context.lineTo(px,labelY); context.stroke();
      context.fillStyle = '#101011'; context.strokeStyle = '#ffba69'; context.lineWidth = 1;
      context.beginPath(); context.arc(px,py,5,0,TAU); context.fill(); context.stroke();
      context.fillStyle = '#ffe3b4'; context.fillRect(px-1.5,py-1.5,3,3);
    }
  }
  function tick(now) {
    frame = 0;
    if (!running() || !visible || document.hidden) { last = 0; return; }
    if (!last || now-last >= 1000/32) {
      elapsed += last ? Math.min(.1,(now-last)/1000) : 0;
      last = now;
      lean += (aim - lean) * .1;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    frame = 0; last = 0;
    toggle.setAttribute('aria-label', running() ? 'Pause network animation' : 'Play network animation');
    toggle.dataset.state = running() ? 'running' : 'paused';
    if (running() && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width; height = rect.height;
    const scale = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    context.setTransform(scale,0,0,scale,0,0);
    draw();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  io.observe(container);
  toggle.onclick = () => { manual = !running(); sync(); };
  container.onpointermove = (event) => {
    if (event.pointerType !== 'mouse' || !running()) return;
    const bounds = canvas.getBoundingClientRect();
    aim = Math.max(-1,Math.min(1,2*(event.clientY-bounds.y)/bounds.height-1));
  };
  container.onpointerleave = () => { aim = 0; };
  function preference() { manual = null; sync(); draw(); }
  reduced.addEventListener('change',preference);
  document.addEventListener('visibilitychange',sync);
  resize(); sync();
  return () => {
    cancelAnimationFrame(frame); ro.disconnect(); io.disconnect();
    reduced.removeEventListener('change',preference);
    document.removeEventListener('visibilitychange',sync);
    toggle.onclick = container.onpointermove = container.onpointerleave = null;
  };
}
