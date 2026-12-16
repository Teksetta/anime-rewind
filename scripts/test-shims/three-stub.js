// Test only: the real Three.js, with a renderer that draws nothing, so the 3D code runs without a GPU.
export * from '../../node_modules/three/build/three.module.js';
export class WebGLRenderer {
  constructor(o = {}) { this.domElement = o.canvas || document.createElement('canvas'); this.frames = 0; }
  setPixelRatio() {} setSize() {} setClearColor() {} dispose() {}
  render(scene) { this.frames++; scene.updateMatrixWorld(); }
}
