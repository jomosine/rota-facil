import { useState } from 'react';
import { Loader2, Lock, Mail, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import { api } from '../api';
import type { AuthUser } from '../types';
import { Magnet } from './Magnet';

interface AuthScreenProps {
  setupRequired: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthScreen({
  setupRequired,
  theme,
  onToggleTheme,
  onAuthenticated,
}: AuthScreenProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (setupRequired) {
      if (name.trim().length < 2) {
        setError('Informe um nome com pelo menos 2 caracteres.');
        return;
      }
      if (password.length < 8) {
        setError('A senha deve ter no mínimo 8 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('A confirmação de senha não confere.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = setupRequired
        ? await api.setupAdmin({ name: name.trim(), email: email.trim(), password })
        : await api.login({ email: email.trim(), password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao autenticar.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f5f8fc] text-slate-900 dark:bg-br-navy dark:text-slate-100 transition-colors">
      <div
        className="h-1.5 w-full shrink-0"
        style={{ background: 'linear-gradient(90deg, #009c3b 0%, #ffdf00 50%, #002776 100%)' }}
      />

      <div className="flex justify-end p-4">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-br-yellow" />
          ) : (
            <Moon className="h-4 w-4 text-br-blue" />
          )}
          <span>{theme === 'dark' ? 'Tema Escuro' : 'Tema Claro'}</span>
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-br-navy-border bg-white dark:bg-br-navy-card shadow-xl overflow-hidden">
          <div className="bg-br-blue dark:bg-[#051024] px-6 py-6 text-white">
            <div className="flex items-center gap-3">
              <div
                className="shrink-0 rounded-xl p-[1.5px] shadow-sm"
                style={{
                  background: 'linear-gradient(135deg, #009c3b 0%, #ffdf00 58%, #0041b8 100%)',
                }}
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#051024] text-sm font-extrabold tracking-tight text-white">
                  MN
                </div>
              </div>
              <div>
                <div className="text-base font-bold leading-tight">
                  Mota Neto Sistemas Inteligentes
                </div>
                <div className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-br-yellow">
                  ROTA FÁCIL • ACESSO PROTEGIDO
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-white/10 p-3 text-xs text-blue-100">
              <ShieldCheck className="h-4 w-4 shrink-0 text-br-yellow mt-0.5" />
              <span>
                {setupRequired
                  ? 'Primeiro acesso detectado. Crie a conta de administrador para proteger seus dados de clientes, motoristas e rotas.'
                  : 'Faça login para acessar o painel de roteirização e entregas.'}
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {setupRequired ? 'Configurar Administrador Inicial' : 'Entrar no Sistema'}
            </h1>

            {error && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {setupRequired && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nome Completo *
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: João Mota"
                    required
                    autoFocus
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                E-mail *
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@empresa.com"
                  required
                  autoFocus={!setupRequired}
                  autoComplete="username"
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Senha *
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={setupRequired ? 'Mínimo de 8 caracteres' : 'Sua senha'}
                  required
                  minLength={setupRequired ? 8 : 1}
                  autoComplete={setupRequired ? 'new-password' : 'current-password'}
                  className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                />
              </div>
            </div>

            {setupRequired && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Confirmar Senha *
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-slate-300 dark:border-br-navy-border bg-white dark:bg-br-navy py-2.5 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-br-green focus:outline-none"
                  />
                </div>
              </div>
            )}

            <Magnet
              padding={40}
              magnetStrength={6}
              maxOffset={8}
              scale={1.015}
              disabled={submitting}
              wrapperClassName="w-full"
              innerClassName="w-full"
              style={{ display: 'block' }}
            >
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-br-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-br-green-dark disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {setupRequired ? 'Criar Conta e Entrar' : 'Entrar'}
              </button>
            </Magnet>
          </form>
        </div>
      </div>
    </div>
  );
}
