import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatMessageTime,
  formatDateDivider,
  formatMembersCount,
  getMessageDateKey,
} from '../../src/utils/formatters';

describe('Formatters', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats yesterday correctly even on the 1st day of the month', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 1, 12, 0, 0)); // Nov 1, 2026

    const oct31 = new Date(2026, 9, 31, 18, 5, 0).toISOString();
    expect(formatMessageTime(oct31)).toBe('Вчера 18:05');
    expect(formatDateDivider(oct31)).toBe('Вчера');
  });

  it('formats Russian member count pluralization accurately', () => {
    expect(formatMembersCount(1)).toBe('1 участник');
    expect(formatMembersCount(2)).toBe('2 участника');
    expect(formatMembersCount(4)).toBe('4 участника');
    expect(formatMembersCount(5)).toBe('5 участников');
    expect(formatMembersCount(11)).toBe('11 участников');
    expect(formatMembersCount(21)).toBe('21 участник');
    expect(formatMembersCount(22)).toBe('22 участника');
  });

  it('produces distinct date keys for different days', () => {
    const day1 = new Date(2026, 10, 26, 23, 50, 0).toISOString();
    const day2 = new Date(2026, 10, 27, 0, 10, 0).toISOString();
    expect(getMessageDateKey(day1)).not.toBe(getMessageDateKey(day2));
  });
});
