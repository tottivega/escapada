/**
 * Variable-length integers: small numbers take one byte, bigger ones take more. Neighbouring roads
 * have similar numbers, so storing differences this way makes the map several times smaller.
 */
export class ByteWriter {
  private bytes = new Uint8Array(1 << 16)
  private length = 0

  uint(value: number) {
    if (this.length + 8 > this.bytes.length) {
      const bigger = new Uint8Array(this.bytes.length * 2)
      bigger.set(this.bytes)
      this.bytes = bigger
    }
    while (value > 127) {
      this.bytes[this.length++] = (value & 127) | 128
      value = Math.floor(value / 128)
    }
    this.bytes[this.length++] = value
  }

  /** Signed, with the sign in the lowest bit so that small negatives stay small. */
  int(value: number) {
    this.uint(value < 0 ? -value * 2 - 1 : value * 2)
  }

  done(): Uint8Array {
    return this.bytes.slice(0, this.length)
  }
}

export class ByteReader {
  private at = 0
  private bytes: Uint8Array

  constructor(bytes: Uint8Array) {
    this.bytes = bytes
  }

  uint(): number {
    let value = 0
    let scale = 1
    for (;;) {
      const byte = this.bytes[this.at++]
      value += (byte & 127) * scale
      if (byte < 128) return value
      scale *= 128
    }
  }

  int(): number {
    const value = this.uint()
    return value % 2 ? -(value + 1) / 2 : value / 2
  }
}
