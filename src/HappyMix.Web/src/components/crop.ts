export interface Placement {
  /** 1 fills the frame. */
  zoom: number;
  /** Which part shows, 0 (left, top) to 1 (right, bottom). */
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** What is saved: a group's square picture and wide background, and the picture on a mini profile. */
export const frames = {
  image: { width: 640, height: 640 },
  background: { width: 1500, height: 500 },
  card: { width: 960, height: 320 },
};

const size = (picture: Size, frame: Size, zoom: number) => {
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height) * zoom;
  return { width: picture.width * scale, height: picture.height * scale };
};

/** Where the picture is drawn so that it always covers the frame. */
export function place(picture: Size, frame: Size, { zoom, x, y }: Placement) {
  const { width, height } = size(picture, frame, zoom);
  return { left: (frame.width - width) * x, top: (frame.height - height) * y, width, height };
}

/** Moves the picture by a part of the frame's pixels. */
export function move(picture: Size, frame: Size, at: Placement, dx: number, dy: number): Placement {
  const { width, height } = size(picture, frame, at.zoom);
  const along = (now: number, by: number, spare: number) =>
    spare < 1 ? now : Math.min(1, Math.max(0, now - by / spare));
  return { ...at, x: along(at.x, dx, width - frame.width), y: along(at.y, dy, height - frame.height) };
}
