// A sphere remains inside the frustum at every yaw, unlike front-view width.
export function mascotFrame(size, aspect, verticalFov = 28) {
  const height = size.y || 1;
  const radius = Math.hypot(size.x / (2 * height), .5, size.z / (2 * height)) + .18;
  const vertical = verticalFov * Math.PI / 360;
  const horizontal = Math.atan(Math.tan(vertical) * Math.max(.1, aspect));
  return {targetY:.5, distance:radius / Math.sin(Math.min(vertical, horizontal))};
}
