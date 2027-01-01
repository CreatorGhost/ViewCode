// Adapted from J3 Code (MIT): the expanded image grows out of the thumbnail that
// opened it and returns to it on close. Every animation here runs once.
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const OPEN_MS = 340;
const CLOSE_MS = 240;
const SLIDE_MS = 320;
const SLIDE_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const SLIDE_DISTANCE = 64;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function prefersReducedMotion(view: Window | null | undefined): boolean {
  return view?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? true;
}

/** The clicked thumbnail, or null when there is none or motion is reduced. */
export function thumbnailAt(target: EventTarget | null | undefined): HTMLImageElement | null {
  if (!(target instanceof Element)) return null;
  if (prefersReducedMotion(target.ownerDocument.defaultView)) return null;
  const host = target.closest('img, button, [role="button"]');
  return host instanceof HTMLImageElement ? host : (host?.querySelector("img") ?? null);
}

/**
 * Where the fitted image starts so that it covers the thumbnail exactly: moved and
 * scaled over it, and clipped to the part an `object-fit: cover` thumbnail shows.
 */
export function flightKeyframe(
  image: Box,
  thumbnail: Box,
  radius: number,
  /** The thumbnail's object-position: 0 shows the top or left, 0.5 the centre. */
  position = { x: 0.5, y: 0.5 },
) {
  const scale = Math.max(thumbnail.width / image.width, thumbnail.height / image.height);
  const cropX = image.width - thumbnail.width / scale;
  const cropY = image.height - thumbnail.height / scale;
  const [left, top] = [cropX * position.x, cropY * position.y];
  const x =
    thumbnail.x + thumbnail.width / 2 - (image.x + image.width / 2) - (left - cropX / 2) * scale;
  const y =
    thumbnail.y + thumbnail.height / 2 - (image.y + image.height / 2) - (top - cropY / 2) * scale;
  return {
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
    clipPath: `inset(${top}px ${cropX - left}px ${cropY - top}px ${left}px round ${radius / scale}px)`,
  };
}

function cornerRadius(thumbnail: HTMLElement): number {
  let element: HTMLElement | null = thumbnail;
  for (let depth = 0; element && depth < 4; depth += 1, element = element.parentElement) {
    const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius);
    if (radius > 0) return radius;
  }
  return 0;
}

function resolveKeyframe(image: HTMLElement, thumbnail: HTMLElement) {
  const view = image.ownerDocument.defaultView;
  // A thumbnail in another window (a thread pop-out) has coordinates of its own.
  if (!view || thumbnail.ownerDocument !== image.ownerDocument) return null;
  if (prefersReducedMotion(view)) return null;
  const from = image.getBoundingClientRect();
  const to = thumbnail.getBoundingClientRect();
  const offscreen = to.bottom <= 0 || to.top >= view.innerHeight;
  if (!thumbnail.isConnected || !from.width || !to.width || offscreen) return null;
  // The picture is drawn inside the thumbnail's border.
  const inner = {
    x: to.x + thumbnail.clientLeft,
    y: to.y + thumbnail.clientTop,
    width: thumbnail.clientWidth || to.width,
    height: thumbnail.clientHeight || to.height,
  };
  const [x = 0.5, y = 0.5] = getComputedStyle(thumbnail)
    .objectPosition.split(" ")
    .map((part) => (part.endsWith("%") ? Number.parseFloat(part) / 100 : 0.5));
  return flightKeyframe(from, inner, cornerRadius(thumbnail), { x, y });
}

function surroundings(image: HTMLElement) {
  const viewport = image.closest('[data-slot="dialog-viewport"]');
  return {
    chrome: [...(viewport?.querySelectorAll("[data-media-chrome]") ?? [])],
    backdrop: viewport?.parentElement?.querySelector('[data-slot="dialog-backdrop"]') ?? null,
  };
}

// Negative inset: the image's shadow reaches past its box.
const SETTLED = { transform: "none", clipPath: "inset(-64px -64px round 8px)" };

function flyImageIn(image: HTMLElement, thumbnail: HTMLElement): void {
  const start = resolveKeyframe(image, thumbnail);
  if (!start) return;
  image.animate([start, SETTLED], { duration: OPEN_MS, easing: EASE });
  for (const element of surroundings(image).chrome) {
    // A slow image's controls are already showing; fading them again would blink them.
    if (getComputedStyle(element).opacity === "1") continue;
    element.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 200,
      delay: 120,
      fill: "backwards",
    });
  }
}

function flyImageBack(image: HTMLElement, thumbnail: HTMLElement): boolean {
  const end = resolveKeyframe(image, thumbnail);
  if (!end) return false;
  const timing = { duration: CLOSE_MS, easing: EASE, fill: "forwards" } as const;
  image.animate([SETTLED, end], timing);
  const { chrome, backdrop } = surroundings(image);
  for (const element of chrome) element.animate([{ opacity: 0 }], { ...timing, duration: 80 });
  backdrop?.animate([{ opacity: 0 }], timing);
  return true;
}

/** The thumbnails of the same set, in order, so the image shown returns to its own. */
function siblingThumbnails(thumbnail: HTMLElement, count: number): HTMLElement[] {
  let scope: HTMLElement | null = thumbnail;
  for (let depth = 0; scope && depth < 8; depth += 1, scope = scope.parentElement) {
    const images = [...scope.querySelectorAll("img")];
    if (images.length === count) return images;
    if (images.length > count) break;
  }
  return [];
}

/**
 * One preview's flight. Without a thumbnail every method is a no-op and `leave`
 * closes at once, which is the preview's behaviour without this module.
 */
export function createImageFlight(thumbnail: HTMLElement | null, start: number, count: number) {
  const thumbnails = thumbnail ? siblingThumbnails(thumbnail, count) : [];
  let image: HTMLElement | null = null;
  let index = start;
  let direction: -1 | 1 = 1;
  let leaving = false;

  return {
    fromThumbnail: thumbnail !== null,
    isLeaving: () => leaving,
    /** Call once the image shown has its final size. */
    arrive(shown: HTMLElement) {
      if (!thumbnail || shown === image) return;
      const first = image === null;
      image = shown;
      if (first) {
        flyImageIn(shown, thumbnail);
        return;
      }
      if (prefersReducedMotion(shown.ownerDocument.defaultView)) return;
      shown.animate(
        [
          { transform: `translateX(${direction * SLIDE_DISTANCE}px)`, opacity: 0 },
          { opacity: 1, offset: 0.5 },
          {},
        ],
        { duration: SLIDE_MS, easing: SLIDE_EASE },
      );
    },
    /** Call just before another image of the set replaces the one shown. */
    depart(nextIndex: number, nextDirection: -1 | 1) {
      index = nextIndex;
      direction = nextDirection;
    },
    /** Closes at once when the image or its thumbnail is no longer on screen. */
    leave(onDone: () => void) {
      if (leaving) return;
      const target = index === start ? thumbnail : thumbnails[index];
      if (image) for (const animation of image.getAnimations()) animation.finish();
      if (!image?.isConnected || !target || !flyImageBack(image, target)) {
        onDone();
        return;
      }
      leaving = true;
      setTimeout(onDone, CLOSE_MS);
    },
  };
}
