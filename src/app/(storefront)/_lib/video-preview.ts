/**
 * Video source that makes the browser paint a still frame before playback.
 *
 * Without a poster, Safari (and Chrome when data-saving) shows an empty box for a
 * `preload="metadata"` video until it is played. Pointing the source just past the
 * start (`#t=0.1`) makes the browser load and show that frame as the thumbnail.
 */
export function firstFrameSrc(url: string): string {
  return url.includes("#") ? url : `${url}#t=0.1`;
}
