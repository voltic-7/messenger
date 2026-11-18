import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { validateUsername, validatePassword } from '../../utils/validators';
import { Lock, User as UserIcon, KeyRound, Eye, EyeOff } from 'lucide-react';

interface RegisterFormProps {
  onSuccess?: () => void;
  onSwitchToLogin: () => void;
}

export const RegisterForm: React.FC<RegisterFormProps> = ({ onSuccess, onSwitchToLogin }) => {
  const { register, isLoading } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{
    username?: string;
    password?: string;
    confirmPassword?: string;
    general?: string;
  }>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const userVal = validateUsername(username);
    const passVal = validatePassword(password);

    if (!userVal.isValid || !passVal.isValid) {
      setErrors({
        username: userVal.error,
        password: passVal.error,
      });
      return;
    }

    if (password !== confirmPassword) {
      setErrors({
        confirmPassword: 'Пароли не совпадают',
      });
      return;
    }

    try {
      await register({ username, password });
      onSuccess?.();
    } catch (err: unknown) {
      let errorMsg = err instanceof Error ? err.message : 'Ошибка при регистрации';
      if (
        errorMsg === 'Username already exists' ||
        errorMsg === 'Username already exists or database error'
      ) {
        setErrors({ username: 'Логин уже занят' });
      } else if (errorMsg === 'Invalid RSA public key') {
        errorMsg = 'Некорректный RSA публичный ключ';
        setErrors({ general: errorMsg });
      } else {
        setErrors({ general: errorMsg });
      }
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errors.general && (
        <div className="p-3 text-xs bg-rose-500/10 border border-rose-500/30 text-rose-300 rounded-xl flex items-center gap-2">
          <span>⚠️</span>
          <span>{errors.general}</span>
        </div>
      )}

      <Input
        label="Имя пользователя"
        placeholder="Придумайте имя пользователя"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        error={errors.username}
        leftIcon={<UserIcon className="w-4 h-4" />}
        autoComplete="username"
        autoFocus
      />

      <Input
        label="Пароль"
        type={showPassword ? 'text' : 'password'}
        placeholder="Минимум 6 символов"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        leftIcon={<Lock className="w-4 h-4" />}
        rightElement={
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="text-slate-400 hover:text-slate-200 transition-colors p-1"
            aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        }
        autoComplete="new-password"
      />

      <Input
        label="Подтверждение пароля"
        type={showPassword ? 'text' : 'password'}
        placeholder="Повторите пароль"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        error={errors.confirmPassword}
        leftIcon={<KeyRound className="w-4 h-4" />}
        autoComplete="new-password"
      />


      <div className="pt-2">
        <Button type="submit" variant="primary" className="w-full" isLoading={isLoading}>
          Создать аккаунт
        </Button>
      </div>

      <div className="text-center pt-2">
        <p className="text-xs text-[#708499]">
          Уже есть аккаунт?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-[#3390ec] hover:text-[#2b7ec9] font-medium ml-1 cursor-pointer"
          >
            Войти
          </button>
        </p>
      </div>
    </form>
  );
};
