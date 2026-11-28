import React from "react";
import { Composition, Folder, Still } from "remotion";
import { projectSchema, energySchema } from "@harmony/core";
import { HarmonyVideo, type VideoProps } from "./HarmonyVideo";
import { CoverStill, coverSize, type CoverProps } from "./CoverStill";
import { videoTimeline } from "./timing";
import { demoProject } from "./demo";
export function VideoRoot() {
  return (
    <>
      <Composition
        id="Harmony-Midnight"
        component={HarmonyVideo}
        width={1920}
        height={1080}
        fps={60}
        durationInFrames={1920}
        defaultProps={{ project: demoProject, energy: null } as VideoProps}
        calculateMetadata={({ props }) => {
          const project = projectSchema.parse(props.project);
          const tl = videoTimeline(project);
          return {
            fps: project.videoSettings.fps,
            durationInFrames: Math.max(
              1,
              Math.ceil(tl.totalSec * project.videoSettings.fps),
            ),
            width: project.videoSettings.resolution === "4K" ? 3840 : 1920,
            height: project.videoSettings.resolution === "4K" ? 2160 : 1080,
            props: {
              ...props,
              project,
              energy: props.energy ? energySchema.parse(props.energy) : null,
            },
          };
        }}
      />
      <Still
        id="Harmony-Cover"
        component={CoverStill}
        width={1920}
        height={1080}
        defaultProps={{ project: demoProject } as CoverProps}
        calculateMetadata={({ props }) => {
          const project = projectSchema.parse(props.project);
          const { width, height } = coverSize(project.videoSettings.cover.size);
          return { width, height, props: { project } };
        }}
      />
      <Folder name="Elements">
        {(["chord", "piano", "circle", "timeline", "background"] as const).map(
          (focus) => (
            <Composition
              key={focus}
              id={"Element-" + focus}
              component={HarmonyVideo}
              width={1920}
              height={1080}
              fps={60}
              durationInFrames={1920}
              defaultProps={{ project: demoProject, focus }}
            />
          ),
        )}
      </Folder>
    </>
  );
}
