// The four corners in the order a point array gives them: clockwise from the
// top left.
export const CORNER_NAMES = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'];

export function isCorners(value) {
    const { topLeft, topRight, bottomLeft, bottomRight } = value;

    return !!topLeft && !!topRight && !!bottomLeft && !!bottomRight;
}

// What is wrong with the quad through four points, taken in order: 'crossed'
// when two of its edges cross, 'concave' when it folds in at one corner, and
// null when it is convex, clockwise or counter-clockwise.
//
// A convex quad turns the same way at every corner, so the cross products of
// consecutive edges all have one sign. Crossed edges give two of each sign, and
// a concave corner one against three. A zero is a straight angle, which a
// collapsed quad has and the plugin already draws as a box, so it counts as
// neither.
export function quadProblem(points) {
    let left = 0;
    let right = 0;
    for (let i = 0; i < 4; i++) {
        const a = points[i], b = points[(i + 1) % 4], c = points[(i + 2) % 4];
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (cross > 0) left++;
        else if (cross < 0) right++;
    }
    if (!left || !right) return null;
    return left === right ? 'crossed' : 'concave';
}

export function calculateRectangleCorners(topLeft, height, width) {
    const { x: left, y: top } = topLeft;
    const right = left + width;
    const bottom = top + height;

    const topRight = { x: right, y: top };
    const bottomRight = { x: right, y: bottom };
    const bottomLeft = { x: left, y: bottom };

    return { topLeft, topRight, bottomRight, bottomLeft };
}

export function areSomeCornersEqual(corners) {
    const { topLeft, topRight, bottomRight, bottomLeft } = corners;

    if (areCornersEqual(topLeft, topRight)) return true;

    const arr = [topLeft, topRight];
    if (arr.some(corner => areCornersEqual(corner, bottomRight))) return true;

    arr.push(bottomRight);

    return arr.some(corner => areCornersEqual(corner, bottomLeft));
}

export function areCornersEqual(corner, otherCorner) {
    return corner.x === otherCorner.x && corner.y === otherCorner.y;
}

export function getXCoordinates(corners) {
    const { topLeft, topRight, bottomRight, bottomLeft } = corners;
    return [topLeft.x, topRight.x, bottomRight.x, bottomLeft.x];
}

export function getYCoordinates(corners) {
    const { topLeft, topRight, bottomRight, bottomLeft } = corners;
    return [topLeft.y, topRight.y, bottomRight.y, bottomLeft.y];
}