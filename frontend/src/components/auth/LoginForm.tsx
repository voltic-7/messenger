import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import { validateUsername, validatePassword } from '../../utils/validators';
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

    const usernameValidation = validateUsername(username);
    const passwordValidation = validatePassword(password);

    if (!usernameValidation.isValid || !passwordValidation.isValid) {
      setErrors({
        username: usernameValidation.error,
        password: passwordValidation.error,
      });
      return;
    }

    try {
      await login({ username, password });
      onSuccess?.();
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : 'Ошибка аутентификации';
      setErrors({ general: errorMsg });
    }
  };

  const handleDemoFill = (demoUser: string) => {
    setUsername(demoUser);
    setPassword('secret123');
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
        placeholder="Например: alex_sec"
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

      {/* Demo Credentials Helper */}
      <div className="pt-3 border-t border-[#101921]">
        <p className="text-[11px] text-[#708499] mb-2">Быстрый вход (демо-аккаунты):</p>
        <div className="flex flex-wrap gap-2">
          {['alex_sec', 'elena_crypto', 'dmitry_dev'].map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => handleDemoFill(u)}
              className="text-[11px] px-2.5 py-1 bg-[#242f3d] hover:bg-[#202b36] text-[#f5f5f5] rounded-lg transition-colors border border-[#101921] cursor-pointer"
            >
              @{u}
            </button>
          ))}
        </div>
      </div>

      <div className="text-center pt-2">
        <p className="text-xs text-[#708499]">
          Нет аккаунта?{' '}
          <button
            type="button"
            onClick={onSwitchToRegister}
            className="text-[#3390ec] hover:text-[#2b7ec9] font-medium ml-1 cursor-pointer"
          >
            Зарегистрироваться
          </button>
        </p>
      </div>
    </form>
  );
};
