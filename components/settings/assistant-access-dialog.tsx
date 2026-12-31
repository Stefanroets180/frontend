"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AccessUntilField, accessDay, isAccessOver } from "@/components/settings/access-until-field";
import { useAssistants, type UpdateAssistantRequest, type UserAssistantDTO } from "@/hooks/useAssistants";
import { useVehicles } from "@/hooks/use-vehicles";
import { handoffErrorText } from "@/lib/api/handoff";

const ALL = "all";

interface AssistantAccessDialogProps {
  /** The assistant whose access is changed; null = closed */
  assistant: UserAssistantDTO | null;
  onClose: () => void;
}

/** Solo: the last day of access, and for a View Only assistant also the cars he sees (one car or all vehicles) */
export function AssistantAccessDialog({ assistant, onClose }: AssistantAccessDialogProps) {
  const { updateAssistant, isUpdating } = useAssistants({ enabled: false });
  const { data: vehicles } = useVehicles();
  const [accessUntil, setAccessUntil] = useState("");
  const [car, setCar] = useState(ALL);

  // Edit Access always has all cars; only View Only can be limited to one car
  const mayBeLimited = assistant?.assistantRole === "ASSISTANT_LOW";
  const savedCar = assistant?.assignedVehicleId ?? ALL;
  const savedDay = assistant?.accessUntil && !isAccessOver(assistant.accessUntil) ? assistant.accessUntil : "";

  useEffect(() => {
    setAccessUntil(savedDay);
    setCar(savedCar);
  }, [assistant, savedDay, savedCar]);

  const save = (request: UpdateAssistantRequest, message: string) => {
    if (!assistant) return;
    updateAssistant(
      { assistantId: assistant.assistantId, request },
      {
        onSuccess: () => {
          toast.success(message);
          onClose();
        },
        onError: (error: unknown) => {
          toast.error(handoffErrorText(error) || "The access was not changed");
        },
      }
    );
  };

  const carChanged = mayBeLimited && car !== savedCar;
  const dayChanged = accessUntil !== "" && accessUntil !== savedDay;

  const saveChanges = () => {
    const request: UpdateAssistantRequest = {};
    const done: string[] = [];
    if (dayChanged) {
      request.accessUntil = accessUntil;
      done.push(`access until ${accessDay(accessUntil)}`);
    }
    if (carChanged) {
      if (car === ALL) request.allVehicles = true;
      else request.assignedVehicleId = car;
      done.push(car === ALL ? "all vehicles" : `only ${vehicles?.find((v) => v.id === car)?.registrationNumber ?? "one vehicle"}`);
    }
    save(request, `Saved: ${done.join(", ")}`);
  };

  const now = !assistant?.accessUntil
    ? "There is no end date now."
    : isAccessOver(assistant.accessUntil)
      ? `The access ended on ${accessDay(assistant.accessUntil)}.`
      : `The access now ends after ${accessDay(assistant.accessUntil)}.`;

  return (
    <Dialog open={assistant !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>
            Access of {assistant?.assistantFirstName || assistant?.assistantEmail} {assistant?.assistantLastName}
          </DialogTitle>
          <DialogDescription>{now}</DialogDescription>
        </DialogHeader>
        {mayBeLimited && (
          <div className="space-y-2">
            <Label htmlFor="changeVehicle">Vehicles</Label>
            <Select value={car} onValueChange={setCar}>
              <SelectTrigger id="changeVehicle">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All vehicles</SelectItem>
                {vehicles?.map((vehicle) => (
                  <SelectItem key={vehicle.id} value={vehicle.id}>
                    Only {vehicle.registrationNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              With one vehicle, this assistant sees nothing of your other vehicles.
            </p>
          </div>
        )}
        <AccessUntilField id="changeAccessUntil" value={accessUntil} onChange={setAccessUntil} />
        <DialogFooter className="gap-2">
          {assistant?.accessUntil && (
            <Button variant="outline" disabled={isUpdating} onClick={() => save({ accessForever: true }, "This assistant has no end date any more")}>
              No end date
            </Button>
          )}
          <Button
            disabled={(!carChanged && !dayChanged) || (dayChanged && isAccessOver(accessUntil)) || isUpdating}
            onClick={saveChanges}
          >
            {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
