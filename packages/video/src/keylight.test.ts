import { describe, it, expect } from "vitest";
import reference from "./fixtures/keylight-metal.json";
import { keylightProfile, perceptualHue, hsvRGB } from "./keylight";
describe("keylight against original Visiano Metal execution", () => {
  it("matches all 50 black/white HDR reference pixels", () => {
    for (const sample of reference) {
      const { fall, shade } = keylightProfile(sample.x, sample.y, sample.black);
      const gain = fall * (sample.black ? 1.1 : 0.9) * 1.5;
      expect(shade * gain).toBeCloseTo(sample.base[1], 5);
      expect(gain).toBeCloseTo(sample.base[3], 5);
      expect(sample.base[0]).toBeCloseTo(
        hsvRGB(perceptualHue(1 / 3), 1, 1)[0] * shade * gain,
        5,
      );
      expect(sample.base[2]).toBeCloseTo(0, 5);
      expect(sample.emission[1]).toBeCloseTo((shade * gain * 0.4) / 1.5, 5);
      expect(sample.emission[3]).toBeCloseTo((gain * 0.4) / 1.5, 5);
    }
  });
  it("keeps the recess symmetric across the key width and disables it at zero intensity", () => {
    for (const black of [false, true])
      for (const x of [0.02, 0.12, 0.3, 0.5]) {
        expect(keylightProfile(x, 0.6, black).shade).toBeCloseTo(
          keylightProfile(1 - x, 0.6, black).shade,
          12,
        );
        expect(keylightProfile(x, 0.6, black, 1, 0).shade).toBe(1);
      }
  });
});
