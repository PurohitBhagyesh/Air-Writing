import type {
  ContainerDimensions,
  NormalizedLandmark,
  Point,
  VideoDimensions,
} from './types';

export type ObjectFitMode = 'cover' | 'contain';

export interface MappingOptions {
  mirror?: boolean;
  fit?: ObjectFitMode;
}

/**
 * Maps a MediaPipe normalized landmark (0..1 in raw video space) into normalized
 * container coordinates (0..1 in overlaid canvas space), accounting for horizontal
 * mirroring and CSS object-fit cover/contain scaling and cropping.
 */
export function mapVideoLandmarkToCanvas(
  landmark: NormalizedLandmark,
  video: VideoDimensions,
  container: ContainerDimensions,
  options: MappingOptions = {}
): Point {
  const mirror = options.mirror ?? true;
  const fit = options.fit ?? 'cover';

  const rawX = mirror ? 1 - landmark.x : landmark.x;
  const rawY = landmark.y;

  if (
    video.width <= 0 ||
    video.height <= 0 ||
    container.width <= 0 ||
    container.height <= 0
  ) {
    return { x: rawX, y: rawY };
  }

  const scaleX = container.width / video.width;
  const scaleY = container.height / video.height;
  const scale = fit === 'cover' ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);

  const renderedWidth = video.width * scale;
  const renderedHeight = video.height * scale;

  const cropOffsetX = (renderedWidth - container.width) / 2;
  const cropOffsetY = (renderedHeight - container.height) / 2;

  const pixelX = rawX * renderedWidth - cropOffsetX;
  const pixelY = rawY * renderedHeight - cropOffsetY;

  return {
    x: pixelX / container.width,
    y: pixelY / container.height,
  };
}

export function isPointInsideCanvas(point: Point, margin = 0.02): boolean {
  return (
    point.x >= -margin &&
    point.x <= 1 + margin &&
    point.y >= -margin &&
    point.y <= 1 + margin
  );
}
