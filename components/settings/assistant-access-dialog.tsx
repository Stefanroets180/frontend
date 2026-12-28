"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AccessUntilField, accessDay, isAccessOver } from "@/components/settings/access-until-field";
import { useAssistants, type UpdateAssistantRequest, type UserAssistantDTO } from "@/hooks/useAssistants";
import { handoffErrorText } from "@/lib/api/handoff";

interface AssistantAccessDialogProps {
  /** The assistant whose access is changed; null = closed */
  assistant: UserAssistantDTO | null;
  onClose: () => void;
}

/** Solo: give an assistant more time, another last day, or access without an end date */
export function AssistantAccessDialog({ assistant, onClose }: AssistantAccessDialogProps) {
  const { updateAssistant, isUpdating } = useAssistants({ enabled: false });
  const [accessUntil, setAccessUntil] = useState("");

  useEffect(() => {
    setAccessUntil(assistant?.accessUntil && !isAccessOver(assistant.accessUntil) ? assistant.accessUntil : "");
  }, [assistant]);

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
        <AccessUntilField id="changeAccessUntil" value={accessUntil} onChange={setAccessUntil} />
        <DialogFooter className="gap-2">
          {assistant?.accessUntil && (
            <Button variant="outline" disabled={isUpdating} onClick={() => save({ accessForever: true }, "This assistant has no end date any more")}>
              No end date
            </Button>
          )}
          <Button
            disabled={!accessUntil || isAccessOver(accessUntil) || isUpdating}
            onClick={() => save({ accessUntil }, `Access until ${accessDay(accessUntil)}`)}
          >
            {isUpdating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
