'use strict';

class Vector3D {
    constructor(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
    }

    add(other) {
        return new Vector3D(this.x + other.x, this.y + other.y, this.z + other.z);
    }

    subtract(other) {
        return new Vector3D(this.x - other.x, this.y - other.y, this.z - other.z);
    }

    scale(factor) {
        return new Vector3D(this.x * factor, this.y * factor, this.z * factor);
    }

    magnitude() {
        return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z);
    }

    magnitudeSquared() {
        return this.x * this.x + this.y * this.y + this.z * this.z;
    }

    normalize() {
        const m = this.magnitude();
        return m === 0 ? Vector3D.ZERO : new Vector3D(this.x / m, this.y / m, this.z / m);
    }

    dot(other) {
        return this.x * other.x + this.y * other.y + this.z * other.z;
    }

    cross(other) {
        return new Vector3D(
            this.y * other.z - this.z * other.y,
            this.z * other.x - this.x * other.z,
            this.x * other.y - this.y * other.x);
    }

    /**
     * A vector perpendicular to this one within the XZ (horizontal) plane — used to build a
     * circular-orbit tangent direction before any inclination is applied via rotateAroundX.
     */
    perpendicularXZ() {
        return new Vector3D(-this.z, 0, this.x);
    }

    /** Rotates this vector around the X axis — used to tilt an orbit out of the XZ plane. */
    rotateAroundX(angleRad) {
        const cos = Math.cos(angleRad);
        const sin = Math.sin(angleRad);
        return new Vector3D(this.x, this.y * cos - this.z * sin, this.y * sin + this.z * cos);
    }
}

Vector3D.ZERO = new Vector3D(0, 0, 0);
