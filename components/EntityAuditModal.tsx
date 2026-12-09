import React, { useEffect, useState } from 'react';
import type { User } from '../types';
import HistoryModal from './HistoryModal';
import { AuditEntityType, AuditHistoryEntry, getEntityAuditLogs, loadAuditLogs } from '../utils/auditLog';

interface EntityAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: AuditEntityType;
  entityId: string | null;
  title: string;
  users?: User[];
}

const EntityAuditModal: React.FC<EntityAuditModalProps> = ({
  isOpen,
  onClose,
  entityType,
  entityId,
  title,
  users = [],
}) => {
  const [entries, setEntries] = useState<AuditHistoryEntry[]>([]);

  useEffect(() => {
    if (isOpen && entityId) {
      setEntries(getEntityAuditLogs(entityType, entityId));
      loadAuditLogs(true).then(() => {
        setEntries(getEntityAuditLogs(entityType, entityId));
      });
    } else {
      setEntries([]);
    }
  }, [isOpen, entityType, entityId]);

  if (!isOpen || !entityId) return null;

  return (
    <HistoryModal
      isOpen={isOpen}
      onClose={onClose}
      history={entries}
      users={users}
      title={title}
    />
  );
};

export default EntityAuditModal;
