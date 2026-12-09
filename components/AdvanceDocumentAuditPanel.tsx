import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { Shipment, Cargo } from '../types';
import { FreightPricingType } from '../types';
import {
  auditAdvanceDocuments,
  ExtractedDocumentAudit,
  getStoredGeminiApiKey,
  saveGeminiApiKey,
} from '../services/documentAudit';
import {
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  FileText,
  CheckCircle2,
  XCircle,
  HelpCircle,
  KeyRound,
  Sparkles,
  Upload,
} from 'lucide-react';

interface AdvanceDocumentAuditPanelProps {
  shipment: Shipment;
  cargo?: Cargo;
  currentAdvanceValue: number;
  currentAdvancePercentage: number;
  currentTollValue: number;
}

function formatBRL(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatTons(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} t`;
}

function normalizePlate(plate?: string | null): string {
  if (!plate) return '';
  return plate.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

type RowStatus = 'ok' | 'divergent' | 'missing';

interface ComparisonRow {
  id: string;
  label: string;
  sublabel?: string;
  systemDisplay: string;
  systemSub?: string;
  docDisplay: string;
  docSub?: string;
  diffDisplay: string;
  status: RowStatus;
}

const AdvanceDocumentAuditPanel: React.FC<AdvanceDocumentAuditPanelProps> = ({
  shipment,
  cargo,
  currentAdvanceValue,
  currentAdvancePercentage,
  currentTollValue,
}) => {
  const [audit, setAudit] = useState<ExtractedDocumentAudit | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsApiKey, setNeedsApiKey] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [extraLocalFiles, setExtraLocalFiles] = useState<{ tipo: 'Carta Frete' | 'CT-e'; file: File }[]>([]);

  const cartaFretePaths = useMemo(() => shipment.documents?.['Carta Frete'] || [], [shipment.documents]);
  const ctePaths = useMemo(() => shipment.documents?.['CT-e'] || [], [shipment.documents]);
  const hasStoredDocs = cartaFretePaths.length > 0 || ctePaths.length > 0;

  const runAudit = useCallback(
    async (overrideKey?: string, localOverride?: { tipo: 'Carta Frete' | 'CT-e'; file: File }[]) => {
      const locals = localOverride ?? extraLocalFiles;
      if (cartaFretePaths.length === 0 && ctePaths.length === 0 && locals.length === 0) {
        setAudit(null);
        setErrorMsg(null);
        return;
      }

      const key = (overrideKey ?? getStoredGeminiApiKey()).trim();
      if (!key) {
        setNeedsApiKey(true);
        setErrorMsg(null);
        return;
      }

      setNeedsApiKey(false);
      setIsLoading(true);
      setErrorMsg(null);

      try {
        const result = await auditAdvanceDocuments({
          cartaFretePaths,
          ctePaths,
          localFiles: locals,
          apiKey: key,
        });
        setAudit(result);
      } catch (err: any) {
        if (err?.message === 'MISSING_API_KEY') {
          setNeedsApiKey(true);
        } else if (err?.message === 'NO_DOCUMENTS_FOUND') {
          setErrorMsg('Não foi possível baixar os anexos de Carta Frete ou CT-e para leitura.');
        } else {
          setErrorMsg(
            err?.message || 'Não foi possível concluir a leitura automática dos documentos. Tente reanalisar.'
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [cartaFretePaths, ctePaths, extraLocalFiles]
  );

  // Automatically audit when opening in AguardandoAdiantamento
  useEffect(() => {
    if (hasStoredDocs) {
      runAudit();
    }
  }, [shipment.id, hasStoredDocs]);

  const handleSaveApiKeyAndRun = () => {
    if (!apiKeyInput.trim()) return;
    saveGeminiApiKey(apiKeyInput.trim());
    setNeedsApiKey(false);
    runAudit(apiKeyInput.trim());
  };

  const handleAddLocalDoc = (tipo: 'Carta Frete' | 'CT-e', files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const updated = [...extraLocalFiles.filter(f => f.tipo !== tipo), { tipo, file }];
    setExtraLocalFiles(updated);
    runAudit(undefined, updated);
  };

  // Compute System (RodoChagas) values for comparison
  const systemValues = useMemo(() => {
    const isFixed = (shipment.freightPricingType ?? cargo?.freightPricingType) === FreightPricingType.FreteFechado;
    const rate = Number(shipment.driverFreightRateSnapshot ?? cargo?.driverFreightValuePerTon ?? 0);
    const tonnage = Number(shipment.shipmentTonnage || 0);
    const totalFreight =
      Number(shipment.driverFreightValue) > 0
        ? Number(shipment.driverFreightValue)
        : isFixed
        ? rate
        : rate * tonnage;

    const grossAdvance = totalFreight * (Number(currentAdvancePercentage || 0) / 100);
    const netAdvance = Number(currentAdvanceValue || 0);
    const toll = Number(currentTollValue || 0);

    return {
      totalFreight,
      rate,
      isFixed,
      tonnage,
      grossAdvance,
      netAdvance,
      toll,
      plate: shipment.horsePlate || '',
    };
  }, [shipment, cargo, currentAdvanceValue, currentAdvancePercentage, currentTollValue]);

  // Build comparison rows dynamically so they update live when the user edits advance values!
  const rows: ComparisonRow[] = useMemo(() => {
    if (!audit) return [];
    const list: ComparisonRow[] = [];

    // 1. Valor do Frete Total (RodoChagas vs Carta Frete)
    const docFrete = audit.cartaFrete.valorFreteTotal;
    if (docFrete !== null && docFrete !== undefined) {
      const diff = systemValues.totalFreight - docFrete;
      const isOk = Math.abs(diff) <= 1.0;
      list.push({
        id: 'frete',
        label: 'Valor do Frete (Contrato)',
        sublabel: audit.cartaFrete.numeroContrato ? `Contrato ${audit.cartaFrete.numeroContrato}` : 'Carta Frete',
        systemDisplay: formatBRL(systemValues.totalFreight),
        systemSub: !systemValues.isFixed && systemValues.rate > 0 ? `${formatBRL(systemValues.rate)}/t` : 'Frete fechado',
        docDisplay: formatBRL(docFrete),
        docSub: audit.cartaFrete.valorFretePorTon ? `${formatBRL(audit.cartaFrete.valorFretePorTon)}/t na carta` : 'Carta Frete',
        diffDisplay: isOk ? 'Sem diferença' : `${diff > 0 ? '+' : ''}${formatBRL(diff)}`,
        status: isOk ? 'ok' : 'divergent',
      });
    } else {
      list.push({
        id: 'frete',
        label: 'Valor do Frete (Contrato)',
        sublabel: 'Carta Frete',
        systemDisplay: formatBRL(systemValues.totalFreight),
        docDisplay: 'Não localizado',
        diffDisplay: '—',
        status: 'missing',
      });
    }

    // 2. Valor do Adiantamento (RodoChagas vs Carta Frete)
    const docAdvLiquido = audit.cartaFrete.valorLiquidoAdiantamento;
    const docAdvBruto = audit.cartaFrete.valorAdiantamento;
    const docAdvTarget = docAdvLiquido ?? docAdvBruto;
    if (docAdvTarget !== null && docAdvTarget !== undefined) {
      // Compare against what is being paid in account (or gross advance if toll isn't deducted in doc)
      const diffNet = systemValues.netAdvance - docAdvTarget;
      const diffGross = docAdvBruto !== null && docAdvBruto !== undefined ? systemValues.grossAdvance - docAdvBruto : diffNet;
      const useGrossMatch = Math.abs(diffGross) <= 1.0 && Math.abs(diffNet) > 1.0 && systemValues.toll > 0;
      const effectiveDiff = useGrossMatch ? diffGross : diffNet;
      const isOk = Math.abs(effectiveDiff) <= 1.0;

      list.push({
        id: 'adiantamento',
        label: 'Valor do Adiantamento',
        sublabel: useGrossMatch ? 'Comparado ao bruto (antes do tag)' : 'Valor pago em conta vs Carta Frete',
        systemDisplay: formatBRL(useGrossMatch ? systemValues.grossAdvance : systemValues.netAdvance),
        systemSub:
          systemValues.toll > 0
            ? `${currentAdvancePercentage || 0}% • Tag: ${formatBRL(systemValues.toll)}`
            : `${currentAdvancePercentage || 0}% do frete`,
        docDisplay: formatBRL(docAdvTarget),
        docSub: audit.cartaFrete.percentualAdiantamento
          ? `${audit.cartaFrete.percentualAdiantamento}% na carta${
              audit.cartaFrete.valorPedagioTag ? ` • Tag ${formatBRL(audit.cartaFrete.valorPedagioTag)}` : ''
            }`
          : audit.cartaFrete.valorPedagioTag
          ? `Pedágio/Tag: ${formatBRL(audit.cartaFrete.valorPedagioTag)}`
          : 'Carta Frete',
        diffDisplay: isOk ? 'Sem diferença' : `${effectiveDiff > 0 ? '+' : ''}${formatBRL(effectiveDiff)}`,
        status: isOk ? 'ok' : 'divergent',
      });
    } else {
      list.push({
        id: 'adiantamento',
        label: 'Valor do Adiantamento',
        sublabel: 'Carta Frete',
        systemDisplay: formatBRL(systemValues.netAdvance),
        systemSub: `${currentAdvancePercentage || 0}% do frete`,
        docDisplay: 'Não localizado',
        diffDisplay: '—',
        status: 'missing',
      });
    }

    // 3. Peso (Efetivado no Sistema vs Declarado no CT-e)
    const docPesoTon = audit.cte.pesoToneladas ?? audit.cartaFrete.pesoToneladas;
    const pesoSource = audit.cte.pesoToneladas !== null && audit.cte.pesoToneladas !== undefined
      ? audit.cte.numeroCte
        ? `CT-e ${audit.cte.numeroCte}`
        : 'CT-e anexado'
      : 'Carta Frete';

    if (docPesoTon !== null && docPesoTon !== undefined) {
      const diffTon = systemValues.tonnage - docPesoTon;
      const diffKg = Math.round(diffTon * 1000);
      const isOk = Math.abs(diffTon) <= 0.02;
      list.push({
        id: 'peso',
        label: 'Peso da Carga (CT-e vs Sistema)',
        sublabel: pesoSource,
        systemDisplay: formatTons(systemValues.tonnage),
        systemSub: `${Math.round(systemValues.tonnage * 1000).toLocaleString('pt-BR')} kg efetivado`,
        docDisplay: formatTons(docPesoTon),
        docSub: `${Math.round(docPesoTon * 1000).toLocaleString('pt-BR')} kg no documento`,
        diffDisplay: isOk
          ? 'Sem diferença'
          : `${diffTon > 0 ? '+' : ''}${diffTon.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })} t (${diffKg > 0 ? '+' : ''}${diffKg} kg)`,
        status: isOk ? 'ok' : 'divergent',
      });
    } else {
      list.push({
        id: 'peso',
        label: 'Peso da Carga (CT-e vs Sistema)',
        sublabel: 'CT-e',
        systemDisplay: formatTons(systemValues.tonnage),
        docDisplay: 'Não localizado',
        diffDisplay: '—',
        status: 'missing',
      });
    }

    // 4. Placa (if detected in any doc)
    const docPlate = audit.cte.placa || audit.cartaFrete.placa;
    if (docPlate) {
      const match = normalizePlate(systemValues.plate) === normalizePlate(docPlate);
      list.push({
        id: 'placa',
        label: 'Placa do Cavalo',
        sublabel: 'Conferência documental',
        systemDisplay: systemValues.plate || '—',
        docDisplay: docPlate,
        diffDisplay: match ? 'Conferida' : 'Placa diferente',
        status: match ? 'ok' : 'divergent',
      });
    }

    return list;
  }, [audit, systemValues, currentAdvancePercentage]);

  const divergenceCount = rows.filter(r => r.status === 'divergent').length;
  const okCount = rows.filter(r => r.status === 'ok').length;

  return (
    <div className="mb-5 rounded-2xl bg-slate-50/90 dark:bg-slate-900/75 border border-slate-200/80 dark:border-white/[0.08] overflow-hidden shadow-sm">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2 bg-white/70 dark:bg-slate-900/90">
        <div className="flex items-center gap-2.5">
          <div
            className={`p-1.5 rounded-lg ${
              divergenceCount > 0
                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : okCount > 0 && !isLoading
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-[#1D3B8D]/15 text-[#1D3B8D] dark:text-blue-400'
            }`}
          >
            {divergenceCount > 0 ? (
              <AlertTriangle className="w-4 h-4" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
          </div>
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              Conferência Automática — Carta Frete &amp; CT-e
              <Sparkles className="w-3.5 h-3.5 text-[#F16421]" />
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Comparação entre os valores do sistema RodoChagas e os documentos anexados.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick local upload fallback if a doc wasn't attached earlier */}
          {cartaFretePaths.length === 0 && (
            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/70 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.08] cursor-pointer transition-colors">
              <Upload className="w-3 h-3" />
              Ler Carta Frete
              <input
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={e => handleAddLocalDoc('Carta Frete', e.target.files)}
              />
            </label>
          )}
          {ctePaths.length === 0 && (
            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200/70 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.08] cursor-pointer transition-colors">
              <Upload className="w-3 h-3" />
              Ler CT-e
              <input
                type="file"
                className="hidden"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={e => handleAddLocalDoc('CT-e', e.target.files)}
              />
            </label>
          )}

          {(hasStoredDocs || extraLocalFiles.length > 0) && (
            <button
              type="button"
              onClick={() => runAudit()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#1D3B8D] hover:bg-[#142B6A] text-white disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
              {isLoading ? 'Lendo...' : 'Reanalisar'}
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4">
        {!hasStoredDocs && extraLocalFiles.length === 0 && !isLoading && (
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 py-1">
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              Nenhuma <strong>Carta Frete</strong> ou <strong>CT-e</strong> foi encontrada nos anexos deste embarque.
              Use os botões acima para selecionar os arquivos e conferir automaticamente antes de pagar o adiantamento.
            </span>
          </div>
        )}

        {needsApiKey && (
          <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-500/30 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 flex-1">
              <KeyRound className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Informe a chave da API Gemini para ativar a leitura automática da Carta Frete e CT-e:</span>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="password"
                value={apiKeyInput}
                onChange={e => setApiKeyInput(e.target.value)}
                placeholder="AIzaSy..."
                className="px-2.5 py-1.5 text-xs rounded-lg border border-amber-300 dark:border-amber-600/50 bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-44"
              />
              <button
                type="button"
                onClick={handleSaveApiKeyAndRun}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1D3B8D] text-white hover:bg-[#142B6A]"
              >
                Ativar
              </button>
            </div>
          </div>
        )}

        {isLoading && (
          <div className="py-5 flex items-center justify-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <RefreshCw className="w-4 h-4 animate-spin text-[#F16421]" />
            <span>Lendo Carta Frete e CT-e anexados para comparar frete, adiantamento e peso...</span>
          </div>
        )}

        {errorMsg && !isLoading && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => runAudit()}
              className="font-bold underline shrink-0"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {audit && !isLoading && (
          <div className="space-y-3">
            {/* Status Summary Banner */}
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 border ${
                divergenceCount > 0
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <div className="flex items-center gap-2">
                {divergenceCount > 0 ? (
                  <>
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>{divergenceCount} divergência(s) detectada(s)</strong> entre o sistema RodoChagas e os documentos anexados. Verifique antes de prosseguir.
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      <strong>Dados conferidos:</strong> os valores do sistema RodoChagas conferem com a Carta Frete e o CT-e.
                    </span>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] opacity-85">
                {audit.arquivosAnalisados.map((a, i) => (
                  <span
                    key={`${a.tipo}-${i}`}
                    className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/10 font-bold"
                  >
                    {a.tipo}
                  </span>
                ))}
              </div>
            </div>

            {/* Side-by-Side Comparison Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-slate-950/50">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-white/[0.07] text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50/80 dark:bg-slate-900/60">
                    <th className="py-2.5 px-3">Item Conferido</th>
                    <th className="py-2.5 px-3 text-right">Sistema RodoChagas</th>
                    <th className="py-2.5 px-3 text-right">Carta Frete / CT-e</th>
                    <th className="py-2.5 px-3 text-right">Diferença</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {rows.map(row => (
                    <tr
                      key={row.id}
                      className={
                        row.status === 'divergent'
                          ? 'bg-rose-50/60 dark:bg-rose-950/20'
                          : 'hover:bg-slate-50/60 dark:hover:bg-white/[0.02]'
                      }
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-800 dark:text-slate-100">{row.label}</div>
                        {row.sublabel && <div className="text-[10px] text-slate-400">{row.sublabel}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <div className="font-extrabold text-slate-900 dark:text-white">{row.systemDisplay}</div>
                        {row.systemSub && <div className="text-[10px] text-slate-400">{row.systemSub}</div>}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums">
                        <div className="font-extrabold text-[#1D3B8D] dark:text-blue-300">{row.docDisplay}</div>
                        {row.docSub && <div className="text-[10px] text-slate-400">{row.docSub}</div>}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold tabular-nums ${
                          row.status === 'divergent'
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.status === 'ok'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.diffDisplay}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {row.status === 'ok' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" /> Conferido
                          </span>
                        )}
                        {row.status === 'divergent' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                            <XCircle className="w-3 h-3" /> Divergente
                          </span>
                        )}
                        {row.status === 'missing' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                            <HelpCircle className="w-3 h-3" /> Ausente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Extra AI Observations */}
            {audit.observacoes.length > 0 && (
              <div className="rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-white/[0.06] px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-bold text-slate-700 dark:text-slate-200">Observações da leitura: </span>
                {audit.observacoes.join(' • ')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdvanceDocumentAuditPanel;
