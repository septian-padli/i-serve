import { describe, expect, test } from 'bun:test';
import { getFirstInvalidField } from './scenario-create';

const VALID_FIELDS = {
  titleMissing: false,
  slugInvalid: false,
  slugInUse: false,
  contextMissing: false,
};

describe('getFirstInvalidField', () => {
  test('all empty focuses title', () => {
    expect(
      getFirstInvalidField({
        titleMissing: true,
        slugInvalid: true,
        slugInUse: false,
        contextMissing: true,
      }),
    ).toBe('title');
  });

  test('valid title with invalid slug and missing context focuses DOM-earlier slug', () => {
    expect(
      getFirstInvalidField({
        ...VALID_FIELDS,
        slugInvalid: true,
        contextMissing: true,
      }),
    ).toBe('slug');
  });

  test('slug already in use focuses slug', () => {
    expect(
      getFirstInvalidField({
        ...VALID_FIELDS,
        slugInUse: true,
        contextMissing: true,
      }),
    ).toBe('slug');
  });

  test('valid slug with missing context focuses context', () => {
    expect(
      getFirstInvalidField({ ...VALID_FIELDS, contextMissing: true }),
    ).toBe('context');
  });

  test('all valid has no focus target', () => {
    expect(getFirstInvalidField(VALID_FIELDS)).toBeNull();
  });
});
