import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { ProfilePermissions, Page, CrudPermissions, User, FeaturePermissionKey } from '../types';
import { UserProfile } from '../types';
import { DEFAULT_FEATURE_PERMISSIONS, INITIAL_PERMISSIONS } from '../auth';
import { Search, ShieldCheck, CheckCircle2, RotateCcw } from 'lucide-react';

interface PermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveProfilePermissions: (permissions: ProfilePermissions) => void;
  onSaveUserPermissions: (
    userId: string,
    customPermissions: { [key in Page]?: CrudPermissions },
    featurePermissions?: Partial<Record<FeaturePermissionKey, boolean>>
  ) => void;
  permissions: ProfilePermissions;
  users: User[];
}

const PAGE_NAMES: Record<Page, string> = {
  'dashboard': 'Dashboard',
  'clients': 'Clientes',
  'owners': 'Proprietários',
  'embarcadores': 'Embarcadores',
  'drivers': 'Motoristas',
  'vehicles': 'Veículos',
  'loads': 'Cargas (Cadastro)',
  'products': 'Produtos',
  'shippers-receivers': 'Expedidor/Recebedor',
  'shipments': 'Embarques',
  'shipment-history': 'Histórico de Embarques',
  'load-history': 'Histórico de Cargas',
  'financial': 'Financeiro',
  'financial-payables': 'Financeiro — Contas a Pagar',
  'financial-receivables': 'Financeiro — Contas a Receber',
  'financial-invoices': 'Financeiro — Notas Fiscais',
  'financial-ofx': 'Financeiro — Conciliação OFX',
  'financial-treasury': 'Financeiro — Gestão / Tesouraria',
  'financial-result-1': 'Financeiro — 1º Resultado',
  'financial-result-2': 'Financeiro — 2º Resultado',
  'financial-result-3': 'Financeiro — 3º Resultado',
  'financial-control-shipments': 'Financeiro — Controladoria Embarques',
  'financial-control-banking': 'Financeiro — Controladoria Bancária',
  'financial-control-fiscal': 'Financeiro — Controladoria Fiscal',
  'reports': 'Relatórios',
  'operational-loads': 'Oportunidades de Carga',
  'operational-map': 'Mapa Operacional',
  'users-register': 'Gerenciar Usuários',
  'commissions': 'Comissões',
  'appearance': 'Aparência',
  'layover-calculator': 'Cálculo de Estadias',
  'freight-quote': 'Cotação de Frete',
  'ai-assistant': 'Assistente de IA',
  'tools-history': 'Histórico de Ferramentas',
  'freight-offers-history': 'Histórico de Ofertas',
  'branches': 'Filiais',
  'system-monitor': 'Monitoramento do Sistema',
  'operational-intelligence': 'Inteligência Operacional',
  'whatsapp': 'Mensageiro WhatsApp',
  'messenger': 'Mensageiro WhatsApp',
  'corporate-email': 'E-mail Corporativo',
  'webmail-window': 'Webmail Corporativo',
};

const CATEGORIES = [
  { name: 'Painel Principal', pages: ['dashboard'] as Page[] },
  { name: 'Operacional', pages: ['loads', 'shipments', 'operational-map', 'shipment-history', 'load-history', 'operational-loads'] as Page[] },
  { name: 'Relatórios', pages: ['reports'] as Page[] },
  { name: 'Cadastros', pages: ['clients', 'owners', 'embarcadores', 'drivers', 'vehicles', 'products', 'shippers-receivers', 'users-register', 'branches'] as Page[] },
  { name: 'Configurações', pages: ['appearance'] as Page[] },
  { name: 'Ferramentas', pages: ['operational-intelligence', 'layover-calculator', 'freight-quote', 'ai-assistant', 'freight-offers-history', 'tools-history', 'whatsapp', 'corporate-email', 'system-monitor'] as Page[] },
];

const READ_ONLY_PAGES = [
  'dashboard', 'reports', 'appearance', 'ai-assistant',
  'operational-map', 'shipment-history', 'load-history',
  'tools-history', 'freight-offers-history', 'system-monitor', 'operational-intelligence'
] as Page[];

const PERMISSION_NAMES: Record<keyof CrudPermissions, string> = {
  read: 'Acessar',
  create: 'Criar',
  update: 'Editar',
  delete: 'Excluir',
};

const FEATURE_GROUPS: {
  title: string;
  description: string;
  items: { key: FeaturePermissionKey; label: string; hint: string }[];
}[] = [
  {
    title: 'Embarques — Transição de Status (Etapa a Etapa)',
    description: 'Defina exatamente quais etapas do embarque o perfil ou usuário pode aprovar e avançar',
    items: [
      { key: 'shipments.transition.pendente_to_seguradora', label: 'Pendente → Ag. Seguradora (Aprovar Ordem)', hint: 'Autorizar ordem de carregamento pendente' },
      { key: 'shipments.transition.seguradora_to_precadastro', label: 'Ag. Seguradora → Pré-cadastro', hint: 'Avançar da seguradora para pré-cadastro' },
      { key: 'shipments.transition.precadastro_to_carregamento', label: 'Pré-cadastro → Ag. Carregamento', hint: 'Liberar cadastro para carregamento' },
      { key: 'shipments.transition.carregamento_to_nota', label: 'Ag. Carregamento → Ag. Nota', hint: 'Registrar carregamento e avançar para nota' },
      { key: 'shipments.transition.nota_to_adiantamento', label: 'Ag. Nota → Ag. Adiantamento', hint: 'Anexar NF/CT-e e enviar para adiantamento' },
      { key: 'shipments.transition.adiantamento_to_agendamento', label: 'Ag. Adiantamento → Ag. Agendamento', hint: 'Confirmar adiantamento e enviar para agendamento' },
      { key: 'shipments.transition.agendamento_to_descarga', label: 'Ag. Agendamento → Ag. Descarga', hint: 'Confirmar agendamento para descarga' },
      { key: 'shipments.transition.descarga_to_saldo', label: 'Ag. Descarga → Ag. Saldo', hint: 'Registrar descarga e liberar para pagamento de saldo' },
      { key: 'shipments.transition.saldo_to_finalizado', label: 'Ag. Saldo → Finalizado', hint: 'Confirmar saldo e finalizar o embarque' },
    ],
  },
  {
    title: 'Embarques & Cargas (Ações Avançadas)',
    description: 'Controle fino sobre ações operacionais e financeiras em embarques e cargas',
    items: [
      { key: 'shipments.approve_pending', label: 'Aprovar Embarque Pendente (Atalho)', hint: 'Exibe o botão Aprovar em embarques pendentes' },
      { key: 'shipments.advance_status', label: 'Permissão Geral para Avançar Status', hint: 'Habilita o botão Anexar e Avançar' },
      { key: 'shipments.revert_status', label: 'Reverter Status do Embarque', hint: 'Permite voltar o embarque para a etapa anterior' },
      { key: 'shipments.edit_price', label: 'Alterar Preços / Valores do Embarque', hint: 'Alterar frete motorista e frete empresa' },
      { key: 'shipments.transfer', label: 'Transferir Embarque (Operador)', hint: 'Alterar o responsável/solicitante do embarque' },
      { key: 'shipments.swap_cargo', label: 'Alterar o Embarque de Carga (Trocar Carga)', hint: 'Realocar embarque para outra carga' },
      { key: 'shipments.cancel', label: 'Cancelar Embarque', hint: 'Permite cancelar embarques ativos' },
      { key: 'shipments.edit_data', label: 'Editar Dados do Embarque', hint: 'Editar motorista, placas, tonelagem e dados bancários' },
      { key: 'loads.close', label: 'Fechar Carga', hint: 'Permite encerrar/fechar cargas cadastradas' },
      { key: 'loads.suspend_reactivate', label: 'Suspender / Reativar Carga', hint: 'Permite suspender ou reativar cargas' },
    ],
  },
  {
    title: 'Relatórios & Visibilidade de Dados',
    description: 'Define quais relatórios ficam visíveis e se o usuário pode ver números de outros setores',
    items: [
      { key: 'reports.supervision', label: 'Relatório Supervisão / Comercial', hint: 'Acesso à aba Supervisão' },
      { key: 'reports.shippers', label: 'Relatório Embarcadores', hint: 'Acesso à aba Embarcadores' },
      { key: 'reports.clients', label: 'Relatório Clientes', hint: 'Acesso à aba Clientes' },
      { key: 'reports.salespersons', label: 'Relatório Vendedores', hint: 'Acesso à aba Vendedores' },
      { key: 'reports.branches', label: 'Relatório Filiais', hint: 'Acesso à aba Filiais' },
      { key: 'reports.stays', label: 'Relatório Financeiro Estadias', hint: 'Acesso à aba Estadias' },
      { key: 'reports.operation_time', label: 'Relatório Tempo de Operação', hint: 'Acesso à aba Tempo de Operação' },
      { key: 'reports.demand_forecast', label: 'Relatório Previsão de Demandas', hint: 'Acesso à aba Previsão de Demandas' },
      { key: 'scope.view_other_sectors', label: 'Ver Números de Outros Setores / Usuários', hint: 'Permite visualizar dados além da própria equipe' },
    ],
  },
  {
    title: 'Ferramentas, Usuários & Filiais',
    description: 'Permissões sensíveis de ferramentas, controle de acessos e filiais',
    items: [
      { key: 'tools.cte_correction', label: 'Correção Automática via CT-e (Inteligência)', hint: 'Ler e corrigir fretes via CT-e na Inteligência Operacional' },
      { key: 'users.view_access_history', label: 'Ver Monitor e Histórico de Acessos', hint: 'Visualizar entradas, último acesso e status online dos usuários' },
      { key: 'users.copy_access', label: 'Copiar Acesso / Resetar Senha Padrão', hint: 'Botão Copiar Acesso e reset para Rodo2026' },
      { key: 'branches.manage', label: 'Cadastrar / Editar / Excluir Filiais', hint: 'Gerenciar unidades na tela de Filiais' },
    ],
  },
];

const PermissionsModal: React.FC<PermissionsModalProps> = ({
  isOpen, onClose, onSaveProfilePermissions, onSaveUserPermissions, permissions, users
}) => {
  const [mode, setMode] = useState<'profile' | 'user'>('profile');
  const [searchTerm, setSearchTerm] = useState('');

  const [editableProfilePermissions, setEditableProfilePermissions] = useState<ProfilePermissions>({});
  const [selectedProfile, setSelectedProfile] = useState<UserProfile>(UserProfile.Comercial);

  const [editableUserPermissions, setEditableUserPermissions] = useState<{ [key in Page]?: CrudPermissions }>({});
  const [editableUserFeatures, setEditableUserFeatures] = useState<Partial<Record<FeaturePermissionKey, boolean>>>({});
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const wasOpenRef = useRef(false);
  const lastLoadedUserKeyRef = useRef<string>('');

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setEditableProfilePermissions(JSON.parse(JSON.stringify(permissions || {})));
      const firstNonAdminUser = users.find(u => u.profile !== UserProfile.Admin);
      if (firstNonAdminUser && !selectedUserId) setSelectedUserId(firstNonAdminUser.id);
      setSearchTerm('');
      lastLoadedUserKeyRef.current = '';
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, permissions, users, selectedUserId]);

  useEffect(() => {
    if (!isOpen || mode !== 'user' || !selectedUserId) return;
    const loadKey = `${selectedUserId}:${mode}`;
    if (lastLoadedUserKeyRef.current === loadKey) return;

    const user = users.find(u => u.id === selectedUserId);
    if (user) {
      const baseProfilePerms = permissions[user.profile] || INITIAL_PERMISSIONS[user.profile] || {};
      if (user.customPermissions) {
        setEditableUserPermissions(JSON.parse(JSON.stringify({ ...baseProfilePerms, ...user.customPermissions })));
      } else {
        setEditableUserPermissions(JSON.parse(JSON.stringify(baseProfilePerms)));
      }

      const baseFeatures = {
        ...(DEFAULT_FEATURE_PERMISSIONS[user.profile] || {}),
        ...(permissions.__featurePermissions?.[user.profile] || {}),
        ...(user.featurePermissions || {}),
      };
      setEditableUserFeatures(baseFeatures);
      lastLoadedUserKeyRef.current = loadKey;
    }
  }, [isOpen, selectedUserId, mode, users, permissions]);

  const handleProfileCheckboxChange = (page: Page, action: keyof CrudPermissions) => {
    setEditableProfilePermissions(prev => {
      const newPermissions = { ...prev };
      const currentProfile = { ...(newPermissions[selectedProfile] || INITIAL_PERMISSIONS[selectedProfile] || {}) };
      const newPageState = { ...(currentProfile[page] || { read: false, create: false, update: false, delete: false }) };

      newPageState[action] = !newPageState[action];

      if (action === 'read' && !newPageState.read) {
        newPageState.create = false;
        newPageState.update = false;
        newPageState.delete = false;
      }
      if (action !== 'read' && newPageState[action]) {
        newPageState.read = true;
      }

      currentProfile[page] = newPageState;
      newPermissions[selectedProfile] = currentProfile;
      return newPermissions;
    });
  };

  const handleUserCheckboxChange = (page: Page, action: keyof CrudPermissions) => {
    setEditableUserPermissions(prev => {
      const newPermissions = { ...prev };
      const newPageState = { ...(newPermissions[page] || { read: false, create: false, update: false, delete: false }) };

      newPageState[action] = !newPageState[action];

      if (action === 'read' && !newPageState.read) {
        newPageState.create = false;
        newPageState.update = false;
        newPageState.delete = false;
      }
      if (action !== 'read' && newPageState[action]) {
        newPageState.read = true;
      }

      newPermissions[page] = newPageState;
      return newPermissions;
    });
  };

  const getProfileFeatureValue = (profile: UserProfile, key: FeaturePermissionKey): boolean => {
    const override = editableProfilePermissions.__featurePermissions?.[profile]?.[key];
    if (override !== undefined) return Boolean(override);
    return Boolean(DEFAULT_FEATURE_PERMISSIONS[profile]?.[key]);
  };

  const handleToggleFeature = (key: FeaturePermissionKey) => {
    if (mode === 'profile') {
      setEditableProfilePermissions(prev => {
        const next = { ...prev };
        const fp = { ...(next.__featurePermissions || {}) };
        const profileFp = { ...(fp[selectedProfile] || {}) };
        const currentVal = getProfileFeatureValue(selectedProfile, key);
        profileFp[key] = !currentVal;
        fp[selectedProfile] = profileFp;
        next.__featurePermissions = fp;
        return next;
      });
    } else {
      setEditableUserFeatures(prev => ({
        ...prev,
        [key]: !prev[key],
      }));
    }
  };

  const handleSelectAllCategory = (categoryPages: Page[], value: boolean) => {
    if (mode === 'profile') {
      setEditableProfilePermissions(prev => {
        const newPermissions = { ...prev };
        const currentProfile = { ...(newPermissions[selectedProfile] || {}) };
        categoryPages.forEach(page => {
          const isReadOnly = READ_ONLY_PAGES.includes(page);
          currentProfile[page] = {
            read: value,
            create: isReadOnly ? false : value,
            update: isReadOnly ? false : value,
            delete: isReadOnly ? false : value,
          };
        });
        newPermissions[selectedProfile] = currentProfile;
        return newPermissions;
      });
    } else {
      setEditableUserPermissions(prev => {
        const newPermissions = { ...prev };
        categoryPages.forEach(page => {
          const isReadOnly = READ_ONLY_PAGES.includes(page);
          newPermissions[page] = {
            read: value,
            create: isReadOnly ? false : value,
            update: isReadOnly ? false : value,
            delete: isReadOnly ? false : value,
          };
        });
        return newPermissions;
      });
    }
  };

  const handleResetUserToProfile = () => {
    const user = users.find(u => u.id === selectedUserId);
    if (!user) return;
    const baseProfilePerms = permissions[user.profile] || INITIAL_PERMISSIONS[user.profile] || {};
    setEditableUserPermissions(JSON.parse(JSON.stringify(baseProfilePerms)));
    setEditableUserFeatures({
      ...(DEFAULT_FEATURE_PERMISSIONS[user.profile] || {}),
      ...(permissions.__featurePermissions?.[user.profile] || {}),
    });
  };

  const handleSave = () => {
    if (mode === 'profile') {
      onSaveProfilePermissions(editableProfilePermissions);
    } else if (selectedUserId) {
      onSaveUserPermissions(selectedUserId, editableUserPermissions, editableUserFeatures);
    }
    onClose();
  };

  const normalizedQuery = searchTerm.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) return CATEGORIES;
    return CATEGORIES.map(cat => ({
      ...cat,
      pages: cat.pages.filter(p => (PAGE_NAMES[p] || p).toLowerCase().includes(normalizedQuery)),
    })).filter(cat => cat.pages.length > 0);
  }, [normalizedQuery]);

  const filteredFeatureGroups = useMemo(() => {
    if (!normalizedQuery) return FEATURE_GROUPS;
    return FEATURE_GROUPS.map(g => ({
      ...g,
      items: g.items.filter(
        item =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.hint.toLowerCase().includes(normalizedQuery)
      ),
    })).filter(g => g.items.length > 0);
  }, [normalizedQuery]);

  if (!isOpen) return null;

  const availableProfiles = Object.values(UserProfile).filter(p => p !== UserProfile.Admin);
  const availableUsers = users.filter(u => u.profile !== UserProfile.Admin);
  const selectedUserObj = users.find(u => u.id === selectedUserId);

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex justify-center items-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl max-w-5xl w-full h-[92vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
        {/* Header */}
        <div className="px-6 py-4 border-b dark:border-gray-700 bg-gray-50 dark:bg-gray-900/40 flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary dark:text-blue-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Gerenciador Avançado de Permissões</h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Delegue ou remova acessos por perfil ou individualmente por usuário
              </p>
            </div>
          </div>

          <div className="flex bg-gray-200 dark:bg-gray-700 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setMode('profile')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${mode === 'profile' ? 'bg-white dark:bg-gray-600 shadow text-primary dark:text-white' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'}`}
            >
              Por Perfil
            </button>
            <button
              type="button"
              onClick={() => setMode('user')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${mode === 'user' ? 'bg-white dark:bg-gray-600 shadow text-primary dark:text-white' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white'}`}
            >
              Por Usuário Específico
            </button>
          </div>
        </div>

        {/* Selector + Search */}
        <div className="p-4 sm:px-6 bg-white dark:bg-gray-800 border-b dark:border-gray-700 flex flex-col md:flex-row md:items-end justify-between gap-4">
          {mode === 'profile' ? (
            <div className="flex-1 max-w-sm">
              <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                Perfil selecionado
              </label>
              <select
                value={selectedProfile}
                onChange={(e) => setSelectedProfile(e.target.value as UserProfile)}
                className="w-full px-3 py-2 border border-gray-300 text-sm font-semibold rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
              >
                {availableProfiles.map(profile => (
                  <option key={profile} value={profile}>{profile}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex-1 flex flex-wrap items-end gap-3">
              <div className="min-w-[260px] flex-1 max-w-md">
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                  Usuário selecionado
                </label>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 text-sm font-semibold rounded-lg dark:bg-gray-700 dark:border-gray-600 dark:text-white"
                >
                  {availableUsers.map(user => (
                    <option key={user.id} value={user.id}>{user.name} ({user.profile})</option>
                  ))}
                </select>
              </div>
              {selectedUserObj && (
                <button
                  type="button"
                  onClick={handleResetUserToProfile}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 transition"
                  title="Restaurar permissões padrão do perfil deste usuário"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar Padrão ({selectedUserObj.profile})</span>
                </button>
              )}
            </div>
          )}

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar tela ou permissão..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 text-gray-800 dark:text-white outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-gray-50 dark:bg-gray-900 space-y-6">
          {/* Granular Advanced Feature Permissions */}
          {filteredFeatureGroups.map(group => (
            <div key={group.title} className="bg-white dark:bg-gray-800 rounded-xl shadow-xs border border-indigo-200/70 dark:border-indigo-800/40 overflow-hidden">
              <div className="bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-3 border-b border-indigo-100 dark:border-indigo-800/40">
                <h3 className="font-bold text-sm text-indigo-900 dark:text-indigo-200">{group.title}</h3>
                <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">{group.description}</p>
              </div>
              <div className="divide-y divide-gray-100 dark:divide-gray-700/60">
                {group.items.map(item => {
                  const isAllowed =
                    mode === 'profile'
                      ? getProfileFeatureValue(selectedProfile, item.key)
                      : Boolean(editableUserFeatures[item.key]);

                  return (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-700/40 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{item.label}</span>
                          {isAllowed && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" /> Permitido
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">{item.hint}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={isAllowed}
                        onChange={() => handleToggleFeature(item.key)}
                        className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary dark:bg-gray-600 dark:border-gray-500 cursor-pointer shrink-0"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Page CRUD Matrix */}
          {filteredCategories.map(category => (
            <div key={category.name} className="bg-white dark:bg-gray-800 rounded-xl shadow-xs border dark:border-gray-700 overflow-hidden">
              <div className="bg-gray-100 dark:bg-gray-700 px-4 py-3 flex justify-between items-center border-b dark:border-gray-600">
                <h3 className="font-bold text-sm text-gray-800 dark:text-white">{category.name}</h3>
                <div className="space-x-2">
                  <button type="button" onClick={() => handleSelectAllCategory(category.pages, true)} className="text-xs text-primary hover:underline font-semibold">
                    Marcar Todos
                  </button>
                  <span className="text-gray-300 dark:text-gray-500">|</span>
                  <button type="button" onClick={() => handleSelectAllCategory(category.pages, false)} className="text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 font-semibold">
                    Desmarcar Todos
                  </button>
                </div>
              </div>

              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th scope="col" className="px-6 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 tracking-wider w-1/3">Página / Módulo</th>
                    {(Object.keys(PERMISSION_NAMES) as (keyof CrudPermissions)[]).map(action => (
                      <th key={action} scope="col" className="px-2 py-2 text-center text-xs font-medium text-gray-500 dark:text-gray-400 tracking-wider">
                        {PERMISSION_NAMES[action]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {category.pages.map(page => {
                    const isReadOnly = READ_ONLY_PAGES.includes(page);

                    let pagePerms = { read: false, create: false, update: false, delete: false };
                    if (mode === 'profile') {
                      pagePerms = editableProfilePermissions[selectedProfile]?.[page] || INITIAL_PERMISSIONS[selectedProfile]?.[page] || pagePerms;
                    } else {
                      pagePerms = editableUserPermissions[page] || pagePerms;
                    }

                    return (
                      <tr key={page} className="hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
                        <td className="px-6 py-3 text-sm font-medium text-gray-900 dark:text-gray-200">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{PAGE_NAMES[page] || page}</span>
                            {pagePerms.read && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                                Ativo
                              </span>
                            )}
                            {isReadOnly && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
                                Acesso
                              </span>
                            )}
                          </div>
                        </td>
                        {(Object.keys(PERMISSION_NAMES) as (keyof CrudPermissions)[]).map(action => (
                          <td key={action} className="px-2 py-3 text-center">
                            {(isReadOnly && action !== 'read') ? (
                              <span className="text-gray-300 dark:text-gray-600">-</span>
                            ) : (
                              <input
                                type="checkbox"
                                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary dark:bg-gray-600 dark:border-gray-500 cursor-pointer"
                                checked={Boolean(pagePerms[action])}
                                onChange={() => mode === 'profile' ? handleProfileCheckboxChange(page, action) : handleUserCheckboxChange(page, action)}
                              />
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-4 border-t dark:border-gray-700 bg-white dark:bg-gray-800 flex justify-end space-x-3">
          <button type="button" onClick={onClose} className="px-4 py-2 border border-gray-300 shadow-xs text-sm font-medium rounded-lg text-gray-700 bg-white hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600 dark:hover:bg-gray-600">
            Cancelar
          </button>
          <button type="button" onClick={handleSave} className="px-5 py-2 border border-transparent shadow-xs text-sm font-bold rounded-lg text-white bg-primary hover:bg-primary-dark">
            {mode === 'profile' ? 'Salvar Permissões do Perfil' : 'Salvar Permissões do Usuário'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PermissionsModal;
