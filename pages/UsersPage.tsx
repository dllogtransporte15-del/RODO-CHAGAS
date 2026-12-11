
import React, { useState, useEffect } from 'react';
import Header from '../components/Header';
import { supabase } from '../supabase';
import { toUser } from '../lib/db';
import UserTable from '../components/UserTable';
import UserFormModal from '../components/UserFormModal';
import PermissionsModal from '../components/PermissionsModal';
import HistoryModal from '../components/HistoryModal';
import UserAccessModal from '../components/UserAccessModal';
import type { User, ProfilePermissions, Client, Branch } from '../types';
import { UserProfile } from '../types';
import { can, hasFeature } from '../auth';
import { useToast } from '../hooks/useToast';
import { Users, ShieldCheck, Wifi, WifiOff, Clock, Search, Eye } from 'lucide-react';

interface UsersPageProps {
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  onSaveUser: (userData: User | Omit<User, 'id'>) => void;
  currentUser: User;
  profilePermissions: ProfilePermissions;
  onSavePermissions: (permissions: ProfilePermissions) => void;
  clients: Client[];
  onDeleteUser: (userId: string) => void;
  branches: Branch[];
  onlineUserIds?: Set<string>;
}

const UsersPage: React.FC<UsersPageProps> = ({ users, setUsers, onSaveUser, currentUser, profilePermissions, onSavePermissions, clients, onDeleteUser, branches, onlineUserIds }) => {
  const { showToast } = useToast();
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [userToEdit, setUserToEdit] = useState<User | null>(null);
  const [historyUser, setHistoryUser] = useState<User | null>(null);
  const [accessUser, setAccessUser] = useState<User | null>(null);
  const [activeView, setActiveView] = useState<'users' | 'access-monitor'>('users');
  const [monitorSearch, setMonitorSearch] = useState('');
  const [monitorOnlyOnline, setMonitorOnlyOnline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('app_users')
      .select('*')
      .then(({ data, error }) => {
        if (cancelled || error || !data) return;
        setUsers(data.map(toUser));
      });
    return () => {
      cancelled = true;
    };
  }, [setUsers]);

  const canCreateUser = can('create', currentUser, 'users-register', profilePermissions);
  const canUpdateUser = can('update', currentUser, 'users-register', profilePermissions);
  const canDeleteUser = can('delete', currentUser, 'users-register', profilePermissions);
  const canManagePermissions = currentUser.profile === UserProfile.Admin;
  const canViewAccessHistory = hasFeature(currentUser, 'users.view_access_history', profilePermissions);
  const canCopyAccess = hasFeature(currentUser, 'users.copy_access', profilePermissions);

  const isUserOnline = (u: User) =>
    Boolean(onlineUserIds?.has(u.id)) ||
    Boolean(u.lastSeenAt && Date.now() - new Date(u.lastSeenAt).getTime() < 2 * 60 * 1000);

  const internalUsers = users.filter(u => u.profile !== UserProfile.Motorista && u.profile !== UserProfile.Cliente);
  const todayStr = new Date().toISOString().split('T')[0];
  const onlineInternalCount = internalUsers.filter(isUserOnline).length;
  const accessedTodayCount = internalUsers.filter(u => {
    const last = u.lastSeenAt || u.accessLogs?.[0]?.timestamp;
    return last ? last.startsWith(todayStr) : false;
  }).length;
  const neverAccessedCount = internalUsers.filter(u => !u.lastSeenAt && (!u.accessLogs || u.accessLogs.length === 0)).length;

  const filteredMonitorUsers = internalUsers
    .filter(u => {
      if (monitorOnlyOnline && !isUserOnline(u)) return false;
      if (monitorSearch.trim()) {
        const q = monitorSearch.trim().toLowerCase();
        return (
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.profile.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      const aOnline = isUserOnline(a) ? 1 : 0;
      const bOnline = isUserOnline(b) ? 1 : 0;
      if (aOnline !== bOnline) return bOnline - aOnline;
      const aTime = a.lastSeenAt || a.accessLogs?.[0]?.timestamp || '';
      const bTime = b.lastSeenAt || b.accessLogs?.[0]?.timestamp || '';
      return bTime.localeCompare(aTime);
    });

  const handleOpenUserModal = () => {
    setUserToEdit(null);
    setIsUserModalOpen(true);
  };
  const handleCloseUserModal = () => setIsUserModalOpen(false);
  const handleEditUser = (user: User) => {
    setUserToEdit(user);
    setIsUserModalOpen(true);
  };
  const handleDeleteUser = (userId: string) => {
    onDeleteUser(userId);
  };
  const handleSaveUser = (user: User | Omit<User, 'id'>) => {
    onSaveUser(user);
    handleCloseUserModal();
  };

  const handleCopyAccess = async (user: User) => {
    await onSaveUser({
      ...user,
      password: 'Rodo2026',
      requirePasswordChange: true,
    });

    const accessUrl = window.location.origin;
    const accessText = [
      `Olá ${user.name}! Seguem seus dados de acesso ao sistema Rodo Chagas:`,
      `Link: ${accessUrl}`,
      `E-mail / Login: ${user.email}`,
      `Senha temporária: Rodo2026`,
      ``,
      `Ao acessar, será solicitado que você crie uma nova senha pessoal.`
    ].join('\n');

    try {
      await navigator.clipboard.writeText(accessText);
      showToast('Acesso copiado! A senha foi resetada para "Rodo2026" (troca obrigatória no próximo login).', 'success');
    } catch {
      showToast('Senha resetada para "Rodo2026", mas não foi possível copiar automaticamente para a área de transferência.', 'warning');
    }
  };

  return (
    <>
      <Header title="Gerenciar Usuários">
          <div className="flex flex-wrap items-center gap-2.5">
            {canViewAccessHistory && (
              <div className="inline-flex bg-gray-100 dark:bg-gray-800 p-1 rounded-xl border border-gray-200 dark:border-gray-700">
                <button
                  type="button"
                  onClick={() => setActiveView('users')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeView === 'users'
                      ? 'bg-white dark:bg-gray-700 text-primary dark:text-white shadow-xs'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Usuários</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('access-monitor')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeView === 'access-monitor'
                      ? 'bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Monitor de Acessos</span>
                  {onlineInternalCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-extrabold">
                      {onlineInternalCount} on
                    </span>
                  )}
                </button>
              </div>
            )}
            {canManagePermissions && (
                <button
                    onClick={() => setIsPermissionsModalOpen(true)}
                    className="px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-sm transition-all cursor-pointer"
                >
                    Gerenciar Permissões
                </button>
            )}
            {canCreateUser && (
                <button
                    onClick={handleOpenUserModal}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all cursor-pointer"
                >
                    Adicionar Usuário
                </button>
            )}
          </div>
      </Header>

      {activeView === 'access-monitor' && canViewAccessHistory ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs">
              <p className="text-[11px] font-bold uppercase text-gray-400">Online Agora</p>
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{onlineInternalCount}</p>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs">
              <p className="text-[11px] font-bold uppercase text-gray-400">Acessaram Hoje</p>
              <p className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">{accessedTodayCount}</p>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs">
              <p className="text-[11px] font-bold uppercase text-gray-400">Usuários Internos</p>
              <p className="text-2xl font-black text-gray-900 dark:text-white mt-1">{internalUsers.length}</p>
            </div>
            <div className="p-4 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-xs">
              <p className="text-[11px] font-bold uppercase text-gray-400">Sem Registro</p>
              <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{neverAccessedCount}</p>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-100 dark:border-gray-700 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={monitorSearch}
                  onChange={e => setMonitorSearch(e.target.value)}
                  placeholder="Buscar usuário, e-mail ou perfil..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 dark:text-white outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 dark:text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={monitorOnlyOnline}
                  onChange={e => setMonitorOnlyOnline(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Apenas Online Agora</span>
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-xs">
                <thead className="bg-gray-50/75 dark:bg-gray-900/50">
                  <tr>
                    <th className="px-5 py-3 text-left font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Status</th>
                    <th className="px-5 py-3 text-left font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Usuário</th>
                    <th className="px-5 py-3 text-left font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Perfil</th>
                    <th className="px-5 py-3 text-left font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Último Acesso</th>
                    <th className="px-5 py-3 text-center font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Entradas</th>
                    <th className="px-5 py-3 text-right font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Histórico</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-700/60">
                  {filteredMonitorUsers.map(u => {
                    const online = isUserOnline(u);
                    const lastAccess = u.lastSeenAt || u.accessLogs?.[0]?.timestamp;
                    const count = u.accessLogs?.length || 0;
                    return (
                      <tr key={u.id} className="hover:bg-gray-50/70 dark:hover:bg-gray-700/30">
                        <td className="px-5 py-3 whitespace-nowrap">
                          {online ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              <Wifi className="w-3 h-3" />
                              Online
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                              <WifiOff className="w-3 h-3" />
                              Offline
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="font-bold text-gray-900 dark:text-white">{u.name}</div>
                          <div className="text-[11px] text-gray-400">{u.email}</div>
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-gray-700 dark:text-gray-300 font-medium">{u.profile}</td>
                        <td className="px-5 py-3 whitespace-nowrap">
                          {lastAccess ? (
                            <span className="inline-flex items-center gap-1 font-mono text-gray-700 dark:text-gray-200">
                              <Clock className="w-3.5 h-3.5 text-indigo-500" />
                              {new Date(lastAccess).toLocaleString('pt-BR')}
                            </span>
                          ) : (
                            <span className="text-gray-400 italic">Sem registro</span>
                          )}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-center font-bold text-gray-800 dark:text-gray-200">
                          {count}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-right">
                          <button
                            type="button"
                            onClick={() => setAccessUser(u)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 transition-all"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Ver Acessos</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <UserTable 
          users={users} 
          onEdit={canUpdateUser ? handleEditUser : undefined} 
          onDelete={canDeleteUser ? handleDeleteUser : undefined} 
          onCopyAccess={canUpdateUser && canCopyAccess ? handleCopyAccess : undefined}
          onShowHistory={(u) => setHistoryUser(u)}
          onShowAccess={canViewAccessHistory ? (u) => setAccessUser(u) : undefined}
          onlineUserIds={onlineUserIds}
        />
      )}

      <HistoryModal
        isOpen={!!historyUser}
        onClose={() => setHistoryUser(null)}
        history={historyUser?.history || []}
        users={users}
        title={`Histórico de Edições — ${historyUser?.name || ''}`}
      />

      <UserAccessModal
        isOpen={!!accessUser}
        onClose={() => setAccessUser(null)}
        user={accessUser}
        isOnline={
          !!accessUser &&
          (Boolean(onlineUserIds?.has(accessUser.id)) ||
            Boolean(accessUser.lastSeenAt && Date.now() - new Date(accessUser.lastSeenAt).getTime() < 2 * 60 * 1000))
        }
      />

      <UserFormModal
        isOpen={isUserModalOpen}
        onClose={handleCloseUserModal}
        onSave={handleSaveUser}
        userToEdit={userToEdit}
        clients={clients}
        branches={branches}
        users={users}
        currentUser={currentUser}
      />
      
      <PermissionsModal
        isOpen={isPermissionsModalOpen}
        onClose={() => setIsPermissionsModalOpen(false)}
        onSaveProfilePermissions={onSavePermissions}
        onSaveUserPermissions={(userId, customPermissions, featurePermissions) => {
          const user = users.find(u => u.id === userId);
          if (user) {
            onSaveUser({ ...user, customPermissions, featurePermissions });
          }
        }}
        permissions={profilePermissions}
        users={users}
      />
    </>
  );
};

export default UsersPage;