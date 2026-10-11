export function validateUsername(username: string): { isValid: boolean; error?: string } {
  if (!username || username.trim().length === 0) {
    return { isValid: false, error: 'Имя пользователя обязательно для заполнения' };
  }
  const trimmed = username.trim();
  if (trimmed.length < 3) {
    return { isValid: false, error: 'Имя пользователя должно содержать минимум 3 символа' };
  }
  if (trimmed.length > 50) {
    return { isValid: false, error: 'Имя пользователя не может быть длиннее 50 символов' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return { isValid: false, error: 'Имя пользователя может содержать только латиницу, цифры и символ _' };
  }
  return { isValid: true };
}

export function validatePassword(password: string): { isValid: boolean; error?: string } {
  if (!password) {
    return { isValid: false, error: 'Пароль обязателен для заполнения' };
  }
  if (password.length < 6) {
    return { isValid: false, error: 'Пароль должен содержать не менее 6 символов' };
  }
  return { isValid: true };
}

export function validateChatName(name: string, isGroup: boolean): { isValid: boolean; error?: string } {
  if (isGroup) {
    const trimmed = name.trim();
    if (!trimmed) {
      return { isValid: false, error: 'Название группы обязательно' };
    }
    if (trimmed.length > 100) {
      return { isValid: false, error: 'Название группы не может превышать 100 символов' };
    }
  }
  return { isValid: true };
}
