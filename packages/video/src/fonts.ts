import { loadFont } from "@remotion/fonts";
import { cancelRender } from "remotion";
const fonts = [
  {
    family: "Harmony Inter",
    url: new URL("../fonts/Inter.woff2", import.meta.url).href,
    weight: "600",
  },
  {
    family: "Harmony Serif",
    url: new URL("../fonts/SourceSerif4.woff2", import.meta.url).href,
    weight: "400 700",
  },
  {
    family: "Harmony Display",
    url: new URL("../fonts/CormorantGaramond.woff2", import.meta.url).href,
    weight: "500",
  },
  {
    family: "Harmony Mono",
    url: new URL("../fonts/JetBrainsMono.woff2", import.meta.url).href,
    weight: "400",
  },
  {
    family: "Harmony Sans Chinese",
    url: new URL("../fonts/MiSans-Medium.woff2", import.meta.url).href,
    weight: "500",
  },
  {
    family: "Harmony Chinese",
    url: new URL("../fonts/SourceHanSerifSC.woff2", import.meta.url).href,
    weight: "500",
  },
];
for (const font of fonts) loadFont(font).catch(cancelRender);
