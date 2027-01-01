import { describe, expect, it } from 'vitest';
import { isValidPin, normalizeCopyCode, validateAmount } from './rules';

describe('Kiểm tra nhập liệu', () => {
  it('PIN 4–6 chữ số', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
  });

  it('mã bản sao 16 ký tự hex, viết hoa', () => {
    expect(normalizeCopyCode(' 00000001000000ab ')).toBe('00000001000000AB');
    expect(normalizeCopyCode('0000000100')).toBeNull();
    expect(normalizeCopyCode('00000001000000XY')).toBeNull();
  });

  it('số tiền 1–5.000.000', () => {
    expect(validateAmount(0)).toMatch(/lớn hơn 0/);
    expect(validateAmount(1)).toBeNull();
    expect(validateAmount(5_000_000)).toBeNull();
    expect(validateAmount(5_000_001)).toMatch(/tối đa/);
  });
});
