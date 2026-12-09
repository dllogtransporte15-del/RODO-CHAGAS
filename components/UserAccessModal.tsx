import React, { useEffect, useState } from 'react';
import type { User, UserAccessLog } from '../types';
import { Clock, ShieldCheck, Wifi, WifiOff, X } from 'lucide-react';
import { supabase } from '../supabase';

interface UserAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  isOnline: boolean;
}

const UserAccessModal: React.FC<UserAccessModalProps> = ({ isOpen, onClose, user, isOnline }) => {
  const [liveLogs, setLiveLogs] = useState<UserAccessLog[] | null>(null);
  const [liveLastSeen, setLiveLastSeen] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user?.id) {
      setLiveLogs(null);
      setLiveLastSeen(null);
      return;
    }
    let cancelled = false;
    supabase
      .from('app_users')
      .select('permissions')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return;
        const perms = typeof data.permissions === 'object' && data.permissions ? data.permissions : {};
        if (Array.isArray(perms.__accessLogs)) {
          setLiveLogs(perms.__accessLogs);
        }
        if (perms.__lastSeenAt) {
          setLiveLastSeen(perms.__lastSeenAt);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, user?.id]);

  if (!isOpen || !user) return null;

  const accessLogs = liveLogs ?? user.accessLogs ?? [];
  const lastAccess = liveLastSeen ?? user.lastSeenAt ?? accessLogs[0]?.timestamp;

  const formatDateTime = (ts: string) =>
    new Date(ts).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex justify-center items-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col border border-gray-200 dark:border-gray-700 overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Controle de Acessos</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {user.name} <span className="mx-1">•</span> {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 dark:hover:text-white dark:hover:bg-gray-700 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status Summary */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/30">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Status Atual</p>
              <div className="mt-1.5 flex items-center gap-2">
                {isOnline ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <Wifi className="w-3.5 h-3.5" />
                    Online
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300 border border-gray-200 dark:border-gray-600">
                    <WifiOff className="w-3.5 h-3.5" />
                    Offline
                  </span>
                )}
              </div>
            </div>

            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/30">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Último Acesso</p>
              <p className="mt-1.5 text-xs font-bold text-gray-800 dark:text-gray-200">
                {lastAccess ? formatDateTime(lastAccess) : 'Nunca acessou'}
              </p>
            </div>
          </div>

          {/* Access Logs */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                Histórico de Entradas ({accessLogs.length})
              </h3>
            </div>

            {accessLogs.length > 0 ? (
              <div className="divide-y divide-gray-100 dark:divide-gray-700/70 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/20 max-h-64 overflow-y-auto">
                {accessLogs.map((log, idx) => (
                  <div key={log.id || idx} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200 font-medium">
                      <Clock className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Entrada no sistema</span>
                    </div>
                    <span className="font-mono text-gray-500 dark:text-gray-400">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-gray-400 dark:text-gray-500 border border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
                Nenhum registro de entrada gravado para este usuário ainda.
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/40 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-gray-200 text-gray-800 font-semibold text-xs rounded-lg hover:bg-gray-300 dark:bg-gray-700 dark:text-white dark:hover:bg-gray-600 transition"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};

export default UserAccessModal;
