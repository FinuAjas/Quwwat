/**
 * What a camera sees, as one matrix (scene -> picture). Trees, plants and grass choose with it what is in view. A page can
 * narrow it to a part of the picture with `camera.userData.part`, for example to the windows of a room (goodhope/outlook.js).
 */
export function viewMatrix(camera, out) {
  camera.updateMatrixWorld(); return camera.userData.part ? out.copy(camera.userData.part) : out.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
}
