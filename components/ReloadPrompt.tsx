import React, { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, X } from 'lucide-react';

export function ReloadPrompt() {
  const intervalRef = useRef<number | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegistered(registration: ServiceWorkerRegistration | undefined) {
      if (!registration) return;
      // Verifica atualizações a cada 15 minutos sem interromper a navegação do usuário
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
      }
      intervalRef.current = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      }, 15 * 60 * 1000);
    },
    onRegisterError(error: unknown) {
      console.warn('[PWA] SW registration error:', error);
    },
  });

  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
      }
    };
  }, []);

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-sm z-[100] rounded-2xl bg-[#0F2154] text-white border border-blue-400/30 shadow-2xl p-4 flex items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="text-xs font-black uppercase tracking-wider text-[#F16421]">
          Nova versão disponível
        </div>
        <p className="text-xs text-blue-100 mt-0.5">
          Atualize quando terminar sua operação atual para aplicar as melhorias.
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => updateServiceWorker(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F16421] hover:bg-[#D1541C] text-white text-xs font-extrabold transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Atualizar
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 transition-colors"
          title="Atualizar depois"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
