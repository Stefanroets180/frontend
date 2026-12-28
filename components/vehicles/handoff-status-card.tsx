'use client';

import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { VehicleConditionReport } from '@/components/VehicleConditionReport';
import { OdometerConfirmationForm } from '@/components/OdometerConfirmationForm';
import { handoffApi, handoffErrorText } from '@/lib/api/handoff';
import { HandoffState } from '@/lib/types/handoff';
import type { DriverFormPurpose, VehicleHandoffDTO } from '@/lib/types/handoff';

interface HandoffStatusCardProps {
  handoff: VehicleHandoffDTO;
  userId?: string;
  /** Owner, admin or manager who may give cars to people */
  canArrange: boolean;
  onChanged?: (handoff: VehicleHandoffDTO) => void;
}

interface OpenForm {
  kind: 'condition' | 'odometer';
  assignmentId: string;
  purpose: DriverFormPurpose;
  readOnly: boolean;
  title: string;
}

const km = (value: number) => `${value.toLocaleString('en-ZA')} km`;
const dateTime = (value: string) => new Date(value).toLocaleString('en-ZA');

/** One car handover (OPEN-ITEMS 77): whose turn it is, his forms, and for the office approve / skip / cancel. */
export function HandoffStatusCard({ handoff, userId, canArrange, onChanged }: HandoffStatusCardProps) {
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<OpenForm | null>(null);
  const [askReason, setAskReason] = useState<'cancel' | 'skip' | null>(null);
  const [reason, setReason] = useState('');

  const oldName = handoff.oldDriverName ?? '';
  const newName = handoff.newDriverName;
  const isCancelled = !!handoff.cancelledAt;
  const isComplete = !!handoff.completedAt;
  const isRunning = !isCancelled && !isComplete;

  const oldTurn = isRunning
    && (handoff.state === HandoffState.AWAITING_OLD_DRIVER_CONDITION || handoff.state === HandoffState.AWAITING_OLD_DRIVER_ODOMETER);
  const approveTurn = isRunning && handoff.state === HandoffState.AWAITING_MANAGER_APPROVAL;
  const newTurn = isRunning
    && (handoff.state === HandoffState.AWAITING_NEW_DRIVER_CONDITION || handoff.state === HandoffState.AWAITING_NEW_DRIVER_ODOMETER);

  const isOldDriver = !!userId && handoff.oldDriverId === userId;
  const isNewDriver = !!userId && handoff.newDriverId === userId;
  const myTurn = (oldTurn && isOldDriver) || (newTurn && isNewDriver);

  const forms = [handoff.conditionReportNeeded && 'condition report', handoff.odometerNeeded && 'odometer'].filter(Boolean).join(' and ');
  const oldPartSent = !oldTurn && !!handoff.oldAssignmentId && !handoff.overrideReason && (isComplete || approveTurn || newTurn);

  const badge = isCancelled ? 'Cancelled'
    : isComplete ? 'Finished'
    : myTurn ? 'Your turn'
    : approveTurn ? 'Waiting for approval'
    : `Waiting for ${oldTurn ? oldName : newName}`;

  const text = isCancelled ? `The handover was cancelled. ${oldName ? `The car stayed with ${oldName}.` : ''}`
    : isComplete ? `${newName} has the car now.`
    : myTurn
      ? `${oldTurn ? 'You give this car back.' : 'This car is being handed over to you.'} ${forms ? `Fill in the ${forms}, then send your part.` : 'Send your part.'} After sending you can not change it.`
      : oldTurn ? `${oldName} has to give the car back first${forms ? ` (${forms})` : ''}.`
      : approveTurn ? (canArrange ? `${oldName} sent his part. Look at it and approve.` : 'The office looks at it now.')
      : `${newName} has to take the car over${forms ? ` (${forms})` : ''}. ${oldName ? `Until then it stays with ${oldName}.` : ''}`;

  const run = async (action: () => Promise<VehicleHandoffDTO>) => {
    setIsBusy(true);
    setError(null);
    try {
      const updated = await action();
      setAskReason(null);
      setReason('');
      onChanged?.(updated);
    } catch (err) {
      setError(handoffErrorText(err));
    } finally {
      setIsBusy(false);
    }
  };

  const formButtons = (assignmentId: string, purpose: DriverFormPurpose, readOnly: boolean, who: string) => (
    <div className="flex flex-wrap gap-2">
      {handoff.conditionReportNeeded && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => { setError(null); setForm({ kind: 'condition', assignmentId, purpose, readOnly, title: `Condition report${who}` }); }}
        >
          Condition report{who}
        </Button>
      )}
      {handoff.odometerNeeded && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => { setError(null); setForm({ kind: 'odometer', assignmentId, purpose, readOnly, title: `Odometer${who}` }); }}
        >
          Odometer{who}
        </Button>
      )}
    </div>
  );

  const difference = handoff.odometerDifference;

  return (
    <Card className="border-l-4 border-l-blue-500">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Car handover: {handoff.vehicleName}</CardTitle>
          <Badge variant={isCancelled ? 'destructive' : myTurn || isComplete ? 'default' : 'secondary'}>{badge}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="text-muted-foreground">
          <p>{handoff.vehicleRegistration}</p>
          <p>
            {oldName ? `From ${oldName} to ${newName}` : `To ${newName}`}
          </p>
          <p>
            Started by {handoff.initiatedByName}, {dateTime(handoff.createdAt)}
            {handoff.completedAt && `. Finished ${dateTime(handoff.completedAt)}`}
            {handoff.cancelledAt && `. Cancelled by ${handoff.cancelledByName ?? 'the office'}, ${dateTime(handoff.cancelledAt)}`}
          </p>
        </div>

        <p>{text}</p>

        {handoff.overrideReason && (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2">
            The part of {oldName || 'the old driver'} was skipped: {handoff.overrideReason}
          </p>
        )}
        {handoff.cancellationReason && (
          <p className="rounded-md border border-red-500/30 bg-red-500/10 p-2">Reason: {handoff.cancellationReason}</p>
        )}

        {/* The two readings: proof between the two drivers, not used for the logbook or the tax */}
        {(handoff.oldOdometer != null || handoff.newOdometer != null) && (
          <div className="rounded-md border p-2">
            {handoff.oldOdometer != null && (
              <p>
                {oldName}: <strong>{km(handoff.oldOdometer)}</strong>
                {handoff.oldOdometerAt && <span className="text-muted-foreground"> ({dateTime(handoff.oldOdometerAt)})</span>}
              </p>
            )}
            {handoff.newOdometer != null && (
              <p>
                {newName}: <strong>{km(handoff.newOdometer)}</strong>
                {handoff.newOdometerAt && <span className="text-muted-foreground"> ({dateTime(handoff.newOdometerAt)})</span>}
              </p>
            )}
            {difference != null && (
              <p className={difference === 0 ? 'text-green-600' : 'font-medium text-amber-600'}>
                {difference === 0
                  ? 'Both readings are the same'
                  : `Difference: ${difference > 0 ? '+' : '-'}${km(Math.abs(difference))}`}
              </p>
            )}
          </div>
        )}

        {/* My own part */}
        {oldTurn && isOldDriver && handoff.oldAssignmentId && formButtons(handoff.oldAssignmentId, 'HANDOFF', false, '')}
        {newTurn && isNewDriver && formButtons(handoff.newAssignmentId, 'ONBOARDING', false, '')}

        {/* Look at what was sent */}
        {oldPartSent && (canArrange || isOldDriver) && handoff.oldAssignmentId
          && formButtons(handoff.oldAssignmentId, 'HANDOFF', true, ` of ${oldName}`)}
        {isComplete && (canArrange || isNewDriver) && formButtons(handoff.newAssignmentId, 'ONBOARDING', true, ` of ${newName}`)}

        {error && !askReason && <p className="text-destructive">{error}</p>}

        {isRunning && (myTurn || canArrange) && (
          <div className="flex flex-wrap gap-2 border-t border-border/50 pt-3">
            {myTurn && (
              <Button size="sm" disabled={isBusy} onClick={() => run(() => handoffApi.advance(handoff.id))}>
                {isBusy ? 'Sending...' : 'Send my part'}
              </Button>
            )}
            {approveTurn && canArrange && (
              <Button size="sm" disabled={isBusy} onClick={() => run(() => handoffApi.advance(handoff.id))}>
                {isBusy ? 'Approving...' : 'Approve'}
              </Button>
            )}
            {oldTurn && canArrange && (
              <Button size="sm" variant="outline" disabled={isBusy} onClick={() => { setError(null); setAskReason('skip'); }}>
                Go on without {oldName}
              </Button>
            )}
            {canArrange && (
              <Button size="sm" variant="outline" className="text-destructive" disabled={isBusy} onClick={() => { setError(null); setAskReason('cancel'); }}>
                Cancel handover
              </Button>
            )}
          </div>
        )}
      </CardContent>

      {/* Why cancel / why go on without the old driver */}
      <Dialog open={askReason !== null} onOpenChange={(open) => { if (!open) { setAskReason(null); setError(null); } }}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{askReason === 'skip' ? `Go on without ${oldName}` : 'Cancel handover'}</DialogTitle>
            <DialogDescription>
              {askReason === 'skip'
                ? `There will be no condition report or odometer reading of ${oldName}. ${newName} can take the car over right away.`
                : oldName ? `The car stays with ${oldName}.` : 'The car stays without a driver.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={`handover-reason-${handoff.id}`}>Reason</Label>
            <Textarea
              id={`handover-reason-${handoff.id}`}
              value={reason}
              maxLength={500}
              rows={3}
              onChange={(e) => setReason(e.target.value)}
              placeholder={askReason === 'skip' ? 'For example: he left the company' : 'For example: started for the wrong car'}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setAskReason(null); setError(null); }}>
              Back
            </Button>
            <Button
              variant={askReason === 'cancel' ? 'destructive' : 'default'}
              disabled={!reason.trim() || isBusy}
              onClick={() => run(() => askReason === 'skip'
                ? handoffApi.skipOldDriver(handoff.id, reason.trim())
                : handoffApi.cancel(handoff.id, reason.trim()))}
            >
              {isBusy ? 'Saving...' : askReason === 'skip' ? 'Go on' : 'Cancel handover'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The forms */}
      <Dialog open={form !== null} onOpenChange={(open) => { if (!open) setForm(null); }}>
        <DialogContent className="max-h-[95vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{form?.title}</DialogTitle>
            <DialogDescription>
              {handoff.vehicleName}, {handoff.vehicleRegistration}
              {form?.readOnly ? '. This was sent and can not be changed.' : ''}
            </DialogDescription>
          </DialogHeader>
          {form?.kind === 'condition' && (
            <VehicleConditionReport
              assignmentId={form.assignmentId}
              vehicleId={null}
              vehicleName={handoff.vehicleName}
              purpose={form.purpose}
              readOnly={form.readOnly}
              hideNoteInput
              doneLabel="Done"
              onComplete={() => setForm(null)}
            />
          )}
          {form?.kind === 'odometer' && (
            <OdometerConfirmationForm
              assignmentId={form.assignmentId}
              vehicleName={handoff.vehicleName}
              purpose={form.purpose}
              readOnly={form.readOnly}
              photoOptional
              doneLabel="Done"
              onComplete={() => setForm(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
