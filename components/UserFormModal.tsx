
import React, { useState, useEffect } from 'react';
import type { User, Client, Branch } from '../types';
import { UserProfile } from '../types';
import { useToast } from '../hooks/useToast';
import { autoFormatInput } from '../utils/formatters';
import { Percent, ShieldAlert } from 'lucide-react';

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (user: User | Omit<User, 'id'>) => void;
  userToEdit: User | null;
  clients: Client[];
  branches: Branch[];
  users?: User[];
  currentUser?: User;
}

const UserFormModal: React.FC<UserFormModalProps> = ({ isOpen, onClose, onSave, userToEdit, clients, branches, users = [], currentUser }) => {
  const { showToast } = useToast();
  const isAdmin = !currentUser || currentUser.profile === UserProfile.Admin || currentUser.profile === UserProfile.Diretor;

  const getInitialState = (): Omit<User, 'id'> => ({
    name: '',
    email: '',
    phone: '',
    profile: UserProfile.Comercial,
    active: true,
    password: 'Rodo2026',
    requirePasswordChange: true,
    clientId: undefined,
    leaderId: undefined,
    branchId: undefined,
    leaderProfitCommissionRate: 25,
    leaderRevenueCommissionRate: 1.5,
    shipperCommissionType: 'per_ton',
    shipperCommissionPerTon: 2,
    shipperCommissionPercentage: 15,
    shipperCommissionScope: 'matriz',
    shipperCommissionBranchId: undefined,
  });

  const [user, setUser] = useState<Omit<User, 'id' | 'password'> & { password?: string }>(getInitialState());

  useEffect(() => {
    if (isOpen) {
        if(userToEdit) {
            const { password, ...userWithoutPass } = userToEdit;
            setUser({
              ...userWithoutPass,
              password: '',
              leaderProfitCommissionRate: userToEdit.leaderProfitCommissionRate ?? 25,
              leaderRevenueCommissionRate: userToEdit.leaderRevenueCommissionRate ?? 1.5,
              shipperCommissionType: userToEdit.shipperCommissionType || 'per_ton',
              shipperCommissionPerTon: userToEdit.shipperCommissionPerTon ?? 2,
              shipperCommissionPercentage: userToEdit.shipperCommissionPercentage ?? 15,
              shipperCommissionScope: userToEdit.shipperCommissionScope || (userToEdit.shipperCommissionBranchId ? 'branch' : 'matriz'),
              shipperCommissionBranchId: userToEdit.shipperCommissionBranchId,
            }); // Don't load existing password
        } else {
            setUser(getInitialState());
        }
    }
  }, [userToEdit, isOpen]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    const formattedValue = autoFormatInput(name, value);

    if (name === 'leaderProfitCommissionRate' || name === 'leaderRevenueCommissionRate') {
      const num = value === '' ? 0 : Number(value);
      setUser(prev => ({ ...prev, [name]: isNaN(num) ? 0 : num }));
      return;
    }

    let updatedValue: any = formattedValue;
    if (type === 'checkbox') {
        updatedValue = (e.target as HTMLInputElement).checked;
    }
    
    setUser(prev => {
      const newState = { ...prev, [name]: updatedValue };
      if (name === 'profile') {
        if (value !== UserProfile.Cliente) {
          delete newState.clientId;
        }
        if (value !== UserProfile.AgenciadorEmbarque) {
          delete newState.leaderId;
        }
        if (value === UserProfile.AgenciadorLider) {
          if (newState.leaderProfitCommissionRate === undefined) newState.leaderProfitCommissionRate = 25;
          if (newState.leaderRevenueCommissionRate === undefined) newState.leaderRevenueCommissionRate = 1.5;
        }
        if (value === UserProfile.Embarcador || value === UserProfile.AgenciadorEmbarque) {
          if (!newState.shipperCommissionType) newState.shipperCommissionType = 'per_ton';
          if (newState.shipperCommissionPerTon === undefined) newState.shipperCommissionPerTon = 2;
          if (newState.shipperCommissionPercentage === undefined) newState.shipperCommissionPercentage = 15;
          if (!newState.shipperCommissionScope) newState.shipperCommissionScope = 'matriz';
        }
      }
      return newState;
    });
  };

  const potentialLeaders = React.useMemo(() => {
    const leaders = users.filter(u => u.profile === UserProfile.AgenciadorLider);
    if (leaders.length > 0) return leaders;
    // Fallback caso ainda não tenha nenhum perfil 'Gestor GO', permite selecionar Supervisor ou Coordenador
    return users.filter(u => [UserProfile.Supervisor, UserProfile.Coordenador, UserProfile.Admin].includes(u.profile));
  }, [users]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (user.profile === UserProfile.Cliente && !user.clientId) {
      showToast('Por favor, selecione um cliente para associar a este usuário.', 'warning');
      return;
    }

    if (user.profile === UserProfile.AgenciadorEmbarque && !user.leaderId) {
      showToast('Por favor, vincule o Embarcador GO a um Gestor GO.', 'warning');
      return;
    }

    const userToSave: any = { ...user };

    if (user.profile === UserProfile.Embarcador || user.profile === UserProfile.AgenciadorEmbarque) {
      userToSave.shipperCommissionType = user.shipperCommissionType || 'per_ton';
      if (userToSave.shipperCommissionType === 'per_ton') {
        userToSave.shipperCommissionPerTon = user.shipperCommissionPerTon ?? 2;
      } else {
        const pct = Number(user.shipperCommissionPercentage);
        if (isNaN(pct) || pct < 0 || pct > 100) {
          showToast('Informe um percentual de comissão válido (0 a 100%).', 'warning');
          return;
        }
        if (userToSave.shipperCommissionScope === 'branch' && !userToSave.shipperCommissionBranchId) {
          showToast('Selecione a filial vinculada para o comissionamento por porcentagem.', 'warning');
          return;
        }
        userToSave.shipperCommissionPercentage = pct;
        userToSave.shipperCommissionScope = user.shipperCommissionScope || 'matriz';
      }
    }

    if (user.profile === UserProfile.AgenciadorLider) {
      userToSave.leaderProfitCommissionRate = user.leaderProfitCommissionRate !== undefined
        ? Number(user.leaderProfitCommissionRate) 
        : 25;
      userToSave.leaderRevenueCommissionRate = user.leaderRevenueCommissionRate !== undefined
        ? Number(user.leaderRevenueCommissionRate) 
        : 1.5;
    }

    if (userToEdit) {
      userToSave.id = userToEdit.id;
      // If password field is empty on edit, don't change it
      if (!user.password) {
        delete userToSave.password;
      }
    } else {
      // Password defaults to Rodo2026 for new users
      if (!user.password || !user.password.trim()) {
        userToSave.password = 'Rodo2026';
        userToSave.requirePasswordChange = true;
      }
    }

    onSave(userToSave);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex justify-center items-center p-4">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6 sm:p-8 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <h2 className="text-2xl font-bold mb-6 text-gray-800 dark:text-white">{userToEdit ? 'Editar Usuário' : 'Novo Usuário'}</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input name="name" value={user.name} onChange={handleChange} placeholder="Nome Completo" className="p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" required />
          <input name="email" value={user.email} onChange={handleChange} type="email" placeholder="Email de Acesso" className="p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" required />
          <input name="phone" value={user.phone || ''} onChange={handleChange} placeholder="Telefone" className="p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" />
          <input name="password" value={user.password} onChange={handleChange} type="text" placeholder={userToEdit ? 'Nova Senha (deixe em branco para manter)' : 'Senha (padrão: Rodo2026)'} className="p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" />
          
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Perfil de Acesso</label>
            <select name="profile" value={user.profile} onChange={handleChange} className="mt-1 p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600">
              {Object.values(UserProfile).map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* Configurações de Comissionamento Híbrido para Gestor GO */}
          {user.profile === UserProfile.AgenciadorLider && (
            <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-50/80 to-blue-50/50 dark:from-indigo-950/40 dark:to-blue-950/20 border border-indigo-200/80 dark:border-indigo-800/60 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold shadow-xs">
                    <Percent className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                      Regra de Comissionamento Híbrida (Gestor GO)
                    </h4>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Configuração das alíquotas de comissionamento individual do gestor
                    </p>
                  </div>
                </div>
                {!isAdmin && (
                  <span className="text-[10px] text-amber-700 dark:text-amber-400 font-semibold bg-amber-100/80 dark:bg-amber-900/40 px-2 py-0.5 rounded flex items-center gap-1">
                    <ShieldAlert className="w-3 h-3" /> Apenas Admin edita
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Comissão s/ Lucro Líquido (Equipe/Próprio) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      name="leaderProfitCommissionRate"
                      disabled={!isAdmin}
                      value={user.leaderProfitCommissionRate ?? 25}
                      onChange={handleChange}
                      className="p-2 pr-8 w-full border rounded-lg dark:bg-gray-700 dark:border-gray-600 font-bold text-sm text-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed focus:ring-2 focus:ring-indigo-500 outline-none"
                      placeholder="25"
                      required
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">%</span>
                  </div>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                    Padrão: <strong>25%</strong> sobre o lucro líquido (fretes da equipe/próprios).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                    Comissão Cargas de Terceiros (% s/ Lucro Líquido) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      name="leaderRevenueCommissionRate"
                      disabled={!isAdmin}
                      value={user.leaderRevenueCommissionRate ?? 1.5}
                      onChange={handleChange}
                      className="p-2 pr-8 w-full border rounded-lg dark:bg-gray-700 dark:border-gray-600 font-bold text-sm text-gray-800 dark:text-white disabled:opacity-60 disabled:cursor-not-allowed focus:ring-2 focus:ring-indigo-500 outline-none"
                      placeholder="1.5"
                      required
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">%</span>
                  </div>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                    Padrão: <strong>1,5%</strong> sobre o lucro líquido (embarques externos).
                  </p>
                </div>
              </div>
            </div>
          )}

          {(user.profile === UserProfile.Embarcador || user.profile === UserProfile.AgenciadorEmbarque) && (() => {
            const commType = user.shipperCommissionType || 'per_ton';
            const commScope = user.shipperCommissionScope || 'matriz';
            const selectedBranchId = user.shipperCommissionBranchId || '';
            const selectedBranch = branches.find(b => b.id === selectedBranchId);
            const branchLeader = selectedBranchId
              ? users.find(u => u.profile === UserProfile.AgenciadorLider && u.branchId === selectedBranchId) ||
                (user.leaderId ? users.find(u => u.id === user.leaderId) : undefined)
              : undefined;
            const leaderRate = branchLeader?.leaderProfitCommissionRate ?? 25;
            const shipperPct = Number(user.shipperCommissionPercentage ?? 15);
            const effectiveNetPct = commScope === 'branch' ? (leaderRate * shipperPct) / 100 : shipperPct;

            return (
              <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50/80 to-blue-50/50 dark:from-emerald-950/30 dark:to-blue-950/20 border border-emerald-200/80 dark:border-emerald-800/50 shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-gray-900 dark:text-white uppercase tracking-wider">
                      Modelo de Comissionamento (Embarcador)
                    </h4>
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                      Padrão: R$ 2,00/ton. Altere para R$ 1, R$ 2, R$ 3 ou % sobre Lucro Líquido.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                  <button
                    type="button"
                    onClick={() => setUser(prev => ({ ...prev, shipperCommissionType: 'per_ton', shipperCommissionPerTon: prev.shipperCommissionPerTon ?? 2 }))}
                    className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${
                      commType === 'per_ton'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                    }`}
                  >
                    Valor por Tonelada (R$/ton)
                  </button>
                  <button
                    type="button"
                    onClick={() => setUser(prev => ({ ...prev, shipperCommissionType: 'net_profit_pct', shipperCommissionPercentage: prev.shipperCommissionPercentage ?? 15 }))}
                    className={`py-1.5 px-3 rounded-md text-xs font-bold transition-all ${
                      commType === 'net_profit_pct'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                    }`}
                  >
                    % sobre Lucro Líquido
                  </button>
                </div>

                {commType === 'per_ton' ? (
                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1.5">
                      Valor por Tonelada Efetivada (R$ / ton)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={user.shipperCommissionPerTon ?? 2}
                          onChange={(e) => {
                            const num = e.target.value === '' ? 0 : Number(e.target.value);
                            setUser(prev => ({ ...prev, shipperCommissionPerTon: isNaN(num) ? 0 : num }));
                          }}
                          className="p-2 pl-9 pr-14 w-full border rounded-lg dark:bg-gray-700 dark:border-gray-600 font-bold text-sm text-gray-800 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                          placeholder="2.00"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">/ ton</span>
                      </div>
                      <div className="flex gap-1">
                        {[1, 2, 3].map(val => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => setUser(prev => ({ ...prev, shipperCommissionPerTon: val }))}
                            className={`px-2.5 py-2 rounded-lg text-xs font-bold border transition-all ${
                              (user.shipperCommissionPerTon ?? 2) === val
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:border-emerald-400'
                            }`}
                            title={`Definir R$ ${val},00/ton`}
                          >
                            R${val}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1">
                      Padrão do sistema: <strong>R$ 2,00 / ton</strong>. Você pode digitar qualquer valor por tonelada.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                          Vincular à Matriz ou Filial
                        </label>
                        <select
                          value={commScope === 'matriz' ? 'matriz' : selectedBranchId}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === 'matriz') {
                              setUser(prev => ({ ...prev, shipperCommissionScope: 'matriz', shipperCommissionBranchId: undefined }));
                            } else {
                              const matchedLeader = users.find(u => u.profile === UserProfile.AgenciadorLider && u.branchId === val);
                              setUser(prev => ({
                                ...prev,
                                shipperCommissionScope: 'branch',
                                shipperCommissionBranchId: val,
                                branchId: val || prev.branchId,
                                leaderId: matchedLeader ? matchedLeader.id : prev.leaderId,
                              }));
                            }
                          }}
                          className="p-2 w-full border rounded-lg dark:bg-gray-700 dark:border-gray-600 text-xs font-semibold dark:text-white"
                        >
                          <option value="matriz">Matriz (Lucro Líquido Direto)</option>
                          {branches.map(b => (
                            <option key={b.id} value={b.id}>
                              Filial: {b.name} ({b.city}-{b.state})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">
                          Porcentagem (%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="100"
                            value={user.shipperCommissionPercentage ?? 15}
                            onChange={(e) => {
                              const num = e.target.value === '' ? 0 : Number(e.target.value);
                              setUser(prev => ({ ...prev, shipperCommissionPercentage: isNaN(num) ? 0 : num }));
                            }}
                            className="p-2 pr-8 w-full border rounded-lg dark:bg-gray-700 dark:border-gray-600 font-bold text-sm text-gray-800 dark:text-white"
                            placeholder="15"
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">%</span>
                        </div>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white/80 dark:bg-gray-900/60 border border-blue-200 dark:border-blue-800/50 text-[11px] text-gray-700 dark:text-gray-300">
                      {commScope === 'branch' ? (
                        <span>
                          <strong>Regra ({selectedBranch?.name || 'Filial'}):</strong> Teto da agência/gestor é{' '}
                          <strong>{leaderRate}%</strong> do Lucro Líquido → Embarcador recebe{' '}
                          <strong className="text-blue-600 dark:text-blue-400">{shipperPct}%</strong> do Lucro Líquido e o Gestor
                          {branchLeader ? ` (${branchLeader.name})` : ''} fica com{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">
                            {Math.max(0, leaderRate - shipperPct).toFixed(2).replace('.', ',')}%
                          </strong>{' '}
                          restante.
                        </span>
                      ) : (
                        <span>
                          <strong>Regra (Matriz):</strong> Embarcador recebe{' '}
                          <strong className="text-blue-600 dark:text-blue-400">{shipperPct}%</strong> diretamente sobre o Lucro Líquido da operação.
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {user.profile === UserProfile.AgenciadorEmbarque && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Gestor GO Vinculado <span className="text-red-500">*</span>
              </label>
              <select 
                name="leaderId" 
                value={user.leaderId || ''} 
                onChange={handleChange} 
                className="mt-1 p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" 
                required
              >
                <option value="">Selecione o Gestor GO...</option>
                {potentialLeaders.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.profile})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                O Embarcador GO responde diretamente a este Gestor GO.
              </p>
            </div>
          )}

          {user.profile === UserProfile.Cliente && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Associar ao Cliente</label>
              <select name="clientId" value={user.clientId || ''} onChange={handleChange} className="mt-1 p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600" required>
                <option value="" disabled>Selecione um cliente...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.nomeFantasia}</option>)}
              </select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">Filial Associada</label>
            <select name="branchId" value={user.branchId || ''} onChange={handleChange} className="mt-1 p-2 w-full border rounded dark:bg-gray-700 dark:border-gray-600">
              <option value="">Sem filial (Padrão)</option>
              {branches.map(b => <option key={b.id} value={b.id}>{b.name} ({b.city}-{b.state})</option>)}
            </select>
            <p className="text-[10px] text-gray-500 mt-1">Usuários sem filial verão dados de todas as filiais (perfil admin/diretor).</p>
          </div>

          <div className="flex items-center">
            <input type="checkbox" id="active" name="active" checked={user.active} onChange={handleChange} className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"/>
            <label htmlFor="active" className="ml-2 block text-sm text-gray-900 dark:text-gray-300">Usuário Ativo</label>
          </div>

          <div className="mt-8 flex justify-between items-center">
            <div>
              {userToEdit && (
                <button 
                  type="button" 
                  onClick={() => {
                    setUser(prev => ({ ...prev, password: 'Rodo2026', requirePasswordChange: true }));
                    showToast('Senha resetada para "Rodo2026". Atenção: A alteração só será gravada ao clicar em "SALVAR".', 'info', 6000);
                  }} 
                  className="py-2 px-4 bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors font-medium flex items-center gap-2"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l3.9-3.9a.75.75 0 111.06 1.06l-4.5 4.5a.75.75 0 01-1.06 0l-4.5-4.5a.75.75 0 111.06-1.06l3.9 3.9V3.75a.75.75 0 011.5 0v10.493z" clipRule="evenodd" />
                  </svg>
                  Resetar Senha
                </button>
              )}
            </div>
            <div className="flex space-x-4">
              <button type="button" onClick={onClose} className="py-2 px-4 bg-gray-200 text-gray-800 rounded-lg hover:bg-gray-300 dark:bg-gray-600 dark:text-gray-200 dark:hover:bg-gray-500">
                Cancelar
              </button>
              <button type="submit" className="py-2 px-4 bg-primary text-white rounded-lg hover:bg-primary-dark shadow-md">
                Salvar
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserFormModal;