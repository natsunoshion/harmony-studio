import { test, expect } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
const reference = JSON.parse(
  readFileSync(
    new URL(
      "../packages/video/src/fixtures/keylight-metal.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  black: boolean;
  x: number;
  y: number;
  base: number[];
  emission: number[];
}[];
test("WebGL translation agrees with original Metal HDR pixels", async ({
  page,
}, info) => {
  await page.goto("/");
  const result = await page.evaluate(async (samples) => {
    const path =
      "/@fs/Users/lollikit/Documents/Workspace/Code/harmony-studio/packages/video/src/keylight.ts";
    const { fullscreenVertex, keylightFragment, perceptualHue, hsvRGB } =
      await import(path);
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const g = canvas.getContext("webgl2")!;
    if (!g || !g.getExtension("EXT_color_buffer_float"))
      throw new Error("Missing float WebGL2");
    const compile = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS))
        throw new Error(g.getShaderInfoLog(s)!);
      return s;
    };
    const p = g.createProgram()!,
      v = compile(g.VERTEX_SHADER, fullscreenVertex),
      f = compile(g.FRAGMENT_SHADER, keylightFragment);
    g.attachShader(p, v);
    g.attachShader(p, f);
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS))
      throw new Error(g.getProgramInfoLog(p)!);
    g.useProgram(p);
    const textures: WebGLTexture[] = [];
    const tex = (mask: boolean) => {
      const t = g.createTexture()!;
      textures.push(t);
      g.bindTexture(g.TEXTURE_2D, t);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      if (!mask)
        g.texImage2D(
          g.TEXTURE_2D,
          0,
          g.RGBA32F,
          16,
          16,
          0,
          g.RGBA,
          g.FLOAT,
          null,
        );
      return t;
    };
    const framebuffer = g.createFramebuffer();
    g.bindFramebuffer(g.FRAMEBUFFER, framebuffer);
    [0, 1].forEach((i) =>
      g.framebufferTexture2D(
        g.FRAMEBUFFER,
        g.COLOR_ATTACHMENT0 + i,
        g.TEXTURE_2D,
        tex(false),
        0,
      ),
    );
    g.drawBuffers([g.COLOR_ATTACHMENT0, g.COLOR_ATTACHMENT1]);
    if (g.checkFramebufferStatus(g.FRAMEBUFFER) !== g.FRAMEBUFFER_COMPLETE)
      throw new Error("Framebuffer unavailable");
    const mask = tex(true);
    g.uniform1i(g.getUniformLocation(p, "maskLabels"), 0);
    g.uniform1i(g.getUniformLocation(p, "maskCoverage"), 0);
    const ranges = new Float32Array(256),
      colors = new Float32Array(384);
    for (let i = 0; i < 128; i++) {
      ranges[i * 2 + 1] = 1;
      colors.set(hsvRGB(perceptualHue(1 / 3), 1, 1), i * 3);
    }
    g.uniform2fv(g.getUniformLocation(p, "ranges[0]"), ranges);
    g.uniform3fv(g.getUniformLocation(p, "colors[0]"), colors);
    g.uniform1fv(
      g.getUniformLocation(p, "rates[0]"),
      new Float32Array(128).fill(0.075),
    );
    g.uniform1fv(
      g.getUniformLocation(p, "envelopes[0]"),
      new Float32Array(128).fill(1),
    );
    g.uniform4f(g.getUniformLocation(p, "settings"), 1.5, 1, 0.4, 0.5);
    g.uniform1f(g.getUniformLocation(p, "activation"), 0);
    g.viewport(0, 0, 16, 16);
    let maxError = 0;
    for (const black of [false, true]) {
      g.bindTexture(g.TEXTURE_2D, mask);
      g.texImage2D(
        g.TEXTURE_2D,
        0,
        g.RGBA,
        1,
        1,
        0,
        g.RGBA,
        g.UNSIGNED_BYTE,
        new Uint8Array(black ? [0, 20, 255, 255] : [18, 0, 0, 255]),
      );
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.readBuffer(g.COLOR_ATTACHMENT0);
      for (const s of samples.filter((s) => s.black === black)) {
        const value = new Float32Array(4);
        g.readPixels(
          Math.floor(s.x * 16),
          Math.floor(s.y * 16),
          1,
          1,
          g.RGBA,
          g.FLOAT,
          value,
        );
        for (let c = 0; c < 4; c++)
          maxError = Math.max(maxError, Math.abs(value[c] - s.base[c]));
        g.readBuffer(g.COLOR_ATTACHMENT1);
        g.readPixels(
          Math.floor(s.x * 16),
          Math.floor(s.y * 16),
          1,
          1,
          g.RGBA,
          g.FLOAT,
          value,
        );
        for (let c = 0; c < 4; c++)
          maxError = Math.max(maxError, Math.abs(value[c] - s.emission[c]));
        g.readBuffer(g.COLOR_ATTACHMENT0);
      }
    }
    const error = g.getError();
    textures.forEach((t) => g.deleteTexture(t));
    g.deleteFramebuffer(framebuffer);
    g.deleteShader(v);
    g.deleteShader(f);
    g.deleteProgram(p);
    g.getExtension("WEBGL_lose_context")?.loseContext();
    return { samples: samples.length, maxError, glError: error };
  }, reference);
  await info.attach("Metal-WebGL-conformance", {
    body: JSON.stringify(result, null, 2),
    contentType: "application/json",
  });
  writeFileSync(
    `docs/experiments/visiano-inspection/conformance-${info.project.name}.json`,
    JSON.stringify(result, null, 2),
  );
  expect(result.glError).toBe(0);
  expect(result.maxError).toBeLessThan(0.00002);
});
