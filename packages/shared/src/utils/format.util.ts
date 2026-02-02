/**
 * FormatUtil - Common formatting utilities for consistent data display across all services
 */
export class FormatUtil {
  /**
   * Format a number as currency
   * @param amount - The amount to format
   * @param currency - Currency code (default: USD)
   * @param locale - Locale for formatting (default: en-US)
   * @returns Formatted currency string
   */
  static currency(
    amount: number,
    currency: string = 'USD',
    locale: string = 'en-US'
  ): string {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
      }).format(amount);
    } catch (error) {
      // Fallback for invalid currency codes
      return `${currency} ${amount.toFixed(2)}`;
    }
  }

  /**
   * Format a number as percentage
   * @param value - The value to format (e.g., 0.156 for 15.6%)
   * @param decimals - Number of decimal places (default: 2)
   * @param showSign - Always show + or - sign (default: true)
   * @returns Formatted percentage string
   */
  static percent(value: number, decimals: number = 2, showSign: boolean = true): string {
    const formatted = `${value.toFixed(decimals)}%`;
    if (showSign && value > 0) return `+${formatted}`;
    return formatted;
  }

  /**
   * Format a number with thousand separators
   * @param value - The number to format
   * @param decimals - Number of decimal places (default: 2)
   * @param locale - Locale for formatting (default: en-US)
   * @returns Formatted number string
   */
  static number(value: number, decimals: number = 2, locale: string = 'en-US'): string {
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }

  /**
   * Format a date as a readable string
   * @param date - Date to format
   * @param locale - Locale for formatting (default: en-US)
   * @returns Formatted date string
   */
  static date(date: Date, locale: string = 'en-US'): string {
    // Handle invalid dates
    if (isNaN(date.getTime())) {
      return 'Invalid Date';
    }
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  }

  /**
   * Format a date with time
   * @param date - Date to format
   * @param locale - Locale for formatting (default: en-US)
   * @returns Formatted date-time string
   */
  static dateTime(date: Date, locale: string = 'en-US'): string {
    // Handle invalid dates
    if (isNaN(date.getTime())) {
      return 'Invalid Date';
    }
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  /**
   * Format a number with abbreviation (K, M, B, T)
   * @param value - Number to format
   * @param decimals - Decimal places (default: 2)
   * @returns Abbreviated number string (e.g., "1.5M")
   */
  static abbreviate(value: number, decimals: number = 2): string {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';

    if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(decimals)}T`;
    if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(decimals)}B`;
    if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(decimals)}M`;
    if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(decimals)}K`;

    return value.toFixed(decimals);
  }

  /**
   * Format a duration in milliseconds to human readable
   * @param ms - Duration in milliseconds
   * @returns Formatted duration string (e.g., "1h 23m 45s")
   */
  static duration(ms: number): string {
    // Handle negative durations
    if (ms < 0) {
      return '0s';
    }

    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    const parts: string[] = [];

    if (days > 0) parts.push(`${days}d`);
    if (hours % 24 > 0) parts.push(`${hours % 24}h`);
    if (minutes % 60 > 0) parts.push(`${minutes % 60}m`);
    if (seconds % 60 > 0 || parts.length === 0) parts.push(`${seconds % 60}s`);

    return parts.join(' ');
  }

  /**
   * Truncate text to max length with ellipsis
   * @param text - Text to truncate
   * @param maxLength - Maximum length
   * @returns Truncated text
   */
  static truncate(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + '...';
  }

  /**
   * Format file size in bytes to human readable
   * @param bytes - Size in bytes
   * @returns Formatted size string (e.g., "1.5 MB")
   */
  static fileSize(bytes: number): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = bytes;
    let unitIndex = 0;

    while (size >= 1024 && unitIndex < units.length - 1) {
      size /= 1024;
      unitIndex++;
    }

    return `${size.toFixed(unitIndex === 0 ? 0 : 2)} ${units[unitIndex]}`;
  }
}
