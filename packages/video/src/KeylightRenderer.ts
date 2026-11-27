import anchors from "../assets/visiano/anchors.json";
import {
  fullscreenVertex,
  keylightFragment,
  blurFragment,
  compositeFragment,
} from "./keylight";
export class KeylightRenderer {
  readonly gl: WebGL2RenderingContext;
  private programs: WebGLProgram[] = [];
  private textures: WebGLTexture[] = [];
  private buffers: WebGLFramebuffer[] = [];
  private key: WebGLProgram;
  private blur: WebGLProgram;
  private composite: WebGLProgram;
  private labels: WebGLTexture;
  private coverage: WebGLTexture;
  private base: WebGLTexture;
  private emission: WebGLTexture;
  private horizontal: WebGLTexture;
  private bloom: WebGLTexture;
  private keyBuffer: WebGLFramebuffer;
  private hBuffer: WebGLFramebuffer;
  private vBuffer: WebGLFramebuffer;
  readonly width = 1536;
  readonly height = 256;
  constructor(canvas: HTMLCanvasElement, image: HTMLImageElement) {
    canvas.width = this.width;
    canvas.height = this.height;
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (!gl || !gl.getExtension("EXT_color_buffer_float"))
      throw new Error("琴键光影需要支持浮点纹理的 WebGL2");
    this.gl = gl;
    this.key = this.program(keylightFragment);
    this.blur = this.program(blurFragment);
    this.composite = this.program(compositeFragment);
    this.labels = this.texture(false, image);
    this.coverage = this.texture(true, image);
    this.base = this.texture(false);
    this.emission = this.texture(false);
    this.horizontal = this.texture(true);
    this.bloom = this.texture(true);
    this.keyBuffer = this.framebuffer([this.base, this.emission]);
    this.hBuffer = this.framebuffer([this.horizontal]);
    this.vBuffer = this.framebuffer([this.bloom]);
    gl.useProgram(this.key);
    const ranges = new Float32Array(256);
    for (const a of anchors) {
      ranges[a.midi * 2] = a.lowerBound;
      ranges[a.midi * 2 + 1] = a.upperBound;
    }
    gl.uniform2fv(gl.getUniformLocation(this.key, "ranges[0]"), ranges);
  }
  private program(fragment: string) {
    const g = this.gl;
    const compile = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS))
        throw new Error(g.getShaderInfoLog(s) ?? "Shader compilation failed");
      return s;
    };
    const v = compile(g.VERTEX_SHADER, fullscreenVertex),
      f = compile(g.FRAGMENT_SHADER, fragment),
      p = g.createProgram()!;
    g.attachShader(p, v);
    g.attachShader(p, f);
    g.linkProgram(p);
    g.deleteShader(v);
    g.deleteShader(f);
    if (!g.getProgramParameter(p, g.LINK_STATUS))
      throw new Error(g.getProgramInfoLog(p) ?? "Shader linking failed");
    this.programs.push(p);
    return p;
  }
  private texture(linear: boolean, image?: HTMLImageElement) {
    const g = this.gl,
      t = g.createTexture()!;
    this.textures.push(t);
    g.bindTexture(g.TEXTURE_2D, t);
    g.texParameteri(
      g.TEXTURE_2D,
      g.TEXTURE_MIN_FILTER,
      linear ? g.LINEAR : g.NEAREST,
    );
    g.texParameteri(
      g.TEXTURE_2D,
      g.TEXTURE_MAG_FILTER,
      linear ? g.LINEAR : g.NEAREST,
    );
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
    g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
    if (image)
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, image);
    else
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        g.RGBA16F,
        this.width,
        this.height,
        0,
        g.RGBA,
        g.HALF_FLOAT,
        null,
      );
    return t;
  }
  private framebuffer(textures: WebGLTexture[]) {
    const g = this.gl,
      f = g.createFramebuffer()!;
    this.buffers.push(f);
    g.bindFramebuffer(g.FRAMEBUFFER, f);
    textures.forEach((t, i) =>
      g.framebufferTexture2D(
        g.FRAMEBUFFER,
        g.COLOR_ATTACHMENT0 + i,
        g.TEXTURE_2D,
        t,
        0,
      ),
    );
    g.drawBuffers(textures.map((_, i) => g.COLOR_ATTACHMENT0 + i));
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw new Error("Incomplete keylight framebuffer");
    return f;
  }
  private bind(
    p: WebGLProgram,
    name: string,
    unit: number,
    texture: WebGLTexture,
  ) {
    const g = this.gl;
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, texture);
    g.uniform1i(g.getUniformLocation(p, name), unit);
  }
  render(
    states: { midi: number; color: number[]; envelope: number; rate: number }[],
  ) {
    const g = this.gl;
    g.viewport(0, 0, this.width, this.height);
    g.disable(g.BLEND);
    const colors = new Float32Array(384),
      rates = new Float32Array(128),
      envelopes = new Float32Array(128);
    for (const s of states) {
      const n = s.midi - 12;
      colors.set(s.color, n * 3);
      rates[n] = s.rate;
      envelopes[n] = s.envelope;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, this.keyBuffer);
    g.useProgram(this.key);
    this.bind(this.key, "maskLabels", 0, this.labels);
    this.bind(this.key, "maskCoverage", 1, this.coverage);
    g.uniform3fv(g.getUniformLocation(this.key, "colors[0]"), colors);
    g.uniform1fv(g.getUniformLocation(this.key, "rates[0]"), rates);
    g.uniform1fv(g.getUniformLocation(this.key, "envelopes[0]"), envelopes);
    g.uniform4f(g.getUniformLocation(this.key, "settings"), 1.5, 1, 0.4, 0.5);
    g.uniform1f(g.getUniformLocation(this.key, "activation"), 0);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.useProgram(this.blur);
    g.uniform1f(g.getUniformLocation(this.blur, "threshold"), 1);
    g.bindFramebuffer(g.FRAMEBUFFER, this.hBuffer);
    this.bind(this.blur, "inputTex", 0, this.emission);
    g.uniform2f(g.getUniformLocation(this.blur, "stepSize"), 1 / this.width, 0);
    g.uniform1i(g.getUniformLocation(this.blur, "thresholdPass"), 1);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindFramebuffer(g.FRAMEBUFFER, this.vBuffer);
    this.bind(this.blur, "inputTex", 0, this.horizontal);
    g.uniform2f(
      g.getUniformLocation(this.blur, "stepSize"),
      0,
      1 / this.height,
    );
    g.uniform1i(g.getUniformLocation(this.blur, "thresholdPass"), 0);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.useProgram(this.composite);
    this.bind(this.composite, "baseTex", 0, this.base);
    this.bind(this.composite, "emissionTex", 1, this.emission);
    this.bind(this.composite, "bloomTex", 2, this.bloom);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }
  // Read pre-composite HDR output for conformance tests; coordinates are bottom-origin.
  readBase(x: number, y: number) {
    const g = this.gl,
      result = new Float32Array(4);
    g.bindFramebuffer(g.FRAMEBUFFER, this.keyBuffer);
    g.readBuffer(g.COLOR_ATTACHMENT0);
    g.readPixels(x, y, 1, 1, g.RGBA, g.FLOAT, result);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    return Array.from(result);
  }
  dispose() {
    const g = this.gl;
    this.programs.forEach((p) => g.deleteProgram(p));
    this.textures.forEach((t) => g.deleteTexture(t));
    this.buffers.forEach((b) => g.deleteFramebuffer(b));
    g.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
