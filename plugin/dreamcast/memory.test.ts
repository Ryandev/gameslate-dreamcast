import { describe, expect, it } from 'vitest';
import { memoryOf } from './memory.js';

const file = (name: string, origin: number, bytes: number[]) => ({ name, origin, data: Uint8Array.from(bytes) });

describe('memoryOf', () => {
    const mem = memoryOf([
        file('boot', 0x8c010000, [0x78, 0x56, 0x34, 0x12, 0xfe, 0xff, 0x00, 0x00, 0x80, 0x3f, 0x41, 0x42, 0]),
        file('module', 0x0c900000, [1, 2]),
    ]);

    it('reads little-endian values where each file is loaded', () => {
        expect(mem.u32(0x8c010000)).toBe(0x12345678);
        expect(mem.s16(0x8c010004)).toBe(-2);
        expect(mem.u16(0x8c010004)).toBe(0xfffe);
        expect(mem.f32(0x8c010006)).toBe(1);
        expect(mem.text(0x8c01000a)).toBe('AB');
        expect(mem.u8(0x8c900001)).toBe(2);
    });

    it('reads any mirror of an address: a pointer may be cached or not', () => {
        expect(mem.u8(0xac010000)).toBe(0x78);
        expect(mem.u8(0x8c900000)).toBe(1);
        expect(mem.holds(0x0c010000)).toBe(true);
        expect(mem.holds(0x8c900002)).toBe(false);
    });

    it('refuses a read no file holds, naming the address', () => {
        expect(() => mem.u32(0x8c900000)).toThrow(/0x8c900000|0xc900000/);
        expect(() => mem.u8(0x8c000000)).toThrow(/no loaded file holds/);
    });

    it('refuses text with no end', () => {
        expect(() => memoryOf([file('t', 0x8c000000, [0x41, 0x41, 0x41, 0x41])]).text(0x8c000000, 2)).toThrow(/no end/);
    });

    it('refuses files that overlap', () => {
        expect(() => memoryOf([file('a', 0x8c000000, [1, 2, 3, 4]), file('b', 0x0c000002, [5])])).toThrow(/overlap/);
    });
});
