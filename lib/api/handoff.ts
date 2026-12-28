import { api } from './client';
import type { VehicleHandoffDTO, VehicleHandoffInitiateRequest } from '@/lib/types/handoff';

/** The reason the server gives, without the "HTTP 400: " in front of it. */
export const handoffErrorText = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message.replace(/^HTTP \d+: /, '')
    : 'Something went wrong. Please try again.';

export const handoffApi = {
  initiate: async (request: VehicleHandoffInitiateRequest): Promise<VehicleHandoffDTO> => {
    const response = await api.post('/handoffs/initiate', request);
    return response.data;
  },

  /** The one whose turn it is sends his part (old driver, manager = approve, new driver). */
  advance: async (handoffId: string): Promise<VehicleHandoffDTO> => {
    const response = await api.post(`/handoffs/${handoffId}/advance`, {});
    return response.data;
  },

  cancel: async (handoffId: string, reason: string): Promise<VehicleHandoffDTO> => {
    const response = await api.post(`/handoffs/${handoffId}/cancel`, { reason });
    return response.data;
  },

  skipOldDriver: async (handoffId: string, reason: string): Promise<VehicleHandoffDTO> => {
    const response = await api.post(`/handoffs/${handoffId}/skip-old-driver`, { reason });
    return response.data;
  },

  /** Newest first. A driver / rental customer only gets the ones he is part of. */
  list: async (): Promise<VehicleHandoffDTO[]> => {
    const response = await api.get('/handoffs');
    return response.data ?? [];
  },
};
