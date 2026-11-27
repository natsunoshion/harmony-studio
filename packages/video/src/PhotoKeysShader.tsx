import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Img, delayRender, continueRender, cancelRender } from "remotion";
import rawAnchors from "../assets/visiano/anchors.json";
import photoTransform from "../assets/visiano/photo-transform.json";
import { phase, mixColor } from "./motion";
import { KeylightRenderer } from "./KeylightRenderer";
export const photoKeyX = (midi: number) =>
  (rawAnchors.find((a) => a.midi + 12 === midi)?.center ?? 0.5) * 1100;
const source = new URL("../assets/visiano/keyboard-source.png", import.meta.url)
  .href;
const mask = new URL("../assets/visiano/keymask.png", import.meta.url).href;
export function PhotoKeysShader({
  notes,
  old,
  age,
  color,
  oldColor,
}: {
  notes: number[];
  old: number[];
  age: number;
  color: string;
  oldColor: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    renderer = useRef<KeylightRenderer | null>(null);
  const [ready, setReady] = useState(false),
    [handle] = useState(() =>
      delayRender("Loading calibrated keylight texture"),
    );
  const released = useRef(false);
  useEffect(() => {
    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      try {
        renderer.current = new KeylightRenderer(canvas.current!, image);
        setReady(true);
      } catch (e) {
        cancelRender(e instanceof Error ? e : new Error(String(e)));
      }
    };
    image.onerror = () => {
      if (alive) cancelRender(new Error("Cannot load keylight mask"));
    };
    image.src = mask;
    return () => {
      alive = false;
      renderer.current?.dispose();
      renderer.current = null;
      if (!released.current) {
        continueRender(handle);
        released.current = true;
      }
    };
  }, [handle]);
  useLayoutEffect(() => {
    if (!ready || !renderer.current) return;
    try {
      const states = [...new Set([...notes, ...old])].map((midi) => {
        const current = notes.includes(midi),
          was = old.includes(midi);
        const envelope =
          current && was ? 1 : current ? phase(age, 9) : 1 - phase(age, 19);
        const tint = current
          ? mixColor(oldColor, color, phase(age, 18))
          : oldColor;
        return {
          midi,
          envelope,
          rate: envelope * 0.15 - 0.075,
          color: [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16) / 255),
        };
      });
      renderer.current.render(states);
      if (!released.current) {
        continueRender(handle);
        released.current = true;
      }
    } catch (e) {
      cancelRender(e instanceof Error ? e : new Error(String(e)));
    }
  }, [ready, notes, old, age, color, oldColor, handle]);
  return (
    <div
      data-piano-style="photo"
      data-key-lighting="shader"
      data-keylight-ready={ready}
      style={{ position: "absolute", inset: 0 }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          borderRadius: 3,
          boxShadow: "0 14px 30px #0008,0 1px 0 #ffffff18",
        }}
      >
        <Img
          src={source}
          style={{
            position: "absolute",
            maxWidth: "none",
            width: 1481,
            height: 1080,
            left: 0,
            top: 0,
            transformOrigin: "0 0",
            transform: `matrix3d(${photoTransform.join(",")})`,
          }}
        />
        <canvas
          ref={canvas}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
          }}
        />
      </div>
      {notes.length > 0 && (
        <span
          style={{
            position: "absolute",
            top: 156,
            left: photoKeyX(notes[0]),
            transform: "translateX(-50%)",
            fontSize: 14,
            color: "#EDEEF280",
          }}
        >
          Bass
        </span>
      )}
    </div>
  );
}
