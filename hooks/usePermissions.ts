import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '@/lib/api/client';
import { useAuth } from '@/lib/contexts/auth-context';

export interface Permission {
  id: string;
  permissionType: string;
  permissionKey: string;
  userRole: string;
  isAllowed: boolean;
}

export function usePermissions(orgId: string) {
  const query = useQuery({
    queryKey: ['permissions', orgId],
    queryFn: async () => {
      const { data } = await api.get('/permissions');
      return data;
    },
    enabled: !!orgId,
  });

  // Return a stable reference to the data to prevent infinite re-renders
  const data = useMemo(() => query.data, [query.data]);

  return {
    ...query,
    data,
  };
}

/**
 * F3.7 (OPEN-ITEMS 75), fleet only: what the logged-in user himself may do (start values + saved switches), from the server.
 * SOLO: no call is made and may() is always true.
 */
export function useMyPermissions() {
  const { user, isFleetMode } = useAuth();
  const orgId = user?.organizationId || '';
  const isOwner = user?.role === 'SUPER_ADMIN';

  const query = useQuery({
    queryKey: ['permissions', orgId, 'effective', user?.id],
    queryFn: async () => {
      const { data } = await api.get('/permissions/effective');
      return data as Permission[];
    },
    enabled: isFleetMode && !!orgId,
  });

  // Table: type -> key -> allowed
  const matrix = useMemo(() => {
    const table: Record<string, Record<string, boolean>> = {};
    for (const p of query.data ?? []) {
      (table[p.permissionType] ??= {})[p.permissionKey] = p.isAllowed;
    }
    return table;
  }, [query.data]);

  const may = (type: string, key: string): boolean =>
    !isFleetMode || isOwner || matrix[type]?.[key] === true;

  return { matrix, may };
}

export function useUpdatePermission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { type: string; key: string; role: string; allowed: boolean; orgId: string }) =>
      api.post('/permissions/override', {
        permissionType: p.type,
        permissionKey: p.key,
        userRole: p.role,
        isAllowed: p.allowed
      }),
    onSuccess: (_, variables) => qc.invalidateQueries({ queryKey: ['permissions', variables.orgId] }),
  });
}

export function useResetPermissions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orgId: string) => api.post('/permissions/reset', null),
    onSuccess: (_, orgId) => qc.invalidateQueries({ queryKey: ['permissions', orgId] }),
  });
}
