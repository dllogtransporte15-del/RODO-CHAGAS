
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
import { can } from '../auth';
import { useToast } from '../hooks/useToast';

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
          <div className="flex items-center gap-3">
            {canUpdateUser && (
                <button
                    onClick={() => setIsPermissionsModalOpen(true)}
                    className="px-4 py-2.5 bg-slate-600 hover:bg-slate-700 text-white font-bold text-sm rounded-xl shadow-sm transition-all cursor-pointer"
                >
                    Gerenciar Permissões
                </button>
            )}
            {canCreateUser && (
                <button
                    onClick={handleOpenUserModal}
                    className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-500/20 transition-all cursor-pointer"
                >
                    Adicionar Usuário
                </button>
            )}
          </div>
      </Header>

      <UserTable 
        users={users} 
        onEdit={canUpdateUser ? handleEditUser : undefined} 
        onDelete={canDeleteUser ? handleDeleteUser : undefined} 
        onCopyAccess={canUpdateUser ? handleCopyAccess : undefined}
        onShowHistory={(u) => setHistoryUser(u)}
        onShowAccess={(u) => setAccessUser(u)}
        onlineUserIds={onlineUserIds}
      />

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
        onSaveUserPermissions={(userId, customPermissions) => {
          const user = users.find(u => u.id === userId);
          if (user) {
            onSaveUser({ ...user, customPermissions });
          }
        }}
        permissions={profilePermissions}
        users={users}
      />
    </>
  );
};

export default UsersPage;