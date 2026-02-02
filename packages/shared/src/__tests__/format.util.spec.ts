import { describe, test, expect } from '@jest/globals';
import { FormatUtil } from '../utils/format.util';

describe('FormatUtil', () => {
  describe('currency()', () => {
    test('should format USD currency correctly', () => {
      expect(FormatUtil.currency(1234.56)).toBe('$1,234.56');
      expect(FormatUtil.currency(0)).toBe('$0.00');
      expect(FormatUtil.currency(-500)).toBe('-$500.00');
    });

    test('should format different currencies', () => {
      expect(FormatUtil.currency(1234.56, 'EUR')).toContain('€');
      expect(FormatUtil.currency(1234.56, 'GBP')).toContain('£');
      expect(FormatUtil.currency(1234.56, 'JPY')).toContain('¥');
    });

    test('should handle large numbers', () => {
      expect(FormatUtil.currency(1000000)).toBe('$1,000,000.00');
      expect(FormatUtil.currency(999999999.99)).toBe('$999,999,999.99');
    });

    test('should handle decimals correctly', () => {
      expect(FormatUtil.currency(99.9)).toBe('$99.90');
      expect(FormatUtil.currency(100.005)).toBe('$100.01'); // Rounds up
    });
  });

  describe('percent()', () => {
    test('should format percentages with sign', () => {
      expect(FormatUtil.percent(15.5)).toBe('+15.50%');
      expect(FormatUtil.percent(-5.25)).toBe('-5.25%');
      expect(FormatUtil.percent(0)).toBe('0.00%');
    });

    test('should handle different decimal places', () => {
      expect(FormatUtil.percent(15.567, 3)).toBe('+15.567%');
      expect(FormatUtil.percent(15.5, 1)).toBe('+15.5%');
      expect(FormatUtil.percent(15, 0)).toBe('+15%');
    });

    test('should format without sign when showSign is false', () => {
      expect(FormatUtil.percent(15.5, 2, false)).toBe('15.50%');
      expect(FormatUtil.percent(-5.25, 2, false)).toBe('-5.25%');
    });

    test('should handle edge cases', () => {
      expect(FormatUtil.percent(100)).toBe('+100.00%');
      expect(FormatUtil.percent(0.01)).toBe('+0.01%');
    });
  });

  describe('number()', () => {
    test('should format numbers with thousand separators', () => {
      expect(FormatUtil.number(1234.56)).toBe('1,234.56');
      expect(FormatUtil.number(1000000)).toBe('1,000,000.00');
      expect(FormatUtil.number(999999999)).toBe('999,999,999.00');
    });

    test('should handle different decimal places', () => {
      expect(FormatUtil.number(1234.567, 3)).toBe('1,234.567');
      expect(FormatUtil.number(1234.5, 1)).toBe('1,234.5');
      expect(FormatUtil.number(1234, 0)).toBe('1,234');
    });

    test('should handle negative numbers', () => {
      expect(FormatUtil.number(-1234.56)).toBe('-1,234.56');
    });

    test('should handle zero', () => {
      expect(FormatUtil.number(0)).toBe('0.00');
    });
  });

  describe('date()', () => {
    test('should format dates correctly', () => {
      const date = new Date('2025-02-02');
      const formatted = FormatUtil.date(date);
      expect(formatted).toContain('2025');
      expect(formatted).toContain('Feb');
    });

    test('should handle different date formats', () => {
      const date = new Date('2025-01-15T10:30:00Z');
      const formatted = FormatUtil.date(date);
      expect(formatted).toBeDefined();
      expect(typeof formatted).toBe('string');
    });
  });

  describe('dateTime()', () => {
    test('should format date and time', () => {
      const date = new Date('2025-02-02T14:30:00Z');
      const formatted = FormatUtil.dateTime(date);
      expect(formatted).toContain('2025');
      expect(typeof formatted).toBe('string');
    });
  });

  describe('abbreviate()', () => {
    test('should abbreviate thousands', () => {
      expect(FormatUtil.abbreviate(1500)).toBe('1.50K');
      expect(FormatUtil.abbreviate(999)).toBe('999.00');
      expect(FormatUtil.abbreviate(1000)).toBe('1.00K');
    });

    test('should abbreviate millions', () => {
      expect(FormatUtil.abbreviate(1500000)).toBe('1.50M');
      expect(FormatUtil.abbreviate(1000000)).toBe('1.00M');
      // 999999 / 1000 = 999.999K, which rounds to 1000.00K
      expect(FormatUtil.abbreviate(999999)).toBe('1000.00K');
    });

    test('should abbreviate billions', () => {
      expect(FormatUtil.abbreviate(1500000000)).toBe('1.50B');
      expect(FormatUtil.abbreviate(1000000000)).toBe('1.00B');
    });

    test('should abbreviate trillions', () => {
      expect(FormatUtil.abbreviate(1500000000000)).toBe('1.50T');
      expect(FormatUtil.abbreviate(1000000000000)).toBe('1.00T');
    });

    test('should handle negative numbers', () => {
      expect(FormatUtil.abbreviate(-1500)).toBe('-1.50K');
      expect(FormatUtil.abbreviate(-1500000)).toBe('-1.50M');
    });

    test('should handle different decimal places', () => {
      expect(FormatUtil.abbreviate(1555, 0)).toBe('2K');
      expect(FormatUtil.abbreviate(1555, 1)).toBe('1.6K');
      expect(FormatUtil.abbreviate(1555, 3)).toBe('1.555K');
    });
  });

  describe('duration()', () => {
    test('should format seconds', () => {
      expect(FormatUtil.duration(1000)).toBe('1s');
      expect(FormatUtil.duration(45000)).toBe('45s');
      expect(FormatUtil.duration(59000)).toBe('59s');
    });

    test('should format minutes and seconds', () => {
      expect(FormatUtil.duration(60000)).toBe('1m');
      expect(FormatUtil.duration(123456)).toBe('2m 3s');
      expect(FormatUtil.duration(3599000)).toBe('59m 59s');
    });

    test('should format hours, minutes, and seconds', () => {
      expect(FormatUtil.duration(3600000)).toBe('1h');
      expect(FormatUtil.duration(3661000)).toBe('1h 1m 1s');
      // 90061000 ms = 1 day + 1 hour + 1 minute + 1 second
      expect(FormatUtil.duration(90061000)).toBe('1d 1h 1m 1s');
    });

    test('should format days', () => {
      expect(FormatUtil.duration(86400000)).toBe('1d');
      expect(FormatUtil.duration(90061000)).toBe('1d 1h 1m 1s');
    });

    test('should handle very short durations', () => {
      expect(FormatUtil.duration(500)).toBe('0s');
      expect(FormatUtil.duration(0)).toBe('0s');
    });
  });

  describe('truncate()', () => {
    test('should truncate text longer than max length', () => {
      expect(FormatUtil.truncate('Hello World', 8)).toBe('Hello...');
      expect(FormatUtil.truncate('This is a long text', 10)).toBe('This is...');
    });

    test('should not truncate text shorter than max length', () => {
      expect(FormatUtil.truncate('Hi', 10)).toBe('Hi');
      expect(FormatUtil.truncate('Hello', 5)).toBe('Hello');
    });

    test('should handle exact length', () => {
      expect(FormatUtil.truncate('Hello', 5)).toBe('Hello');
      expect(FormatUtil.truncate('Hello World', 11)).toBe('Hello World');
    });

    test('should handle empty string', () => {
      expect(FormatUtil.truncate('', 10)).toBe('');
    });
  });

  describe('fileSize()', () => {
    test('should format bytes', () => {
      expect(FormatUtil.fileSize(0)).toBe('0 B');
      expect(FormatUtil.fileSize(512)).toBe('512 B');
      expect(FormatUtil.fileSize(1023)).toBe('1023 B');
    });

    test('should format kilobytes', () => {
      expect(FormatUtil.fileSize(1024)).toBe('1.00 KB');
      expect(FormatUtil.fileSize(1536)).toBe('1.50 KB');
      expect(FormatUtil.fileSize(10240)).toBe('10.00 KB');
    });

    test('should format megabytes', () => {
      expect(FormatUtil.fileSize(1048576)).toBe('1.00 MB');
      expect(FormatUtil.fileSize(5242880)).toBe('5.00 MB');
      expect(FormatUtil.fileSize(10485760)).toBe('10.00 MB');
    });

    test('should format gigabytes', () => {
      expect(FormatUtil.fileSize(1073741824)).toBe('1.00 GB');
      expect(FormatUtil.fileSize(5368709120)).toBe('5.00 GB');
    });

    test('should format terabytes', () => {
      expect(FormatUtil.fileSize(1099511627776)).toBe('1.00 TB');
    });

    test('should handle mixed sizes', () => {
      expect(FormatUtil.fileSize(1580000)).toBe('1.51 MB');
      expect(FormatUtil.fileSize(2500000)).toBe('2.38 MB');
    });
  });

  describe('edge cases and error handling', () => {
    test('should handle very large numbers in currency', () => {
      const huge = 999999999999999.99;
      const result = FormatUtil.currency(huge);
      expect(result).toBeDefined();
      expect(typeof result).toBe('string');
    });

    test('should handle very small numbers in percent', () => {
      expect(FormatUtil.percent(0.001, 4)).toBe('+0.0010%');
      expect(FormatUtil.percent(0.0001, 4)).toBe('+0.0001%');
    });

    test('should handle invalid date gracefully', () => {
      const invalidDate = new Date('invalid');
      const result = FormatUtil.date(invalidDate);
      expect(result).toBe('Invalid Date');
    });

    test('should handle negative duration', () => {
      expect(FormatUtil.duration(-1000)).toBe('0s');
    });
  });
});
