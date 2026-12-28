export enum HandoffState {
  PENDING_HANDOFF_INITIATED = 'PENDING_HANDOFF_INITIATED',
  AWAITING_OLD_DRIVER_CONDITION = 'AWAITING_OLD_DRIVER_CONDITION',
  AWAITING_OLD_DRIVER_ODOMETER = 'AWAITING_OLD_DRIVER_ODOMETER',
  AWAITING_MANAGER_APPROVAL = 'AWAITING_MANAGER_APPROVAL',
  AWAITING_NEW_DRIVER_CONDITION = 'AWAITING_NEW_DRIVER_CONDITION',
  AWAITING_NEW_DRIVER_ODOMETER = 'AWAITING_NEW_DRIVER_ODOMETER',
  HANDOFF_COMPLETE = 'HANDOFF_COMPLETE',
  CANCELLED = 'CANCELLED',
}

/** ONBOARDING = the driver gets the car, HANDOFF = he gives it back */
export type DriverFormPurpose = 'ONBOARDING' | 'HANDOFF';

export interface VehicleHandoffDTO {
  id: string;
  vehicleId: string;
  vehicleRegistration: string;
  vehicleName: string;
  oldAssignmentId?: string;
  oldDriverId?: string;
  oldDriverName?: string;
  newAssignmentId: string;
  newDriverId: string;
  newDriverName: string;
  initiatedById: string;
  initiatedByName: string;
  state: HandoffState;
  managerApprovedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  overrideReason?: string;
  createdAt: string;
  // A form that is switched off in the organization settings is not needed
  conditionReportNeeded: boolean;
  odometerNeeded: boolean;
  // The readings are only proof. A driver gets the reading of the other one when the handover is finished
  oldOdometer?: number | null;
  oldOdometerAt?: string | null;
  newOdometer?: number | null;
  newOdometerAt?: string | null;
  odometerDifference?: number | null;
}

export interface VehicleHandoffInitiateRequest {
  vehicleId: string;
  newDriverId: string;
}
