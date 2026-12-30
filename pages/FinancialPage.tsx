import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Shipment, Cargo, Client, User, FinancialTransaction, BankAccount, FinancialTab, Branch, Product, Vehicle, Owner, FinancialInvoice, ProfilePermissions, Page } from '../types';
import type { StayRecord } from '../utils/toolStorage';
import { FinancialTransactionStatus, ShipmentStatus } from '../types';
import { 
  DollarSign, 
  ArrowDownCircle, 
  ArrowUpCircle, 
  PieChart, 
  Layers, 
  TrendingUp, 
  Landmark,
  FileText,
  ShieldCheck,
  ShieldAlert,
  Lock,
  Wallet
} from 'lucide-react';
import { isDemoUser, can, canAccessFinancialModule, INITIAL_PERMISSIONS } from '../auth';
import { useToast } from '../hooks/useToast';

const AccountsPayableTab = React.lazy(() => import('../components/financial/AccountsPayableTab').then(m => ({ default: m.AccountsPayableTab })));
const AccountsReceivableTab = React.lazy(() => import('../components/financial/AccountsReceivableTab').then(m => ({ default: m.AccountsReceivableTab })));
const FirstResultTab = React.lazy(() => import('../components/financial/FirstResultTab').then(m => ({ default: m.FirstResultTab })));
const SecondResultTab = React.lazy(() => import('../components/financial/SecondResultTab').then(m => ({ default: m.SecondResultTab })));
const ThirdResultTab = React.lazy(() => import('../components/financial/ThirdResultTab').then(m => ({ default: m.ThirdResultTab })));
const ControlBankingTab = React.lazy(() => import('../components/financial/ControlBankingTab').then(m => ({ default: m.ControlBankingTab })));
const ControlFiscalTab = React.lazy(() => import('../components/financial/ControlFiscalTab').then(m => ({ default: m.ControlFiscalTab })));
const FinancialManagementTab = React.lazy(() => import('../components/financial/FinancialManagementTab').then(m => ({ default: m.FinancialManagementTab })));

import { 
  calculateFirstResult, 
  calculateSecondResult, 
  calculateThirdResult, 
  isShipmentEffective,
  getShipmentCompanyFreightTotal,
  getShipmentDriverFreightBreakdown,
} from '../utils/financialCalculations';
import { calculateOperatorCommissionsByMonth } from '../utils/commissionCalculator';
import { getStandardPeriodRange, StandardPeriodFilter, getShipmentEffectiveDate, parseDateToYmd, toLocalYmd } from '../utils';
import { PeriodFilterBar } from '../components/common/PeriodFilterBar';
import { taxTransactionService } from '../services/taxTransactionService';
import { financialInvoiceService, subscribeToFinancialInvoices } from '../services/financialInvoiceService';
import {
  fetchTreasuryConfig,
  getLocalTreasuryConfig,
  subscribeToTreasuryConfig,
  type TreasuryManagementConfig,
} from '../services/treasuryManagementService';

interface FinancialPageProps {
  shipments: Shipment[];
  cargos: Cargo[];
  clients: Client[];
  users: User[];
  currentUser?: User | null;
  branches?: Branch[];
  products?: Product[];
  vehicles?: Vehicle[];
  owners?: Owner[];
  stays?: StayRecord[];
  profilePermissions?: ProfilePermissions;
  onUpdateShipmentData?: (shipmentId: string, data: Partial<Shipment>, options?: { silent?: boolean }) => Promise<void> | void;
}

const STORAGE_TRANSACTIONS_KEY = 'rodochagas_financial_transactions';
const STORAGE_ACCOUNTS_KEY = 'rodochagas_financial_bank_accounts';

const LEGACY_MOCK_TX_IDS = new Set(['tx_pay_folha_1', 'tx_pay_ti_2', 'tx_pay_gr_3']);

const isLegacyMockTransaction = (t: FinancialTransaction): boolean => {
  if (!t) return true;
  if (LEGACY_MOCK_TX_IDS.has(t.id)) return true;
  if (typeof t.id === 'string' && (t.id.startsWith('tx_pay_ship_') || t.id.startsWith('tx_rec_ship_'))) return true;
  if (String(t.supplierOrClientName || '').toLowerCase().includes('colaboradores transcunha')) return true;
  return false;
};

const INITIAL_BANK_ACCOUNTS: BankAccount[] = [];

export const FinancialPage: React.FC<FinancialPageProps> = ({
  shipments,
  cargos,
  clients,
  users,
  currentUser: _currentUser,
  branches = [],
  products = [],
  vehicles = [],
  owners = [],
  stays = [],
  profilePermissions = INITIAL_PERMISSIONS,
  onUpdateShipmentData,
}) => {
  const { showToast } = useToast();
  const isDemo = isDemoUser(_currentUser);
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') as FinancialTab | null;

  const validTabs: FinancialTab[] = [
    'payables', 
    'receivables', 
    'invoices', 
    'ofx', 
    'treasury',
    'result-1', 
    'result-2', 
    'result-3', 
    'control-fiscal',
    'control-banking'
  ];

  const activeTab: FinancialTab = (urlTab && validTabs.includes(urlTab)) ? urlTab : 'payables';

  const handleTabChange = (tab: FinancialTab) => {
    setSearchParams({ tab });
  };

  // State: Bank Accounts - Apenas saldos reais vindo do banco/integração (R$ 0,00 caso vazio)
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>(() => {
    if (isDemoUser(_currentUser)) return [];
    try {
      const saved = localStorage.getItem(STORAGE_ACCOUNTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Remove contas mockadas legadas para garantir fidelidade de saldos
          return parsed.filter((a: any) => 
            a && a.id !== 'acc_bradesco_1' && a.id !== 'acc_santander_2' && a.id !== 'acc_itau_3'
          );
        }
      }
    } catch (e) {
      console.error('Erro ao ler contas bancárias do localStorage', e);
    }
    return INITIAL_BANK_ACCOUNTS;
  });

  // Saldos bancários sincronizados via Extrato Bancário / Tesouraria (Supabase)
  const [treasuryConfig, setTreasuryConfig] = useState<TreasuryManagementConfig>(() =>
    getLocalTreasuryConfig()
  );

  useEffect(() => {
    if (isDemo) return;
    fetchTreasuryConfig().then(setTreasuryConfig);
    const unsub = subscribeToTreasuryConfig(() => {
      fetchTreasuryConfig().then(setTreasuryConfig);
    });
    return unsub;
  }, [isDemo]);

  // State: Transactions
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(() => {
    if (isDemoUser(_currentUser)) return [];
    try {
      const saved = localStorage.getItem(STORAGE_TRANSACTIONS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Remove lançamentos mockados/sintéticos legados e filtra o Contas a Pagar para manter embarques efetivados
          return parsed.filter((t: FinancialTransaction) => {
            if (isLegacyMockTransaction(t)) return false;
            if (t.type === 'payable' && shipments && shipments.length > 0) {
              let shipId = t.shipmentId;
              if (!shipId && t.description) {
                const match = t.description.match(/Embarque\s+([A-Za-z0-9\-]+)/i);
                if (match && match[1]) {
                  shipId = match[1].trim();
                }
              }
              if (shipId) {
                const ship = shipments.find(s => s.id === shipId || String((s as any).sequenceId) === String(shipId));
                if (ship) {
                  return isShipmentEffective(ship);
                }
              }
            }
            return true;
          });
        }
      }
    } catch (e) {
      console.error('Erro ao ler transações financeiras do localStorage', e);
    }

    return [];
  });

  // Notificação automática para perfil Demonstração ao acessar o módulo Financeiro
  useEffect(() => {
    if (isDemo) {
      showToast(
        'Área restrita: o módulo Financeiro contém dados particulares da empresa. O histórico e os valores reais estão ocultos para o perfil Demonstração, mas você pode visualizar todas as funções.',
        'warning',
        8000
      );
    }
  }, [isDemo, showToast]);

  // Sync to local storage
  useEffect(() => {
    if (isDemo) return;
    try {
      localStorage.setItem(STORAGE_ACCOUNTS_KEY, JSON.stringify(bankAccounts));
    } catch (e) {
      console.error(e);
    }
  }, [bankAccounts, isDemo]);

  useEffect(() => {
    if (isDemo) return;
    try {
      localStorage.setItem(STORAGE_TRANSACTIONS_KEY, JSON.stringify(transactions));
    } catch (e) {
      console.error(e);
    }
  }, [transactions, isDemo]);

  // Carrega transações compartilhadas na nuvem (Supabase row 890) e escuta em Tempo Real
  useEffect(() => {
    if (isDemo) return;
    let isMounted = true;

    const loadRemoteTransactions = async () => {
      try {
        const res = await taxTransactionService.fetchRemoteTaxTransactions();
        if (isMounted && res.success && Array.isArray(res.transactions)) {
          setTransactions(prev => {
            const txSignature = (t: FinancialTransaction) =>
              [
                t.type || '',
                String(t.description || '').trim().toLowerCase(),
                Number(t.amount || 0).toFixed(2),
                t.dueDate || '',
                t.taxType || '',
              ].join('|');

            // Deduplica os próprios registros remotos caso existam cópias criadas em paralelo pelo bug anterior (< 5s de diferença)
            const remoteById = new Map<string, FinancialTransaction>();
            const remoteBySig = new Map<string, FinancialTransaction>();
            const dedupedRemote: FinancialTransaction[] = [];

            // Prioriza registros já pagos ou com comprovante anexado
            const sortedRemote = [...res.transactions].sort((a, b) => {
              const scoreA = (a.status === FinancialTransactionStatus.Pago ? 4 : 0) + (a.receiptFileUrl ? 2 : 0) + (a.attachmentUrl ? 1 : 0);
              const scoreB = (b.status === FinancialTransactionStatus.Pago ? 4 : 0) + (b.receiptFileUrl ? 2 : 0) + (b.attachmentUrl ? 1 : 0);
              return scoreB - scoreA;
            });

            for (const t of sortedRemote) {
              if (!t || !t.id || remoteById.has(t.id)) continue;
              const sig = txSignature(t);
              const existing = remoteBySig.get(sig);
              if (existing) {
                const tsA = Date.parse(existing.createdAt || '') || 0;
                const tsB = Date.parse(t.createdAt || '') || 0;
                // Se foi criado no mesmo minuto (< 60s) com exatamente a mesma assinatura, descarta a cópia duplicada
                if (tsA > 0 && tsB > 0 && Math.abs(tsA - tsB) < 60000) {
                  continue;
                }
              }
              remoteById.set(t.id, t);
              remoteBySig.set(sig, t);
              dedupedRemote.push(t);
            }

            // Mantém transações locais que ainda não estejam na nuvem (nem por ID nem por assinatura idêntica)
            const merged = [...dedupedRemote];
            prev.forEach(p => {
              if (!p || !p.id) return;
              if (remoteById.has(p.id)) return;
              if (remoteBySig.has(txSignature(p))) return;
              merged.push(p);
            });
            return merged;
          });
        }
      } catch (err) {
        console.warn('[FinancialPage] Erro ao sincronizar tributos remotos:', err);
      }
    };

    loadRemoteTransactions();

    // Sincronização em tempo real instantânea (WebSocket Broadcast + Postgres Changes)
    const unsubscribe = taxTransactionService.subscribeToTaxTransactions(() => {
      loadRemoteTransactions();
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Financial Handlers
  const handleAddTransaction = (t: Omit<FinancialTransaction, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    const alreadyPersistedId = typeof (t as any)?.id === 'string' && (t as any).id.trim() !== '' ? (t as any).id.trim() : '';
    const isTax = (t as any).taxType || (t.category && t.category.toLowerCase().includes('imposto'));
    const prefix = isTax ? 'tax' : 'tx';
    const newTx: FinancialTransaction = {
      ...t,
      id: alreadyPersistedId || `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      createdAt: (t as any)?.createdAt || new Date().toISOString()
    };
    setTransactions(prev => {
      if (prev.some(item => item.id === newTx.id)) {
        return prev.map(item => item.id === newTx.id ? newTx : item);
      }
      return [newTx, ...prev];
    });

    // Só persiste na nuvem se ainda NÃO veio salvo do taxTransactionService (evita gravar 2 cópias com IDs diferentes!)
    if (!alreadyPersistedId) {
      taxTransactionService.saveTaxTransaction(newTx, _currentUser).catch(err => {
        console.warn('[FinancialPage] Erro ao persistir transação na nuvem:', err);
      });
    }
  };

  const handleUpdateStatus = (id: string, status: FinancialTransactionStatus) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    const paymentDate = status === FinancialTransactionStatus.Pago ? new Date().toISOString().split('T')[0] : undefined;
    setTransactions(prev => prev.map(t => {
      if (t.id === id) {
        return {
          ...t,
          status,
          paymentDate
        };
      }
      return t;
    }));

    // Sincroniza atualização de status na nuvem e em tempo real
    taxTransactionService.updateTaxTransaction(id, { status, paymentDate }).catch(err => {
      console.warn('[FinancialPage] Erro ao atualizar status na nuvem:', err);
    });
  };

  const handleUpdateTransaction = (id: string, updates: Partial<FinancialTransaction>) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    setTransactions(prev => prev.map(t => {
      if (t.id === id) {
        return {
          ...t,
          ...updates
        };
      }
      return t;
    }));

    // Sincroniza campos atualizados na nuvem e em tempo real
    taxTransactionService.updateTaxTransaction(id, updates).catch(err => {
      console.warn('[FinancialPage] Erro ao atualizar transação na nuvem:', err);
    });
  };

  const handleDeleteTransaction = (id: string) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    setTransactions(prev => prev.filter(t => t.id !== id));

    // Exclui na nuvem Supabase e propaga para todos os usuários
    taxTransactionService.deleteTaxTransaction(id).catch(err => {
      console.warn('[FinancialPage] Erro ao excluir transação na nuvem:', err);
    });
  };

  const handleAddBankAccount = (acc: Omit<BankAccount, 'id' | 'createdAt'>) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    const newAcc: BankAccount = {
      ...acc,
      id: `acc_${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    setBankAccounts(prev => [...prev, newAcc]);
  };

  const handleUpdateAccountBalance = (id: string, newBalance: number) => {
    if (isDemo) {
      showToast('Acesso restrito: alterações financeiras não são permitidas no perfil Demonstração.', 'warning');
      return;
    }
    setBankAccounts(prev => prev.map(a => a.id === id ? { ...a, currentBalance: newBalance } : a));
  };

  // Dados efetivos: no perfil Demonstração, oculta históricos e registros particulares da empresa mantendo todas as funções visíveis
  const effectiveTransactions = isDemo ? [] : transactions;
  const effectiveBankAccounts = isDemo ? [] : bankAccounts;
  const effectiveShipments = isDemo ? [] : shipments;
  const effectiveCargos = isDemo ? [] : cargos;
  const effectiveClients = isDemo ? [] : clients;
  const effectiveUsers = isDemo ? [] : users;
  const effectiveBranches = isDemo ? [] : branches;
  const effectiveProducts = isDemo ? [] : products;
  const effectiveVehicles = isDemo ? [] : vehicles;
  const effectiveOwners = isDemo ? [] : owners;
  const effectiveStays = isDemo ? [] : stays;

  // State: Notas Fiscais (Invoices) do Contas a Pagar
  const [invoices, setInvoices] = useState<FinancialInvoice[]>([]);

  useEffect(() => {
    if (isDemo) {
      setInvoices([]);
      return;
    }
    let mounted = true;
    const loadInvoices = () => {
      void financialInvoiceService.getInvoices(users).then(data => {
        if (mounted && Array.isArray(data)) {
          setInvoices(data);
        }
      }).catch(() => {});
    };
    loadInvoices();
    const unsub = subscribeToFinancialInvoices(loadInvoices);
    return () => {
      mounted = false;
      unsub();
    };
  }, [isDemo, users]);

  // Filtro de período global do Módulo Financeiro (fixado ao navegar entre todas as abas)
  const [summaryPeriod, setSummaryPeriod] = useState<StandardPeriodFilter>(() => {
    try {
      const saved = sessionStorage.getItem('rodochagas_fin_period_v1') as StandardPeriodFilter | null;
      if (saved && ['todos', 'ano', 'hoje', 'semana', 'mes', 'mes_anterior', 'personalizado'].includes(saved)) {
        return saved;
      }
    } catch {}
    return 'mes';
  });
  const [summaryCustomStart, setSummaryCustomStart] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem('rodochagas_fin_custom_start_v1');
      if (saved) return saved;
    } catch {}
    const now = new Date();
    return toLocalYmd(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [summaryCustomEnd, setSummaryCustomEnd] = useState<string>(() => {
    try {
      const saved = sessionStorage.getItem('rodochagas_fin_custom_end_v1');
      if (saved) return saved;
    } catch {}
    return toLocalYmd(new Date());
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('rodochagas_fin_period_v1', summaryPeriod);
      sessionStorage.setItem('rodochagas_fin_custom_start_v1', summaryCustomStart);
      sessionStorage.setItem('rodochagas_fin_custom_end_v1', summaryCustomEnd);
    } catch {}
  }, [summaryPeriod, summaryCustomStart, summaryCustomEnd]);

  const summaryDateRange = useMemo<{ startDate: string | null; endDate: string | null }>(() => {
    return getStandardPeriodRange(summaryPeriod, summaryCustomStart, summaryCustomEnd);
  }, [summaryPeriod, summaryCustomStart, summaryCustomEnd]);

  // Hidratação leve em segundo plano apenas para embarques ATIVOS (não finalizados)
  // que ainda não têm documents.cte_number gravado (evita baixar 25 PDFs antigos e causar 25 re-renders)
  const hydratedCteIdsRef = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    if (isDemo || !onUpdateShipmentData || !shipments || shipments.length === 0) return;
    let cancelled = false;

    const candidates = shipments
      .filter(s => {
        if (!isShipmentEffective(s) || s.status === ShipmentStatus.Finalizado) return false;
        if (hydratedCteIdsRef.current.has(s.id)) return false;
        const hasSavedCte = Boolean(
          (s.cteNumber && s.cteNumber.trim() && s.cteNumber !== '-') ||
          ((s.documents as any)?.cte_number && String((s.documents as any).cte_number).trim() && String((s.documents as any).cte_number) !== '-')
        );
        if (hasSavedCte) return false;
        const docs: any = s.documents || {};
        const cteUrls = docs['CT-e'] || docs['CTE'] || docs['Documentação Fiscal'];
        return Array.isArray(cteUrls) ? cteUrls.length > 0 : Boolean(typeof cteUrls === 'string' && cteUrls.trim());
      })
      .slice(0, 5);

    if (candidates.length === 0) return;

    const runHydration = async () => {
      const { extractCteNumbersFromShipmentUrls } = await import('../utils/ctePdfExtractor');
      for (const s of candidates) {
        if (cancelled) break;
        hydratedCteIdsRef.current.add(s.id);
        const docs: any = s.documents || {};
        const rawUrls = docs['CT-e'] || docs['CTE'] || docs['Documentação Fiscal'];
        const urls = (Array.isArray(rawUrls) ? rawUrls : [rawUrls]).filter(
          (u: any) => typeof u === 'string' && u.startsWith('http')
        );
        if (urls.length === 0) continue;

        try {
          const info = await extractCteNumbersFromShipmentUrls(urls);
          if (cancelled || !info.cteNumber) continue;
          const nextDocs = {
            ...docs,
            cte_number: info.cteNumber,
            ...(info.emissionDate && !docs.cte_emission_date ? { cte_emission_date: info.emissionDate } : {}),
          };
          await onUpdateShipmentData(
            s.id,
            {
              cteNumber: info.cteNumber,
              ...(info.emissionDate && !s.cteEmissionDate ? { cteEmissionDate: info.emissionDate } : {}),
              documents: nextDocs,
            },
            { silent: true }
          );
        } catch {}
      }
    };

    void runHydration();
    return () => {
      cancelled = true;
    };
  }, [isDemo, shipments, onUpdateShipmentData]);

  // Comissões de operadores pré-calculadas UMA única vez e compartilhadas entre cabeçalho e Contas a Pagar
  const precomputedOperatorCommissions = useMemo(() => {
    if (isDemo) return [];
    return calculateOperatorCommissionsByMonth(
      effectiveShipments,
      effectiveCargos,
      effectiveUsers,
      effectiveStays,
      effectiveBranches
    );
  }, [isDemo, effectiveShipments, effectiveCargos, effectiveUsers, effectiveStays, effectiveBranches]);

  // High level Financial KPIs
  const summaryKpis = useMemo(() => {
    const treasuryBankTotal = isDemo
      ? 0
      : (treasuryConfig.bankAccounts || []).reduce((sum, b) => sum + (Number(b.balance) || 0), 0);
    const legacyBankTotal = bankAccounts.reduce((sum, a) => sum + (a.active ? a.currentBalance : 0), 0);
    const totalBankBalance = treasuryBankTotal !== 0 ? treasuryBankTotal : legacyBankTotal;

    const isInSummaryRange = (dateStr?: string | null) => {
      if (!summaryDateRange.startDate && !summaryDateRange.endDate) return true;
      const ymd = dateStr ? (parseDateToYmd(dateStr) || String(dateStr).slice(0, 10)) : '';
      if (!ymd) return false;
      if (summaryDateRange.startDate && ymd < summaryDateRange.startDate) return false;
      if (summaryDateRange.endDate && ymd > summaryDateRange.endDate) return false;
      return true;
    };

    const cargoMap = new Map(cargos.map(c => [c.id, c]));
    let cteReceivableOverrides: Record<string, string> = {};
    try {
      const savedOverrides = localStorage.getItem('rodochagas_cte_receivables_status_v1');
      if (savedOverrides) cteReceivableOverrides = JSON.parse(savedOverrides);
    } catch {}

    // 1. A RECEBER: Todo Frete Empresa dos embarques efetivados que NÃO foram finalizados
    //    RECEBIDO: Todo Frete Empresa dos embarques finalizados
    let billedCompanyFreightReceivable = 0;
    let receivedCompanyFreight = 0;
    // 2. A PAGAR (parte 1): Todo Frete Motorista dos embarques efetivados não finalizados (abatendo adiantamento já pago)
    //    PAGO: Adiantamentos já pagos + Frete Motorista total dos embarques com saldo pago / Finalizados
    let driverFreightPayable = 0;
    let driverFreightPaid = 0;

    for (const s of shipments) {
      if (!isShipmentEffective(s)) continue;
      const sDate = getShipmentEffectiveDate(s) || (s.scheduledDate ? parseDateToYmd(s.scheduledDate) : null) || s.createdAt?.split('T')[0];
      if (!isInSummaryRange(sDate)) continue;

      const cargo = cargoMap.get(s.cargoId);
      const companyFreightTotal = getShipmentCompanyFreightTotal(s, cargo);

      const overrideStatus = cteReceivableOverrides[s.id];
      const isReceivablePaid =
        overrideStatus === 'Recebido' ||
        (s.status === ShipmentStatus.Finalizado && overrideStatus !== 'Pendente' && overrideStatus !== 'Atrasado');

      if (!isReceivablePaid) {
        billedCompanyFreightReceivable += companyFreightTotal;
      } else {
        receivedCompanyFreight += companyFreightTotal;
      }

      const driverBreakdown = getShipmentDriverFreightBreakdown(s, cargo);
      driverFreightPayable += driverBreakdown.remainingPayable;
      driverFreightPaid += driverBreakdown.paidAmount;
    }

    const manualReceivables = transactions
      .filter(t => t.type === 'receivable' && !t.id.startsWith('tx_rec_ship_') && t.status !== FinancialTransactionStatus.Cancelado && t.status !== FinancialTransactionStatus.Pago && t.status !== FinancialTransactionStatus.Recebido && isInSummaryRange(t.dueDate || t.paymentDate || t.createdAt))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const manualReceived = transactions
      .filter(t => t.type === 'receivable' && !t.id.startsWith('tx_rec_ship_') && (t.status === FinancialTransactionStatus.Pago || t.status === FinancialTransactionStatus.Recebido) && isInSummaryRange(t.paymentDate || t.dueDate || t.createdAt))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const pendingReceivables = billedCompanyFreightReceivable + manualReceivables;
    const totalReceived = receivedCompanyFreight + manualReceived;

    // 2. A PAGAR (parte 2): Todas as demais contas do Contas a Pagar (lançamentos avulsos/tributos, Notas Fiscais e Folha de Pagamento)
    const manualAndTaxPayables = transactions
      .filter(t => t.type === 'payable' && !t.id.startsWith('tx_pay_ship_') && t.status !== FinancialTransactionStatus.Cancelado && t.status !== FinancialTransactionStatus.Pago && !t.receiptFileUrl && isInSummaryRange(t.dueDate || t.paymentDate || t.createdAt))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const manualAndTaxPaid = transactions
      .filter(t => t.type === 'payable' && !t.id.startsWith('tx_pay_ship_') && t.status !== FinancialTransactionStatus.Cancelado && (t.status === FinancialTransactionStatus.Pago || Boolean(t.receiptFileUrl)) && isInSummaryRange(t.paymentDate || t.dueDate || t.createdAt))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const pendingInvoicesPayable = invoices
      .filter(inv => inv.status !== 'Pago' && inv.status !== 'Cancelado' && !(inv as any).receiptFileUrl && isInSummaryRange(inv.dueDate || inv.issueDate || inv.createdAt))
      .reduce((sum, inv) => sum + (Number(inv.payableAmount ?? inv.totalAmount) || 0), 0);

    const paidInvoices = invoices
      .filter(inv => inv.status !== 'Cancelado' && (inv.status === 'Pago' || Boolean((inv as any).receiptFileUrl)) && isInSummaryRange((inv as any).paymentDate || inv.dueDate || inv.issueDate || inv.createdAt))
      .reduce((sum, inv) => sum + (Number(inv.payableAmount ?? inv.totalAmount) || 0), 0);

    let payrollPayable = 0;
    let payrollPaid = 0;
    try {
      const readJson = (key: string, fallback: any) => {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      };

      const excludedUsers = new Set<string>(readJson('rodochagas_payroll_excluded_users', []));
      const payrollDocs: Record<string, any> = readJson('rodochagas_payroll_docs_v2', {});
      const startYm = summaryDateRange.startDate ? summaryDateRange.startDate.slice(0, 7) : null;
      const endYm = summaryDateRange.endDate ? summaryDateRange.endDate.slice(0, 7) : null;
      const refMonthKey = endYm || toLocalYmd(new Date()).slice(0, 7);

      const isMonthInRange = (mk?: string) => {
        if (!mk) return !startYm && !endYm;
        if (startYm && mk < startYm) return false;
        if (endYm && mk > endYm) return false;
        return true;
      };

      const isUserPayrollPaid = (userId: string, monthKey: string) => {
        const doc = payrollDocs[`${userId}_${monthKey}`];
        return Boolean(doc?.isPaid || doc?.isCompleted || doc?.receiptFileUrl);
      };

      const accumulateUserMap = (key: string) => {
        const parsed = readJson(key, {});
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        for (const [userId, v] of Object.entries(parsed)) {
          if (excludedUsers.has(userId)) continue;
          const val = Number(v) || 0;
          if (isUserPayrollPaid(userId, refMonthKey)) {
            payrollPaid += val;
          } else {
            payrollPayable += val;
          }
        }
      };

      accumulateUserMap('rodochagas_payroll_salaries');
      accumulateUserMap('rodochagas_payroll_commissions');
      accumulateUserMap('rodochagas_payroll_taxes');

      const advanceItems = readJson('rodochagas_payroll_advance_items_v1', []);
      if (Array.isArray(advanceItems)) {
        for (const item of advanceItems) {
          if (!item) continue;
          if (item.userId && excludedUsers.has(item.userId)) continue;

          if (item.receiptFileUrl) {
            const mk = item.startMonthKey || (item.issueDate ? String(item.issueDate).slice(0, 7) : refMonthKey);
            if (isMonthInRange(mk) || isInSummaryRange(item.issueDate)) {
              payrollPaid += Number(item.amount ?? item.value) || 0;
            }
            continue;
          }

          if (Array.isArray(item.installments) && item.installments.length > 0) {
            for (const inst of item.installments) {
              if (!inst) continue;
              const mk = inst.monthKey || item.startMonthKey || refMonthKey;
              if (!isMonthInRange(mk)) continue;
              const val = Number(inst.amount) || 0;
              if (inst.isSettled || (item.userId && isUserPayrollPaid(item.userId, mk))) {
                payrollPaid += val;
              } else {
                payrollPayable += val;
              }
            }
          } else {
            const mk = item.startMonthKey || (item.issueDate ? String(item.issueDate).slice(0, 7) : refMonthKey);
            if (!isMonthInRange(mk)) continue;
            const val = Number(item.amount ?? item.value) || 0;
            if (item.userId && isUserPayrollPaid(item.userId, mk)) {
              payrollPaid += val;
            } else {
              payrollPayable += val;
            }
          }
        }
      }
      // Comissões de operadores (pré-calculadas uma única vez acima):
      // - Mês corrente: entra em "A PAGAR" (Pendente)
      // - Após virar o mês (meses anteriores): passa automaticamente para "PAGO"
      const settledCommTxIds = new Set(
        transactions
          .filter(t => t.type === 'payable' && t.status === FinancialTransactionStatus.Pago)
          .map(t => t.id)
      );
      for (const comm of precomputedOperatorCommissions) {
        if (!isInSummaryRange(comm.dueDate)) continue;
        const isPaidComm =
          comm.isPaid ||
          isUserPayrollPaid(comm.userId, comm.monthKey) ||
          settledCommTxIds.has(comm.id);
        if (isPaidComm) {
          payrollPaid += comm.amount;
        } else {
          payrollPayable += comm.amount;
        }
      }
    } catch {}

    const pendingPayables = driverFreightPayable + manualAndTaxPayables + pendingInvoicesPayable + payrollPayable;
    const totalPaid = driverFreightPaid + manualAndTaxPaid + paidInvoices + payrollPaid;

    const projectedCashBalance = totalBankBalance + pendingReceivables - pendingPayables;

    return {
      totalBankBalance,
      pendingReceivables,
      totalReceived,
      pendingPayables,
      totalPaid,
      projectedCashBalance
    };
  }, [bankAccounts, treasuryConfig, transactions, shipments, cargos, precomputedOperatorCommissions, invoices, summaryDateRange, isDemo]);

  // Cálculos pesados executados SOB DEMANDA apenas quando a respectiva aba estiver ativa
  const needsDreCalc = activeTab === 'result-1' || activeTab === 'result-2' || activeTab === 'result-3';

  const firstLevelResult = useMemo(() => {
    if (!needsDreCalc) {
      return {
        totalGrossRevenue: 0, totalTaxes: 0, netRevenue: 0, totalDriverCosts: 0, totalTollCosts: 0,
        contributionMargin: 0, contributionMarginPercent: 0, totalTonnage: 0, shipmentCount: 0,
      };
    }
    return calculateFirstResult(effectiveShipments, effectiveCargos, effectiveStays, effectiveUsers);
  }, [needsDreCalc, effectiveShipments, effectiveCargos, effectiveStays, effectiveUsers]);

  const secondLevelResult = useMemo(() => {
    if (activeTab !== 'result-2' && activeTab !== 'result-3') {
      return {
        ...firstLevelResult,
        personnelExpenses: 0, operationalExpenses: 0, administrativeExpenses: 0,
        totalOperatingExpenses: 0, operatingResult: 0, operatingMarginPercent: 0,
      };
    }
    return calculateSecondResult(firstLevelResult, effectiveTransactions);
  }, [activeTab, firstLevelResult, effectiveTransactions]);

  const thirdLevelResult = useMemo(() => {
    if (activeTab !== 'result-3') {
      return {
        ...secondLevelResult,
        financialExpenses: 0, financialIncomes: 0, ebitda: 0, netResult: 0, netMarginPercent: 0,
        projectedReceivables30d: 0, projectedPayables30d: 0, projectedCashFlow30d: 0,
      };
    }
    return calculateThirdResult(secondLevelResult, effectiveTransactions);
  }, [activeTab, secondLevelResult, effectiveTransactions]);

  // Tab definitions filtered by granular user/profile permissions
  // Conciliação Bancária OFX foi unificada dentro de Controladoria Bancária
  const allTabsConfig: { id: FinancialTab; label: string; icon: React.ElementType; badge?: string; group?: string }[] = [
    { id: 'payables', label: 'Contas a Pagar', icon: ArrowDownCircle },
    { id: 'receivables', label: 'Contas a Receber', icon: ArrowUpCircle },
    { id: 'result-1', label: '1º Resultado', icon: PieChart },
    { id: 'result-2', label: '2º Resultado', icon: Layers },
    { id: 'result-3', label: '3º Resultado', icon: TrendingUp },
    { id: 'control-fiscal', label: 'Controladoria Fiscal', icon: ShieldCheck, badge: 'Apólices & Docs', group: 'Controladoria' },
    { id: 'control-banking', label: 'Controladoria Bancária', icon: Landmark, badge: 'OFX', group: 'Controladoria' }
  ];

  const canAccessOfx = useMemo(() => {
    if (!_currentUser) return true;
    return (
      can('read', _currentUser, 'financial-ofx', profilePermissions) ||
      can('read', _currentUser, 'financial-control-banking', profilePermissions)
    );
  }, [_currentUser, profilePermissions]);

  const tabsConfig = useMemo(() => {
    if (!_currentUser) return allTabsConfig;
    return allTabsConfig.filter(tab => {
      const pageKey = `financial-${tab.id}` as Page;
      if (can('read', _currentUser, pageKey, profilePermissions)) return true;
      if (tab.id === 'control-banking' && can('read', _currentUser, 'financial-ofx', profilePermissions)) {
        return true;
      }
      if (tab.id === 'treasury') {
        return (
          can('read', _currentUser, 'financial-payables', profilePermissions) ||
          can('read', _currentUser, 'financial-result-1', profilePermissions)
        );
      }
      return false;
    });
  }, [_currentUser, profilePermissions]);

  useEffect(() => {
    if (activeTab === 'treasury') return;
    // Links legados ?tab=ofx continuam abrindo Controladoria Bancária direto na sub-aba OFX
    if (activeTab === 'ofx' && canAccessOfx) return;
    if (tabsConfig.length > 0 && !tabsConfig.some(t => t.id === activeTab)) {
      handleTabChange(tabsConfig[0].id);
    }
  }, [tabsConfig, activeTab, canAccessOfx]);

  // Proteção em profundidade: somente Administrador do Sistema e Desenvolvedor podem visualizar o Financeiro
  if (!canAccessFinancialModule(_currentUser)) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 rounded-3xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-lg text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900 dark:text-white">Acesso Restrito</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          O módulo <strong>Financeiro</strong> é exclusivo para os perfis <strong>Administrador do Sistema</strong> e <strong>Desenvolvedor</strong>.
        </p>
      </div>
    );
  }

  const tabSuspenseFallback = (
    <div className="flex items-center justify-center py-16 gap-3 text-slate-400">
      <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      <span className="text-sm font-semibold">Carregando aba...</span>
    </div>
  );

  // Janela totalmente independente para Gestão Financeira / Tesouraria (sem o banner e sem a barra de subjanelas do Financeiro)
  if (activeTab === 'treasury') {
    return (
      <div className="space-y-6">
        <React.Suspense fallback={tabSuspenseFallback}>
          <FinancialManagementTab
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            clients={effectiveClients}
            transactions={effectiveTransactions}
            users={effectiveUsers}
            branches={effectiveBranches}
            stays={effectiveStays}
            currentUser={_currentUser}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        </React.Suspense>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Banner / Header with Gradient Glassmorphism */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 border border-blue-900/40 p-6 sm:p-8 shadow-2xl text-white">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-3">
              <div className="p-3 bg-gradient-to-tr from-blue-600 to-sky-500 rounded-2xl shadow-lg shadow-blue-500/30">
                <DollarSign className="w-8 h-8 text-white" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                  Módulo Financeiro & Controladoria
                </h1>
                <p className="text-sm text-slate-300 mt-0.5">
                  Gestão integrada de contas a pagar, receber, conciliação OFX, DREs em 3 níveis e controladoria fiscal e bancária.
                </p>
              </div>
            </div>
          </div>

          {/* Quick Realtime Interactive KPI Badges + Filtro de Período */}
          <div className="flex flex-col gap-2">
            <PeriodFilterBar
              variant="dark"
              includeAll
              value={summaryPeriod}
              onChange={setSummaryPeriod}
              customStartDate={summaryCustomStart}
              customEndDate={summaryCustomEnd}
              onCustomStartChange={setSummaryCustomStart}
              onCustomEndChange={setSummaryCustomEnd}
              startDate={summaryDateRange.startDate}
              endDate={summaryDateRange.endDate}
            />

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 bg-white/5 border border-white/10 rounded-2xl p-2 backdrop-blur-md">
            <button
              type="button"
              onClick={() => handleTabChange('control-banking')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 transition-all duration-200 cursor-pointer group"
              title="Abrir Controladoria Bancária"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-emerald-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Saldo Bancário
              </span>
              <span className="text-base sm:text-lg font-black text-emerald-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.totalBankBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('receivables')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 border-l border-white/10 transition-all duration-200 cursor-pointer group"
              title="Abrir Contas a Receber"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-sky-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                A Receber
              </span>
              <span className="text-base sm:text-lg font-black text-sky-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.pendingReceivables.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('receivables')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 sm:border-l border-white/10 transition-all duration-200 cursor-pointer group"
              title="Ver Títulos Recebidos em Contas a Receber"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-teal-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
                Recebido
              </span>
              <span className="text-base sm:text-lg font-black text-teal-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.totalReceived.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('payables')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 sm:border-l border-white/10 transition-all duration-200 cursor-pointer group"
              title="Abrir Contas a Pagar"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-rose-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                A Pagar
              </span>
              <span className="text-base sm:text-lg font-black text-rose-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.pendingPayables.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('payables')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 sm:border-l border-white/10 transition-all duration-200 cursor-pointer group"
              title="Ver Títulos Pagos em Contas a Pagar"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-orange-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                Pago
              </span>
              <span className="text-base sm:text-lg font-black text-orange-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.totalPaid.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleTabChange('result-3')}
              className="text-left px-3.5 py-2 rounded-xl hover:bg-white/10 border-l border-white/10 transition-all duration-200 cursor-pointer group"
              title="Abrir 3º Resultado Financeiro"
            >
              <span className="text-[11px] font-semibold text-slate-400 group-hover:text-amber-300 flex items-center gap-1.5 uppercase tracking-wider transition-colors">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Saldo Projetado
              </span>
              <span className="text-base sm:text-lg font-black text-amber-400 block mt-0.5">
                {isDemo ? 'R$ ••••••' : `R$ ${summaryKpis.projectedCashBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
              </span>
            </button>
            </div>
          </div>
        </div>

        {/* Tab Selector Navigation Bar */}
        <div className="mt-8 pt-5 border-t border-slate-700/60 flex items-center justify-start overflow-x-auto gap-2 scrollbar-none pb-1">
          {tabsConfig.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id || (tab.id === 'control-banking' && activeTab === 'ofx');
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all duration-200 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/40 scale-[1.02]'
                    : 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/5'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-400/20 text-sky-300 border border-sky-400/30">
                    {tab.badge}
                  </span>
                )}
                {tab.group && (
                  <span className="hidden xl:inline text-[10px] uppercase font-bold text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded">
                    {tab.group}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Aviso de Área Restrita para Perfil Demonstração */}
      {isDemo && (
        <div className="rounded-2xl border border-amber-300/70 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/40 p-4 flex items-start gap-3 shadow-sm">
          <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Campo Restrito — Dados Particulares da Empresa
            </h2>
            <p className="text-xs sm:text-sm text-amber-800 dark:text-amber-300/90 leading-relaxed">
              O módulo <strong>Financeiro</strong> contém informações e históricos particulares da empresa. No perfil <strong>Demonstração</strong>, você pode navegar e visualizar todas as funções, abas e ferramentas disponíveis, porém o histórico de lançamentos, saldos e registros financeiros reais permanece oculto.
            </p>
          </div>
        </div>
      )}

      {/* Tab Content Display */}
      <div className="transition-all duration-200">
        <React.Suspense fallback={tabSuspenseFallback}>
        {(activeTab === 'payables' || activeTab === 'invoices') && (
          <AccountsPayableTab
            transactions={effectiveTransactions}
            onAddTransaction={handleAddTransaction}
            onUpdateStatus={handleUpdateStatus}
            onUpdateTransaction={handleUpdateTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            clients={effectiveClients}
            users={effectiveUsers}
            branches={effectiveBranches}
            stays={effectiveStays}
            precomputedOperatorCommissions={precomputedOperatorCommissions}
            currentUser={_currentUser}
            initialSection={urlTab === 'invoices' ? 'invoices' : 'all'}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        )}

        {activeTab === 'receivables' && (
          <AccountsReceivableTab
            transactions={effectiveTransactions}
            onAddTransaction={handleAddTransaction}
            onUpdateStatus={handleUpdateStatus}
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            clients={effectiveClients}
            users={effectiveUsers}
            currentUser={_currentUser}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        )}

        {activeTab === 'result-1' && (
          <FirstResultTab
            data={firstLevelResult}
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            clients={effectiveClients}
            users={effectiveUsers}
            branches={effectiveBranches}
            stays={effectiveStays}
            currentUser={_currentUser}
            onUpdateShipmentData={onUpdateShipmentData}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        )}

        {activeTab === 'result-2' && (
          <SecondResultTab
            data={secondLevelResult}
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            transactions={effectiveTransactions}
            users={effectiveUsers}
            branches={effectiveBranches}
            stays={effectiveStays}
            onUpdateShipmentData={onUpdateShipmentData}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        )}

        {activeTab === 'result-3' && (
          <ThirdResultTab
            data={thirdLevelResult}
            shipments={effectiveShipments}
            cargos={effectiveCargos}
            transactions={effectiveTransactions}
            sharedPeriodFilter={summaryPeriod}
            sharedCustomStartDate={summaryCustomStart}
            sharedCustomEndDate={summaryCustomEnd}
            onSharedPeriodFilterChange={setSummaryPeriod}
            onSharedCustomStartDateChange={setSummaryCustomStart}
            onSharedCustomEndDateChange={setSummaryCustomEnd}
          />
        )}

        {activeTab === 'control-fiscal' && (
          <ControlFiscalTab
            branches={effectiveBranches}
            clients={effectiveClients}
            currentUser={_currentUser}
          />
        )}

        {(activeTab === 'control-banking' || activeTab === 'ofx') && (
          <ControlBankingTab
            accounts={effectiveBankAccounts}
            onAddAccount={handleAddBankAccount}
            onUpdateAccountBalance={handleUpdateAccountBalance}
            initialSubTab={activeTab === 'ofx' ? 'ofx' : 'accounts'}
            canAccessOfx={canAccessOfx}
            transactions={effectiveTransactions}
            currentUser={_currentUser}
            onUpdateTransaction={handleUpdateTransaction}
            onAddTransaction={handleAddTransaction}
            onReconcileTransaction={(ofxId) => {
              console.log('Reconciled OFX trn:', ofxId);
            }}
          />
        )}
        </React.Suspense>
      </div>
    </div>
  );
};

export default FinancialPage;
