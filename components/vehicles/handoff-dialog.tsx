'use client';

import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api/client';
import { handoffApi, handoffErrorText } from '@/lib/api/handoff';

interface Member {
  id: string;
  name: string;
  role: string;
}

const ROLE_LABELS: Record<string, string> = {
  DRIVER: 'Driver',
  MANAGER: 'Manager',
  RENTAL_CUSTOMER: 'Rental customer',
};

interface HandoffDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vehicleId: string;
  vehicleName: string;
  currentDriverId?: string | null;
  currentDriverName?: string | null;
  mayAssignToDriver: boolean;
  mayAssignToManager: boolean;
  onStarted: () => void;
}

/** Start a car handover: choose who gets the car. */
export function HandoffDialog({
  open, onOpenChange, vehicleId, vehicleName, currentDriverId, currentDriverName: nameFromServer, mayAssignToDriver, mayAssignToManager, onStarted,
}: HandoffDialogProps) {
  // A car without a driver comes with the name "Unassigned": that is not a person who gives the car back
  const currentDriverName = currentDriverId ? nameFromServer : undefined;
  const [members, setMembers] = useState<Member[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [newDriverId, setNewDriverId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNewDriverId('');
    setError(null);
    setIsLoading(true);
    api
      .get('/organization/users')
      .then(({ data }) => {
        const list = Array.isArray(data) ? data : [];
        setMembers(
          list
            .filter((m: any) => m.isActive && String(m.id) !== currentDriverId)
            .filter((m: any) =>
              m.role === 'MANAGER' ? mayAssignToManager : (m.role === 'DRIVER' || m.role === 'RENTAL_CUSTOMER') && mayAssignToDriver)
            .map((m: any) => ({
              id: String(m.id),
              name: `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim() || String(m.email),
              role: String(m.role),
            }))
        );
      })
      .catch((err) => setError(handoffErrorText(err)))
      .finally(() => setIsLoading(false));
  }, [open, currentDriverId, mayAssignToDriver, mayAssignToManager]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDriverId) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await handoffApi.initiate({ vehicleId, newDriverId });
      onOpenChange(false);
      onStarted();
    } catch (err) {
      setError(handoffErrorText(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Hand over car</DialogTitle>
          <DialogDescription>
            {vehicleName}
            {currentDriverName ? ` is with ${currentDriverName} now.` : ' has no driver now.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="handover-new-driver">Who gets the car?</Label>
            <Select value={newDriverId} onValueChange={setNewDriverId} disabled={isLoading || members.length === 0}>
              <SelectTrigger id="handover-new-driver">
                <SelectValue placeholder={isLoading ? 'Loading...' : members.length === 0 ? 'Nobody to choose' : 'Choose a person'} />
              </SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name} ({ROLE_LABELS[m.role] ?? m.role})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="text-sm text-muted-foreground">
            {currentDriverName
              ? `${currentDriverName} first fills in how he gives the car back, then you approve, then the new driver fills in how he gets it. Until then the car stays with ${currentDriverName}.`
              : 'The new driver first fills in how he gets the car. After that the car is his.'}
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" disabled={!newDriverId || isSubmitting}>
              {isSubmitting ? 'Starting...' : 'Start handover'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
