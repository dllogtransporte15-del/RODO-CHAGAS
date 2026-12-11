
import type { User, Page, ProfilePermissions, CrudPermissions, FeaturePermissionKey } from './types';
import { UserProfile } from './types';

const allPages: Page[] = ['dashboard', 'clients', 'owners', 'embarcadores', 'drivers', 'vehicles', 'loads', 'products', 'shippers-receivers', 'shipments', 'financial', 'reports', 'operational-loads', 'operational-map', 'users-register', 'commissions', 'appearance', 'shipment-history', 'load-history', 'layover-calculator', 'freight-quote', 'ai-assistant', 'tools-history', 'branches', 'system-monitor', 'freight-offers-history', 'operational-intelligence'];

const createPermissions = (pages: Page[], readOnly = false): { [key in Page]?: CrudPermissions } => {
  const permissions: { [key in Page]?: CrudPermissions } = {};
  for (const page of allPages) {
    const canAccess = pages.includes(page);
    permissions[page] = {
      read: canAccess,
      create: canAccess && !readOnly,
      update: canAccess && !readOnly,
      delete: canAccess && !readOnly,
    };
  }
  return permissions;
};

const supervisorAndDiretorPages = allPages.filter(p => p !== 'appearance');
export const INITIAL_PERMISSIONS: ProfilePermissions = {
  [UserProfile.Comercial]: createPermissions(['dashboard', 'clients', 'owners', 'drivers', 'vehicles', 'loads', 'products', 'shippers-receivers', 'shipments', 'reports', 'operational-loads', 'financial', 'operational-map', 'commissions', 'shipment-history', 'load-history', 'layover-calculator', 'freight-quote', 'freight-offers-history', 'operational-intelligence']),
  [UserProfile.Fiscal]: createPermissions(['dashboard', 'shipments', 'shipment-history', 'load-history'], true),
  [UserProfile.Financeiro]: createPermissions(['dashboard', 'shipments', 'reports', 'financial', 'commissions', 'shipment-history', 'load-history'], true),
  [UserProfile.Embarcador]: createPermissions(['dashboard', 'reports', 'operational-loads', 'shipments', 'operational-map', 'shipment-history', 'load-history', 'layover-calculator', 'operational-intelligence'], true),
  [UserProfile.Cliente]: createPermissions(['dashboard', 'loads', 'shipments', 'shipment-history', 'load-history', 'operational-loads', 'freight-offers-history'], true),
  [UserProfile.Supervisor]: createPermissions(supervisorAndDiretorPages),
  [UserProfile.Coordenador]: createPermissions(supervisorAndDiretorPages),
  [UserProfile.AgenciadorLider]: createPermissions(supervisorAndDiretorPages),
  [UserProfile.AgenciadorEmbarque]: createPermissions(supervisorAndDiretorPages),
  [UserProfile.Diretor]: createPermissions(supervisorAndDiretorPages, true),
  [UserProfile.Motorista]: createPermissions(['operational-loads', 'operational-map', 'shipment-history'], true),
};

if (INITIAL_PERMISSIONS[UserProfile.Fiscal] && INITIAL_PERMISSIONS[UserProfile.Fiscal]!['shipments']) {
    INITIAL_PERMISSIONS[UserProfile.Fiscal]!['shipments']!.delete = true;
    INITIAL_PERMISSIONS[UserProfile.Fiscal]!['shipments']!.update = true;
}

// Specifically grant 'create' permission for 'shipments' to 'Embarcador' profile
if (INITIAL_PERMISSIONS[UserProfile.Embarcador] && INITIAL_PERMISSIONS[UserProfile.Embarcador]!['shipments']) {
    INITIAL_PERMISSIONS[UserProfile.Embarcador]!['shipments']!.create = true;
}


export const can = (
  action: keyof CrudPermissions,
  user: User | null,
  page: Page,
  permissions: ProfilePermissions
): boolean => {
  if (!user) return false;
  
  // Admin can do everything, always.
  if (user.profile === UserProfile.Admin) return true;

  // Fiscal profile or specific users can always read and update shipments
  const isFiscalOrAllowedUser = user.profile === UserProfile.Fiscal ||
    ['USR-006', 'USR-119', 'USR-126'].includes(user.id) ||
    ['financeiro@rodochagas.com', 'cadastro@rodochagas.com.br', 'belbalduino@outlook.com'].includes(user.email?.toLowerCase());

  if (isFiscalOrAllowedUser && page === 'shipments' && (action === 'update' || action === 'read')) {
    return true;
  }

  // Explicitly block 'reports' for 'Fiscal' profile as requested, overriding DB
  if (user.profile === UserProfile.Fiscal && page === 'reports') return false;

  // Check User-specific custom permissions first
  if (user.customPermissions && user.customPermissions[page]) {
    return user.customPermissions[page]![action];
  }

  const userProfilePermissions = permissions[user.profile];
  const pagePermissions = userProfilePermissions?.[page] ?? INITIAL_PERMISSIONS[user.profile]?.[page];
  if (!pagePermissions) return false;

  return pagePermissions[action];
};

const SUPERVISOR_PROFILES = [
  UserProfile.Supervisor,
  UserProfile.Coordenador,
  UserProfile.AgenciadorLider,
  UserProfile.AgenciadorEmbarque,
];

const ALL_TRANSITIONS_TRUE: Partial<Record<FeaturePermissionKey, boolean>> = {
  'shipments.transition.pendente_to_seguradora': true,
  'shipments.transition.seguradora_to_precadastro': true,
  'shipments.transition.precadastro_to_carregamento': true,
  'shipments.transition.carregamento_to_nota': true,
  'shipments.transition.nota_to_adiantamento': true,
  'shipments.transition.adiantamento_to_agendamento': true,
  'shipments.transition.agendamento_to_descarga': true,
  'shipments.transition.descarga_to_saldo': true,
  'shipments.transition.saldo_to_finalizado': true,
};

export const DEFAULT_FEATURE_PERMISSIONS: Record<UserProfile, Partial<Record<FeaturePermissionKey, boolean>>> = {
  [UserProfile.Admin]: {},
  [UserProfile.Diretor]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.approve_pending': true,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': true,
    'reports.clients': true,
    'reports.salespersons': true,
    'reports.branches': true,
    'reports.stays': true,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': true,
    'tools.cte_correction': true,
    'users.view_access_history': true,
    'users.copy_access': true,
    'branches.manage': false,
  },
  [UserProfile.Supervisor]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.approve_pending': true,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': true,
    'reports.clients': true,
    'reports.salespersons': true,
    'reports.branches': true,
    'reports.stays': true,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': true,
    'tools.cte_correction': true,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Coordenador]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.approve_pending': true,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': true,
    'reports.clients': true,
    'reports.salespersons': true,
    'reports.branches': true,
    'reports.stays': true,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': true,
    'tools.cte_correction': true,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.AgenciadorLider]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.approve_pending': true,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': false,
    'reports.clients': false,
    'reports.salespersons': false,
    'reports.branches': false,
    'reports.stays': false,
    'reports.operation_time': false,
    'reports.demand_forecast': false,
    'scope.view_other_sectors': true,
    'tools.cte_correction': false,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.AgenciadorEmbarque]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.transition.pendente_to_seguradora': false,
    'shipments.approve_pending': false,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': false,
    'reports.clients': false,
    'reports.salespersons': false,
    'reports.branches': false,
    'reports.stays': false,
    'reports.operation_time': false,
    'reports.demand_forecast': false,
    'scope.view_other_sectors': false,
    'tools.cte_correction': false,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Comercial]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.transition.pendente_to_seguradora': false,
    'shipments.transition.seguradora_to_precadastro': false,
    'shipments.transition.precadastro_to_carregamento': false,
    'shipments.transition.adiantamento_to_agendamento': false,
    'shipments.transition.saldo_to_finalizado': false,
    'shipments.approve_pending': false,
    'shipments.advance_status': true,
    'shipments.revert_status': false,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': false,
    'shipments.edit_data': true,
    'loads.close': true,
    'loads.suspend_reactivate': true,
    'reports.supervision': true,
    'reports.shippers': true,
    'reports.clients': true,
    'reports.salespersons': true,
    'reports.branches': true,
    'reports.stays': true,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': true,
    'tools.cte_correction': true,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Fiscal]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.transition.pendente_to_seguradora': false,
    'shipments.approve_pending': false,
    'shipments.advance_status': true,
    'shipments.revert_status': true,
    'shipments.edit_price': true,
    'shipments.transfer': true,
    'shipments.swap_cargo': true,
    'shipments.cancel': true,
    'shipments.edit_data': true,
    'loads.close': false,
    'loads.suspend_reactivate': false,
    'reports.supervision': false,
    'reports.shippers': false,
    'reports.clients': false,
    'reports.salespersons': false,
    'reports.branches': false,
    'reports.stays': false,
    'reports.operation_time': false,
    'reports.demand_forecast': false,
    'scope.view_other_sectors': true,
    'tools.cte_correction': false,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Financeiro]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.transition.pendente_to_seguradora': false,
    'shipments.transition.seguradora_to_precadastro': false,
    'shipments.transition.precadastro_to_carregamento': false,
    'shipments.approve_pending': false,
    'shipments.advance_status': true,
    'shipments.revert_status': false,
    'shipments.edit_price': false,
    'shipments.transfer': false,
    'shipments.swap_cargo': false,
    'shipments.cancel': false,
    'shipments.edit_data': false,
    'loads.close': false,
    'loads.suspend_reactivate': false,
    'reports.supervision': true,
    'reports.shippers': true,
    'reports.clients': true,
    'reports.salespersons': true,
    'reports.branches': true,
    'reports.stays': true,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': true,
    'tools.cte_correction': false,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Embarcador]: {
    ...ALL_TRANSITIONS_TRUE,
    'shipments.transition.pendente_to_seguradora': false,
    'shipments.transition.seguradora_to_precadastro': false,
    'shipments.transition.precadastro_to_carregamento': false,
    'shipments.transition.adiantamento_to_agendamento': false,
    'shipments.transition.saldo_to_finalizado': false,
    'shipments.approve_pending': false,
    'shipments.advance_status': true,
    'shipments.revert_status': false,
    'shipments.edit_price': false,
    'shipments.transfer': false,
    'shipments.swap_cargo': false,
    'shipments.cancel': false,
    'shipments.edit_data': false,
    'loads.close': false,
    'loads.suspend_reactivate': false,
    'reports.supervision': false,
    'reports.shippers': true,
    'reports.clients': false,
    'reports.salespersons': false,
    'reports.branches': false,
    'reports.stays': false,
    'reports.operation_time': true,
    'reports.demand_forecast': true,
    'scope.view_other_sectors': false,
    'tools.cte_correction': false,
    'users.view_access_history': false,
    'users.copy_access': false,
    'branches.manage': false,
  },
  [UserProfile.Cliente]: {},
  [UserProfile.Motorista]: {},
};

export const hasFeature = (
  user: User | null | undefined,
  feature: FeaturePermissionKey,
  permissions?: ProfilePermissions
): boolean => {
  if (!user) return false;
  if (user.profile === UserProfile.Admin) return true;

  if (user.featurePermissions && user.featurePermissions[feature] !== undefined) {
    return Boolean(user.featurePermissions[feature]);
  }

  const profileOverrides = permissions?.__featurePermissions?.[user.profile];
  if (profileOverrides && profileOverrides[feature] !== undefined) {
    return Boolean(profileOverrides[feature]);
  }

  return Boolean(DEFAULT_FEATURE_PERMISSIONS[user.profile]?.[feature]);
};
export { SUPERVISOR_PROFILES };

