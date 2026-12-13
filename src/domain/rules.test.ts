import { describe, expect, it } from 'vitest';
import { DAY } from './fmt';
import {
  fineForDays, isValidPin, isValidPuk, overdueDays, settleFine, validateFinePayment, validateTopUp,
} from './rules';

describe('LibraryRules', () => {
  it('PIN 4–6 số, PUK đúng 8 số', () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
    expect(isValidPuk('12345678')).toBe(true);
    expect(isValidPuk('1234567')).toBe(false);
  });

  it('quá hạn làm tròn lên theo ngày (6 ngày 10 giờ → 7 ngày → 14.000đ)', () => {
    const due = 0;
    const ret = 6 * DAY + 10 * 3600_000;
    expect(overdueDays(due, ret)).toBe(7);
    expect(fineForDays(7)).toBe(14_000);
    expect(overdueDays(due, due)).toBe(0);
    expect(overdueDays(due, -5)).toBe(0);
  });

  it('phạt trừ số dư trước, phần còn lại ghi nợ', () => {
    expect(settleFine(14_000, 40_000)).toEqual([14_000, 0]);
    expect(settleFine(14_000, 5_000)).toEqual([5_000, 9_000]);
    expect(settleFine(14_000, 0)).toEqual([0, 14_000]);
  });

  it('nạp tiền: ≥10.000, bội 1.000, ≤5.000.000 sau nạp', () => {
    expect(validateTopUp(0, 0)).toMatch(/lớn hơn 0/);
    expect(validateTopUp(0, 5_000)).toMatch(/tối thiểu/);
    expect(validateTopUp(0, 10_500)).toMatch(/bội số/);
    expect(validateTopUp(4_990_000, 20_000)).toMatch(/Vượt số dư tối đa/);
    expect(validateTopUp(0, 10_000)).toBeNull();
  });

  it('thanh toán phạt: không vượt nợ, không vượt số dư', () => {
    expect(validateFinePayment(100_000, 0, 1_000)).toMatch(/không có nợ/);
    expect(validateFinePayment(100_000, 4_000, 5_000)).toMatch(/vượt số nợ/);
    expect(validateFinePayment(1_000, 4_000, 2_000)).toMatch(/Số dư không đủ/);
    expect(validateFinePayment(10_000, 4_000, 4_000)).toBeNull();
  });
});
