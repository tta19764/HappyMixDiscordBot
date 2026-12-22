export interface Placement {
  /** 1 fills the frame. */
  zoom: number;
  /** Which part shows, 0 (left, top) to 1 (right, bottom). */
  x: number;
  y: number;
}

export const frame = { width: 1200, height: 600 };

const size = (picture: { width: number; height: number }, zoom: number) => {
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height) * zoom;
  return { width: picture.width * scale, height: picture.height * scale };
};

/** Where the picture is drawn so that it always covers the frame. */
export function place(picture: { width: number; height: number }, { zoom, x, y }: Placement) {
  const { width, height } = size(picture, zoom);
  return { left: (frame.width - width) * x, top: (frame.height - height) * y, width, height };
}

/** Moves the picture by a part of the frame's pixels. */
export function move(picture: { width: number; height: number }, at: Placement, dx: number, dy: number): Placement {
  const { width, height } = size(picture, at.zoom);
  const along = (now: number, by: number, spare: number) =>
    spare < 1 ? now : Math.min(1, Math.max(0, now - by / spare));
  return { ...at, x: along(at.x, dx, width - frame.width), y: along(at.y, dy, height - frame.height) };
}
