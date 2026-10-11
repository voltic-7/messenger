import { describe, it, expect } from 'vitest';
import { validateUsername, validatePassword, validateChatName } from '../../src/utils/validators';

describe('Auth & Input Validation', () => {
  it('validates username according to database constraints', () => {
    expect(validateUsername('al').isValid).toBe(false);
    expect(validateUsername('alex_sec').isValid).toBe(true);
    expect(validateUsername('user-with-invalid-chars!').isValid).toBe(false);
    expect(validateUsername('a'.repeat(51)).isValid).toBe(false);
    expect(validateUsername('valid_user_123').isValid).toBe(true);
  });

  it('validates password length', () => {
    expect(validatePassword('').isValid).toBe(false);
    expect(validatePassword('12345').isValid).toBe(false);
    expect(validatePassword('123456').isValid).toBe(true);
    expect(validatePassword('super_secure_pass!').isValid).toBe(true);
  });

  it('validates group chat naming', () => {
    expect(validateChatName('', true).isValid).toBe(false);
    expect(validateChatName('Команда C++', true).isValid).toBe(true);
    expect(validateChatName('', false).isValid).toBe(true);
  });
});
