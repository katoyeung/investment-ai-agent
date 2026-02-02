import { describe, test, expect } from '@jest/globals';
import {
  ApiResponse,
  ApiError,
  ApiMeta,
  ApiPaginationMeta,
  PaginatedApiResponse,
  successResponse,
  errorResponse,
  paginatedResponse,
  ErrorCode,
} from '../dtos/api-response.dto';

describe('API Response DTOs', () => {
  describe('successResponse()', () => {
    test('should create a success response with data', () => {
      const data = { id: 1, name: 'Test' };
      const response = successResponse(data);

      expect(response.success).toBe(true);
      expect(response.data).toEqual(data);
      expect(response.error).toBeUndefined();
      expect(response.meta?.timestamp).toBeDefined();
    });

    test('should create a success response with custom metadata', () => {
      const data = { id: 1 };
      const customMeta = { requestId: 'test-123', version: '1.0' };
      const response = successResponse(data, customMeta);

      expect(response.success).toBe(true);
      expect(response.meta?.requestId).toBe('test-123');
      expect(response.meta?.version).toBe('1.0');
      expect(response.meta?.timestamp).toBeDefined();
    });

    test('should handle null data', () => {
      const response = successResponse(null);

      expect(response.success).toBe(true);
      expect(response.data).toBeNull();
    });

    test('should handle undefined data', () => {
      const response = successResponse(undefined);

      expect(response.success).toBe(true);
      expect(response.data).toBeUndefined();
    });

    test('should handle complex data structures', () => {
      const data = {
        user: { id: 1, name: 'John', roles: ['admin', 'user'] },
        metadata: { count: 5, total: 100 },
      };
      const response = successResponse(data);

      expect(response.success).toBe(true);
      expect(response.data).toEqual(data);
    });
  });

  describe('errorResponse()', () => {
    test('should create an error response', () => {
      const response = errorResponse('TEST_ERROR', 'Something went wrong');

      expect(response.success).toBe(false);
      expect(response.error?.code).toBe('TEST_ERROR');
      expect(response.error?.message).toBe('Something went wrong');
      expect(response.error?.details).toBeUndefined();
      expect(response.meta?.timestamp).toBeDefined();
    });

    test('should create an error response with details', () => {
      const details = { field: 'email', issue: 'Invalid format' };
      const response = errorResponse('VALIDATION_ERROR', 'Invalid input', details);

      expect(response.success).toBe(false);
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.message).toBe('Invalid input');
      expect(response.error?.details).toEqual(details);
    });

    test('should use ErrorCode enum values', () => {
      expect(errorResponse(ErrorCode.NOT_FOUND, 'Not found').error?.code).toBe('NOT_FOUND');
      expect(errorResponse(ErrorCode.UNAUTHORIZED, 'Unauthorized').error?.code).toBe('UNAUTHORIZED');
      expect(errorResponse(ErrorCode.VALIDATION_ERROR, 'Invalid').error?.code).toBe('VALIDATION_ERROR');
    });

    test('should include custom metadata', () => {
      const response = errorResponse('TEST_ERROR', 'Error', undefined, {
        requestId: 'req-123',
      });

      expect(response.meta?.requestId).toBe('req-123');
    });
  });

  describe('paginatedResponse()', () => {
    test('should create a paginated response', () => {
      const data = [{ id: 1 }, { id: 2 }, { id: 3 }];
      const pagination: ApiPaginationMeta = {
        page: 1,
        pageSize: 10,
        totalCount: 25,
        totalPages: 3,
        hasNext: true,
        hasPrevious: false,
      };

      const response = paginatedResponse(data, pagination);

      expect(response.success).toBe(true);
      expect(response.data).toEqual(data);
      expect(response.pagination).toEqual(pagination);
      expect(response.meta?.timestamp).toBeDefined();
    });

    test('should handle empty data array', () => {
      const pagination: ApiPaginationMeta = {
        page: 1,
        pageSize: 10,
        totalCount: 0,
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      };

      const response = paginatedResponse([], pagination);

      expect(response.data).toEqual([]);
      expect(response.pagination?.totalCount).toBe(0);
    });

    test('should calculate pagination flags correctly', () => {
      const pagination: ApiPaginationMeta = {
        page: 2,
        pageSize: 10,
        totalCount: 30,
        totalPages: 3,
        hasNext: true,
        hasPrevious: true,
      };

      const response = paginatedResponse([{ id: 1 }], pagination);

      expect(response.pagination?.hasNext).toBe(true);
      expect(response.pagination?.hasPrevious).toBe(true);
    });

    test('should handle first page correctly', () => {
      const pagination: ApiPaginationMeta = {
        page: 1,
        pageSize: 10,
        totalCount: 25,
        totalPages: 3,
        hasNext: true,
        hasPrevious: false,
      };

      const response = paginatedResponse([], pagination);

      expect(response.pagination?.hasPrevious).toBe(false);
      expect(response.pagination?.hasNext).toBe(true);
    });

    test('should handle last page correctly', () => {
      const pagination: ApiPaginationMeta = {
        page: 3,
        pageSize: 10,
        totalCount: 25,
        totalPages: 3,
        hasNext: false,
        hasPrevious: true,
      };

      const response = paginatedResponse([], pagination);

      expect(response.pagination?.hasPrevious).toBe(true);
      expect(response.pagination?.hasNext).toBe(false);
    });
  });

  describe('ErrorCode enum', () => {
    test('should have all common error codes', () => {
      expect(ErrorCode.INTERNAL_ERROR).toBeDefined();
      expect(ErrorCode.VALIDATION_ERROR).toBeDefined();
      expect(ErrorCode.NOT_FOUND).toBeDefined();
      expect(ErrorCode.UNAUTHORIZED).toBeDefined();
      expect(ErrorCode.FORBIDDEN).toBeDefined();
      expect(ErrorCode.CONFLICT).toBeDefined();
    });

    test('should have database error codes', () => {
      expect(ErrorCode.DATABASE_ERROR).toBeDefined();
      expect(ErrorCode.RECORD_NOT_FOUND).toBeDefined();
      expect(ErrorCode.DUPLICATE_RECORD).toBeDefined();
    });

    test('should have external service error codes', () => {
      expect(ErrorCode.EXTERNAL_SERVICE_ERROR).toBeDefined();
      expect(ErrorCode.EXTERNAL_SERVICE_TIMEOUT).toBeDefined();
      expect(ErrorCode.EXTERNAL_SERVICE_UNAVAILABLE).toBeDefined();
    });

    test('should have business logic error codes', () => {
      expect(ErrorCode.INSUFFICIENT_BALANCE).toBeDefined();
      expect(ErrorCode.INVALID_ORDER).toBeDefined();
      expect(ErrorCode.MARKET_CLOSED).toBeDefined();
    });
  });

  describe('TypeScript types', () => {
    test('should enforce success response type', () => {
      const response: ApiResponse<{ id: number }> = successResponse({ id: 1 });

      if (response.success) {
        // TypeScript should know response.data exists
        expect(response.data?.id).toBe(1);
      }
    });

    test('should enforce error response type', () => {
      const response: ApiResponse<{ id: number }> = errorResponse(
        'ERROR',
        'Failed'
      );

      if (!response.success) {
        // TypeScript should know response.error exists
        expect(response.error?.code).toBe('ERROR');
      }
    });

    test('should handle paginated response type', () => {
      const response: PaginatedApiResponse<{ id: number }> = paginatedResponse(
        [{ id: 1 }],
        {
          page: 1,
          pageSize: 10,
          totalCount: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevious: false,
        }
      );

      expect(response.data).toBeDefined();
      expect(response.pagination).toBeDefined();
    });
  });

  describe('Edge cases', () => {
    test('should handle empty error message', () => {
      const response = errorResponse('ERROR', '');

      expect(response.error?.message).toBe('');
    });

    test('should handle null details in error response', () => {
      const response = errorResponse('ERROR', 'Failed', null);

      expect(response.error?.details).toBeNull();
    });

    test('should handle very long data arrays in paginated response', () => {
      const data = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
      const response = paginatedResponse(data, {
        page: 1,
        pageSize: 1000,
        totalCount: 1000,
        totalPages: 1,
        hasNext: false,
        hasPrevious: false,
      });

      expect(response.data?.length).toBe(1000);
    });

    test('should handle special characters in error messages', () => {
      const specialChars = 'Error: "Test" <script>alert("xss")</script>';
      const response = errorResponse('ERROR', specialChars);

      expect(response.error?.message).toBe(specialChars);
    });
  });

  describe('Response consistency', () => {
    test('should always include timestamp in metadata', () => {
      const success = successResponse({});
      const error = errorResponse('E', 'msg');
      const paginated = paginatedResponse([], {
        page: 1,
        pageSize: 10,
        totalCount: 0,
        totalPages: 0,
        hasNext: false,
        hasPrevious: false,
      });

      expect(success.meta?.timestamp).toBeDefined();
      expect(error.meta?.timestamp).toBeDefined();
      expect(paginated.meta?.timestamp).toBeDefined();
    });

    test('should have consistent success flag', () => {
      expect(successResponse({}).success).toBe(true);
      expect(errorResponse('E', 'msg').success).toBe(false);
    });

    test('should mutually exclusive data and error', () => {
      const success = successResponse({ data: 'test' });
      const error = errorResponse('E', 'msg');

      expect(success.data).toBeDefined();
      expect(success.error).toBeUndefined();

      expect(error.error).toBeDefined();
      expect(error.data).toBeUndefined();
    });
  });
});
