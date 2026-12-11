import { describe, expect, it } from "vitest";
import { firstFrameSrc } from "@storefront/_lib/video-preview";

describe("firstFrameSrc", () => {
  it("asks the browser to show a frame just after the start", () => {
    expect(firstFrameSrc("/videos/our-process.mp4")).toBe("/videos/our-process.mp4#t=0.1");
  });

  it("keeps a storage URL's query string intact", () => {
    const url = "https://firebasestorage.googleapis.com/v0/b/x/o/storyVideos%2Fa.mp4?alt=media&token=abc";
    expect(firstFrameSrc(url)).toBe(`${url}#t=0.1`);
  });

  it("leaves a URL that already has a fragment alone", () => {
    expect(firstFrameSrc("/videos/a.mp4#t=5")).toBe("/videos/a.mp4#t=5");
  });
});
