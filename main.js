// main.js — STUDENT FILE. Loads a model and its texture, then draws it every frame.
//
// Read this file top to bottom: main() runs the startup steps in order,
// loadModel() shows how we wait for files, and render() draws one frame.

import { parseOBJ } from './obj-loader.js';
import {
  loadText, loadImage, showError, getWebGL2Context, resizeCanvasToDisplaySize,
  createProgram, getUniforms, createAttributeBuffer, createIndexBuffer, createTexture,
  OrbitCamera,
} from './helpers.js';

const { mat3, mat4 } = glMatrix;

// -----------------------------------------------------------------------------
// Settings
// -----------------------------------------------------------------------------

// Each entry in the model dropdown (index.html) must have a matching key here.
const MODELS = {
  spot:   { obj: 'models/spot.obj',   texture: 'models/spot_texture.png' },
  teapot: { obj: 'models/teapot.obj', texture: 'models/bricks.png' }
};

// Must match the layout(location = N) numbers in shaders/basic.vert.
const ATTRIB = { position: 0, normal: 1, texCoord: 2, barycentric: 3 };

const BACKGROUND_COLOR = [0.15, 0.15, 0.17, 1.0];
const FALLBACK_COLOR = [1.0, 0.0, 1.0]; // magenta = "no texture coordinates"
const FIELD_OF_VIEW = (45 * Math.PI) / 180;

// A float has about 7 significant digits. If time grew forever, animations in
// the shader would get choppy after a few hours, so we wrap it around instead.
const TIME_WRAP_SECONDS = 1000;
const SHOW_STAGE_SECONDS = 8;
const SHOW_STAGES = [
  { mode: 1, label: 'Neon rim' },
  { mode: 2, label: 'Prismatic bands' },
  { mode: 3, label: 'Dark-fragment recolor' },
  { mode: 4, label: 'Barycentric regions' },
];

// -----------------------------------------------------------------------------
// State shared between the functions below
// -----------------------------------------------------------------------------
let gl;              // the WebGL2 context
let programs = {};    // one linked program per artistic fragment-shader variant
let uniformsByMode = {};
let camera;          // OrbitCamera from helpers.js
let paperTexture;
let currentModel = null; // what render() draws: { vao, indexCount, texture, hasUVs, buffers }
let latestLoadId = 0;    // see loadModel()
let showElapsedAtTempoChangeSeconds = 0;
let showTempoChangedAtSeconds = 0;
let showTempo = 1;
let mouseShowX = 0.5;
let mouseShowY = 0.5;

// -----------------------------------------------------------------------------
// Startup
// -----------------------------------------------------------------------------

// main() is async, so any error inside it becomes a rejected Promise.
// .catch(showError) puts that error on the page instead of failing silently.
main().catch(showError);

async function main() {
  const canvas = document.getElementById('canvas');
  gl = getWebGL2Context(canvas);
  gl.enable(gl.DEPTH_TEST);
  // Back-face culling stays OFF: the teapot has open edges (around the lid and
  // spout), and culling would make the inside of those openings disappear.

  // Load shader sources and the paper texture concurrently.
  const [vertexSource, fragmentSource, paperImage] = await Promise.all([
    loadText('shaders/basic.vert'),
    loadText('shaders/basic.frag'),
    loadImage('models/paper.jpg'),
  ]);
  paperTexture = createTexture(gl, paperImage);

  const uniformNames = [
    'uModel', 'uView', 'uProjection', 'uNormalMatrix',
    'uTextureA', 'uTextureB', 'uHasTexture', 'uFallbackColor', 'uTime',
    'uCameraPosition',
    'uDirLightDirection', 'uDirLightColor', 'uDirLightIntensity',
    'uPointLightPosition', 'uPointLightColor', 'uPointLightIntensity',
    'uAmbientColor', 'uAmbientIntensity', 'uUserColor',
    'uShininess', 'uSpecularStrength', 'uTextureBlend',
    'uParty',
    'uSpotLightPosition', 'uSpotLightDirection', 'uSpotLightColor',
    'uSpotLightIntensity',
    'uDarkThreshold',
    'uBaryColorA', 'uBaryColorB', 'uBaryColorC',
    'uBaryThreshold', 'uBaryStrength', 'uBaryEdges',
  ];
  // Compile each ART_MODE into its own linked program once at startup.
  for (const mode of [0, 1, 2, 3, 4]) {
    const fragmentVariant = fragmentSource.replace(
      '#version 300 es',
      `#version 300 es\n#define ART_MODE ${mode}`,
    );
    if (fragmentVariant === fragmentSource) {
      throw new Error('Could not create artistic shader variants: missing GLSL version declaration.');
    }
    programs[mode] = createProgram(gl, vertexSource, fragmentVariant);
    uniformsByMode[mode] = getUniforms(gl, programs[mode], uniformNames);
  }

  camera = new OrbitCamera(canvas);

  // Step 2: load the first model. `await` pauses main() here until the OBJ
  // file AND its texture image have both arrived, so render() never runs
  // with a missing texture (the classic "black model" bug).
  const modelSelect = document.getElementById('model-select');
  await loadModel(modelSelect.value);

  // Step 3: hook up the page controls.
  const controlsPanel = document.getElementById('panel');
  const collapseControlsButton = document.getElementById('controls-collapse');
  const expandControlsButton = document.getElementById('controls-expand');
  collapseControlsButton.addEventListener('click', () => {
    controlsPanel.hidden = true;
    collapseControlsButton.hidden = true;
    expandControlsButton.hidden = false;
    expandControlsButton.focus();
  });
  expandControlsButton.addEventListener('click', () => {
    controlsPanel.hidden = false;
    collapseControlsButton.hidden = false;
    expandControlsButton.hidden = true;
    collapseControlsButton.focus();
  });
  modelSelect.addEventListener('change', () => {
    loadModel(modelSelect.value).catch(showError);
  });
  document.getElementById('reset-view').addEventListener('click', () => camera.reset());
  document.getElementById('reset-settings').addEventListener('click', () => {
    for (const control of document.querySelectorAll('#panel input, #panel select:not(#model-select)')) {
      if (control.type === 'checkbox') control.checked = control.defaultChecked;
      else if (control instanceof HTMLSelectElement) {
        const defaultOption = Array.from(control.options).find((option) => option.defaultSelected);
        control.value = defaultOption ? defaultOption.value : control.options[0].value;
      }
      else control.value = control.defaultValue;
    }
    updateRangeOutputs();
    updateEffectParameterVisibility();
    updateShowControls();
    updateMouseShowControls();
  });
  document.getElementById('art-mode').addEventListener('change', updateEffectParameterVisibility);
  const showToggle = document.getElementById('party');
  const mouseShowToggle = document.getElementById('mouse-show');
  showToggle.addEventListener('change', () => {
    if (showToggle.checked) {
      mouseShowToggle.checked = false;
      updateMouseShowControls();
      showElapsedAtTempoChangeSeconds = 0;
      showTempoChangedAtSeconds = performance.now() / 1000;
      showTempo = readNumber('show-speed');
    }
    updateShowControls();
  });
  mouseShowToggle.addEventListener('change', () => {
    if (mouseShowToggle.checked) {
      showToggle.checked = false;
      updateShowControls();
    }
    updateMouseShowControls();
  });
  canvas.addEventListener('pointermove', (event) => {
    const canvasBounds = canvas.getBoundingClientRect();
    const panelBounds = document.getElementById('panel').getBoundingClientRect();
    const visibleLeft = event.clientY < panelBounds.bottom
      ? Math.min(canvasBounds.right, Math.max(canvasBounds.left, panelBounds.right))
      : canvasBounds.left;
    mouseShowX = Math.min(1, Math.max(0,
      (event.clientX - visibleLeft) / Math.max(canvasBounds.right - visibleLeft, 1)));
    mouseShowY = Math.min(1, Math.max(0,
      (event.clientY - canvasBounds.top) / Math.max(canvasBounds.height, 1)));
    updateMouseShowControls();
  });
  document.getElementById('show-speed').addEventListener('input', () => {
    if (!showToggle.checked) return;
    const nowSeconds = performance.now() / 1000;
    showElapsedAtTempoChangeSeconds +=
      Math.max(0, nowSeconds - showTempoChangedAtSeconds) * showTempo;
    showTempoChangedAtSeconds = nowSeconds;
    showTempo = readNumber('show-speed');
  });
  for (const input of document.querySelectorAll('#panel input[type="range"]')) {
    input.addEventListener('input', updateRangeOutputs);
  }
  updateRangeOutputs();
  updateEffectParameterVisibility();
  updateShowControls();
  updateMouseShowControls();

  const helpDialog = document.getElementById('help-dialog');
  document.getElementById('help-open').addEventListener('click', () => helpDialog.showModal());
  document.getElementById('help-close').addEventListener('click', () => helpDialog.close());

  const panel = document.getElementById('panel');
  const controlSections = Array.from(document.querySelectorAll('#panel details.section'));
  for (const section of controlSections) {
    section.addEventListener('toggle', () => {
      if (section.open) {
        for (const otherSection of controlSections) {
          if (otherSection !== section) otherSection.open = false;
        }
        panel.classList.toggle('lighting-expanded', section.id === 'lighting-section');
      } else if (!controlSections.some((otherSection) => otherSection.open)) {
        panel.classList.remove('lighting-expanded');
      }
    });
  }

  // Step 4: everything is ready, so start drawing.
  requestAnimationFrame(render);
}

// -----------------------------------------------------------------------------
// Loading a model
// -----------------------------------------------------------------------------

async function loadModel(name, resetView = true) {
  const files = MODELS[name];
  if (!files) throw new Error(`No model named "${name}" in MODELS (main.js).`);

  // If the user picks another model before this one finishes loading, the
  // newer request should win. Each call takes a ticket number; when the files
  // arrive we check that our ticket is still the latest.
  const loadId = ++latestLoadId;
  setStatus(`Loading ${name}…`);

  // Start both downloads at once and wait for both to finish.
  const [objText, image] = await Promise.all([
    loadText(files.obj),
    loadImage(files.texture),
  ]);
  if (loadId !== latestLoadId) return; // a newer loadModel() call took over

  const mesh = parseOBJ(objText);
  const newModel = uploadModel(mesh, image);

  // Swap in the new model only now that it is complete. Until this line,
  // render() keeps drawing the previous one.
  if (currentModel) deleteModel(currentModel);
  currentModel = newModel;
  if (resetView) camera.reset();

  const triangles = mesh.indices.length / 3;
  const vertices = mesh.positions.length / 3;
  setStatus(`${name}: ${triangles.toLocaleString()} triangles, ${vertices.toLocaleString()} vertices`);
}

/** Copy mesh data and the texture image into GPU memory. */
function uploadModel(mesh, image) {
  // Expand triangle corners so each one can carry its own barycentric coordinate.
  const cornerCount = mesh.indices.length;
  const positions = new Float32Array(cornerCount * 3);
  const normals = new Float32Array(cornerCount * 3);
  const uvs = new Float32Array(cornerCount * 2);
  const barycentrics = new Float32Array(cornerCount * 3);
  const sequentialIndices = new Uint32Array(cornerCount);

  for (let corner = 0; corner < cornerCount; corner++) {
    const vertex = mesh.indices[corner];
    const positionOffset = vertex * 3;
    const uvOffset = vertex * 2;
    positions.set(mesh.positions.subarray(positionOffset, positionOffset + 3), corner * 3);
    normals.set(mesh.normals.subarray(positionOffset, positionOffset + 3), corner * 3);
    uvs.set(mesh.uvs.subarray(uvOffset, uvOffset + 2), corner * 2);
    barycentrics[corner * 3 + corner % 3] = 1;
    sequentialIndices[corner] = corner;
  }

  // A vertex array object (VAO) records which buffers feed which attributes,
  // so drawing later only needs gl.bindVertexArray(vao).
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = [
    createAttributeBuffer(gl, ATTRIB.position, positions, 3),
    createAttributeBuffer(gl, ATTRIB.normal, normals, 3),
    createAttributeBuffer(gl, ATTRIB.texCoord, uvs, 2),
    createAttributeBuffer(gl, ATTRIB.barycentric, barycentrics, 3),
    createIndexBuffer(gl, sequentialIndices),
  ];
  gl.bindVertexArray(null);

  return {
    vao,
    buffers,
    indexCount: mesh.indices.length,
    texture: createTexture(gl, image),
    hasUVs: mesh.hasUVs,
  };
}

/** Free the GPU memory of a model we no longer draw. */
function deleteModel(model) {
  gl.deleteVertexArray(model.vao);
  model.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  gl.deleteTexture(model.texture);
}

function setStatus(text) {
  document.getElementById('status').textContent = text;
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return [
    ((value >> 16) & 255) / 255,
    ((value >> 8) & 255) / 255,
    (value & 255) / 255,
  ];
}

function hsvToRgb(hue, saturation, value) {
  const sector = Math.floor(hue * 6);
  const fraction = hue * 6 - sector;
  const p = value * (1 - saturation);
  const q = value * (1 - fraction * saturation);
  const t = value * (1 - (1 - fraction) * saturation);
  switch (sector % 6) {
    case 0: return [value, t, p];
    case 1: return [q, value, p];
    case 2: return [p, value, t];
    case 3: return [p, q, value];
    case 4: return [t, p, value];
    default: return [value, p, q];
  }
}

function readNumber(id) {
  return Number(document.getElementById(id).value);
}

function updateRangeOutputs() {
  for (const input of document.querySelectorAll('#panel input[type="range"]')) {
    const output = document.getElementById(`${input.id}-value`);
    const value = Number(input.value);
    if (input.id === 'texture-blend') {
      output.textContent = `${Math.round(value * 100)}%`;
    } else if (input.id === 'show-speed') {
      output.textContent = `${value.toFixed(2)}x`;
    } else {
      const precision = input.step.includes('.') ? input.step.split('.')[1].length : 0;
      output.textContent = value.toFixed(precision);
    }
  }
}

function updateEffectParameterVisibility() {
  const mode = document.getElementById('art-mode').value;
  for (const parameters of document.querySelectorAll('.effect-parameters[data-effects]')) {
    parameters.hidden = !parameters.dataset.effects.split(' ').includes(mode);
  }
}

function updateShowControls() {
  const enabled = document.getElementById('party').checked;
  document.getElementById('show-controls').hidden = !enabled;
  if (!enabled) document.getElementById('show-status').textContent = '';
}

function getMouseStageIndex() {
  return Math.min(Math.floor(mouseShowX * SHOW_STAGES.length), SHOW_STAGES.length - 1);
}

function updateMouseShowControls() {
  const enabled = document.getElementById('mouse-show').checked;
  document.getElementById('mouse-show-controls').hidden = !enabled;
  const status = document.getElementById('mouse-show-status');
  if (!enabled) {
    status.textContent = '';
    return;
  }
  status.textContent =
    `${SHOW_STAGES[getMouseStageIndex()].label} · Texture blend ${Math.round(mouseShowY * 100)}%`;
}

// -----------------------------------------------------------------------------
// Drawing
// -----------------------------------------------------------------------------

// The browser calls render() once per screen refresh (usually 60 times a
// second) and passes the time in milliseconds since the page loaded.
function render(timeMs) {
  resizeCanvasToDisplaySize(gl.canvas);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(...BACKGROUND_COLOR);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // --- Matrices ---
  // The loader already centered the model and scaled it to fit in [-1, 1],
  // so the model matrix starts as the identity.
  const model = mat4.create();
  const view = camera.getViewMatrix();
  const aspect = gl.canvas.width / gl.canvas.height;
  const projection = mat4.perspective(mat4.create(), FIELD_OF_VIEW, aspect, 0.05, 100);
  // Normals need the inverse transpose of the model matrix so they stay
  // perpendicular to the surface under non-uniform scaling.
  const normalMatrix = mat3.normalFromMat4(mat3.create(), model);

  const seconds = timeMs / 1000;
  const timedShowEnabled = document.getElementById('party').checked;
  const mouseShowEnabled = document.getElementById('mouse-show').checked;
  const level4Enabled = timedShowEnabled || mouseShowEnabled;
  const showTime = timedShowEnabled
    ? showElapsedAtTempoChangeSeconds +
      Math.max(0, seconds - showTempoChangedAtSeconds) * showTempo
    : seconds;
  const stageIndex = timedShowEnabled
    ? Math.floor(showTime / SHOW_STAGE_SECONDS) % SHOW_STAGES.length
    : mouseShowEnabled ? getMouseStageIndex() : -1;
  const showStage = level4Enabled ? SHOW_STAGES[stageIndex] : null;
  const stageProgress = timedShowEnabled
    ? (showTime % SHOW_STAGE_SECONDS) / SHOW_STAGE_SECONDS
    : mouseShowEnabled ? mouseShowY : 0;
  const hue = timedShowEnabled
    ? (showTime * 0.055 + stageIndex * 0.14) % 1
    : mouseShowEnabled ? mouseShowX : 0;
  const showColorA = hsvToRgb(hue, 0.9, 1);
  const showColorB = hsvToRgb((hue + 1 / 3) % 1, 0.85, 1);
  const showColorC = hsvToRgb((hue + 2 / 3) % 1, 0.85, 1);
  const showPulse = timedShowEnabled
    ? 0.5 + 0.5 * Math.sin(showTime * 1.7)
    : 0.5 + 0.5 * Math.sin(showTime * 1.7 + mouseShowX * 2 * Math.PI);
  const activeMode = level4Enabled ? showStage.mode : Number(document.getElementById('art-mode').value);

  if (level4Enabled) {
    const showStatus = document.getElementById(
      timedShowEnabled ? 'show-status' : 'mouse-show-status',
    );
    const statusText = timedShowEnabled
      ? `ACT ${stageIndex + 1}/${SHOW_STAGES.length}: ${showStage.label}`
      : `${showStage.label} · Texture blend ${Math.round(stageProgress * 100)}%`;
    if (showStatus.textContent !== statusText) showStatus.textContent = statusText;
  }

  const mode = activeMode;
  const program = programs[mode];
  const uniforms = uniformsByMode[mode];
  gl.useProgram(program);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniformMatrix4fv(uniforms.uView, false, view);
  gl.uniformMatrix4fv(uniforms.uProjection, false, projection);
  gl.uniformMatrix3fv(uniforms.uNormalMatrix, false, normalMatrix);
  gl.uniform1f(uniforms.uTime, showTime % TIME_WRAP_SECONDS);

  // --- Texture ---
  const textureA = level4Enabled
    ? currentModel.texture
    : document.getElementById('texture-a').value === 'paper'
      ? paperTexture
      : currentModel.texture;
  const textureB = level4Enabled
    ? paperTexture
    : document.getElementById('texture-b').value === 'paper'
      ? paperTexture
      : currentModel.texture;
  const textureBlend = timedShowEnabled
    ? 0.5 - 0.5 * Math.cos(stageProgress * 2 * Math.PI)
    : mouseShowEnabled ? stageProgress : readNumber('texture-blend');
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, textureA);
  gl.uniform1i(uniforms.uTextureA, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, textureB);
  gl.uniform1i(uniforms.uTextureB, 1);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(uniforms.uHasTexture, currentModel.hasUVs ? 1 : 0);
  gl.uniform3fv(uniforms.uFallbackColor, FALLBACK_COLOR);

  const directionalEnabled = document.getElementById('dir-enabled').checked;
  const ambientEnabled = document.getElementById('ambient-enabled').checked;
  const pointEnabled = document.getElementById('point-enabled').checked;
  const spotEnabled = document.getElementById('spot-enabled').checked;
  const pointAngle = showTime * 0.72;
  const pointPosition = timedShowEnabled
    ? [2.4 * Math.cos(pointAngle),
       1.4 + 0.8 * Math.sin(showTime * 0.56),
       2.4 * Math.sin(pointAngle)]
    : mouseShowEnabled
      ? [-(mouseShowX - 0.5) * 4.8, 1.4 + (0.5 - mouseShowY) * 2.4, -2.2]
      : [readNumber('point-x'), readNumber('point-y'), readNumber('point-z')];
  const cameraPosition = camera.getPosition();
  const directionAngle = showTime * 0.24;
  const direction = timedShowEnabled
    ? [Math.cos(directionAngle), 0.55, Math.sin(directionAngle)]
    : mouseShowEnabled
      ? [Math.cos(mouseShowX * 2 * Math.PI), 0.55, Math.sin(mouseShowX * 2 * Math.PI)]
      : [0.35, 0.75, 0.55];

  gl.uniform3fv(uniforms.uCameraPosition, cameraPosition);
  gl.uniform3fv(uniforms.uDirLightDirection, direction);
  gl.uniform3fv(uniforms.uDirLightColor,
    level4Enabled ? showColorA : hexToRgb(document.getElementById('dir-color').value));
  gl.uniform1f(uniforms.uDirLightIntensity,
    level4Enabled ? 0.45 + 0.8 * showPulse
      : directionalEnabled ? readNumber('dir-intensity') : 0);
  gl.uniform3fv(uniforms.uPointLightPosition, pointPosition);
  gl.uniform3fv(uniforms.uPointLightColor,
    level4Enabled ? showColorB : hexToRgb(document.getElementById('point-color').value));
  gl.uniform1f(uniforms.uPointLightIntensity,
    level4Enabled ? 0.3 + 0.9 * (1 - showPulse)
      : pointEnabled ? readNumber('point-intensity') : 0);
  gl.uniform3fv(uniforms.uAmbientColor,
    level4Enabled ? showColorC.map((component) => component * 0.3)
      : hexToRgb(document.getElementById('ambient-color').value));
  gl.uniform1f(uniforms.uAmbientIntensity,
    level4Enabled ? 0.12 + 0.18 * showPulse
      : ambientEnabled ? readNumber('ambient-intensity') : 0);
  gl.uniform3fv(uniforms.uUserColor,
    level4Enabled ? showColorA : hexToRgb(document.getElementById('user-color').value));
  gl.uniform1f(uniforms.uShininess, readNumber('shininess'));
  gl.uniform1f(uniforms.uSpecularStrength, readNumber('specular'));
  gl.uniform1f(uniforms.uTextureBlend, textureBlend);
  gl.uniform1f(uniforms.uParty, level4Enabled ? 1 : 0);
  gl.uniform1f(uniforms.uDarkThreshold,
    timedShowEnabled ? 0.16 + 0.3 * (0.5 + 0.5 * Math.sin(showTime * 0.62))
      : mouseShowEnabled ? 0.16 + 0.3 * mouseShowY
        : readNumber('dark-threshold'));
  gl.uniform3fv(uniforms.uBaryColorA,
    level4Enabled ? showColorA : hexToRgb(document.getElementById('bary-color-a').value));
  gl.uniform3fv(uniforms.uBaryColorB,
    level4Enabled ? showColorB : hexToRgb(document.getElementById('bary-color-b').value));
  gl.uniform3fv(uniforms.uBaryColorC,
    level4Enabled ? showColorC : hexToRgb(document.getElementById('bary-color-c').value));
  gl.uniform1f(uniforms.uBaryThreshold,
    timedShowEnabled ? 0.38 + 0.45 * (0.5 + 0.5 * Math.sin(showTime * 0.48))
      : mouseShowEnabled ? 0.38 + 0.45 * mouseShowY
        : readNumber('bary-threshold'));
  gl.uniform1f(uniforms.uBaryStrength,
    level4Enabled ? 0.92 : readNumber('bary-strength'));
  gl.uniform1f(uniforms.uBaryEdges,
    document.getElementById('bary-edges').checked ? 1 : 0);

  const spotAngle = showTime * 0.55;
  const spotPosition = timedShowEnabled
    ? [3.2 * Math.cos(spotAngle),
       2.4 + 0.45 * Math.sin(showTime * 0.8),
       3.2 * Math.sin(spotAngle)]
    : mouseShowEnabled
      ? [(mouseShowX - 0.5) * 5, 1.8 + (0.5 - mouseShowY) * 3, 3.2]
      : [readNumber('spot-x'), readNumber('spot-y'), readNumber('spot-z')];
  const spotDirectionToCenter = [
    -spotPosition[0],
    -spotPosition[1] * 0.45,
    -spotPosition[2],
  ];
  const spotLength = Math.hypot(...spotDirectionToCenter);
  const spotDirection = spotLength > 0.0001
    ? spotDirectionToCenter.map((component) => component / spotLength)
    : [0, -1, 0];
  const selectedSpotColor = hexToRgb(document.getElementById('spot-color').value);
  const spotColor = level4Enabled ? showColorC : selectedSpotColor;
  gl.uniform3fv(uniforms.uSpotLightPosition, spotPosition);
  gl.uniform3fv(uniforms.uSpotLightDirection, spotDirection);
  gl.uniform3fv(uniforms.uSpotLightColor, spotColor);
  gl.uniform1f(uniforms.uSpotLightIntensity,
    level4Enabled ? 0.45 + 1.0 * showPulse
      : spotEnabled ? readNumber('spot-intensity') : 0);

  // --- Draw ---
  gl.bindVertexArray(currentModel.vao);
  gl.drawElements(gl.TRIANGLES, currentModel.indexCount, gl.UNSIGNED_INT, 0);
  gl.bindVertexArray(null);

  requestAnimationFrame(render);
}
