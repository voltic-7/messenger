import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { Lock, User as UserIcon, Eye, EyeOff } from 'lucide-react';

interface LoginFormProps {
  onSuccess?: () => void;
  onSwitchToRegister: () => void;
}

export const LoginForm: React.FC<LoginFormProps> = ({ onSuccess, onSwitchToRegister }) => {
  const { login, isLoading } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ username?: string; password?: string; general?: string }>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const newErrors: { username?: string; password?: string } = {};
    if (!username.trim()) {
      newErrors.username = 'Имя пользователя обязательно для заполнения';
    }
    if (!password) {
      newErrors.password = 'Пароль обязателен для заполнения';
    }

    if (newErrors.username || newErrors.password) {
      setErrors(newErrors);
      return;
    }

    try {
      await login({ username, password });
      onSuccess?.();
    } catch (err: unknown) {
      let errorMsg = err instanceof Error ? err.message : 'Ошибка аутентификации';
      if (errorMsg === 'Invalid password') {
        setErrors({ password: 'Неверный пароль' });
      } else if (errorMsg === 'User not found') {
        setErrors({ username: 'Пользователь не найден' });
      } else if (errorMsg === 'Invalid username or password') {
        errorMsg = 'Неверное имя пользователя или пароль';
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
        placeholder="Введите имя пользователя"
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
        placeholder="••••••••"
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
        autoComplete="current-password"
      />

      <div className="pt-2">
        <Button type="submit" variant="primary" className="w-full text-[15px]" isLoading={isLoading}>
          Войти
        </Button>
      </div>

      <div className="text-center pt-2">
        <p className="text-xs text-[#94a3b8]">
          Нет аккаунта?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="text-[#0066ff] hover:text-[#0052cc] font-medium ml-1 cursor-pointer"
          >
            Зарегистрироваться
          </button>
        </p>
      </div>
    </form>
  );
};
