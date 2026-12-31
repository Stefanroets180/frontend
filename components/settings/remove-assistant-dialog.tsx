"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useAssistants, type UserAssistantDTO } from "@/hooks/useAssistants";
import { handoffErrorText } from "@/lib/api/handoff";

interface RemoveAssistantDialogProps {
  /** The assistant who may be removed; null = closed */
  assistant: UserAssistantDTO | null;
  onClose: () => void;
}

/** Solo (OPEN-ITEMS 92c, Stefan 31 Dec): a question before an assistant is removed */
export function RemoveAssistantDialog({ assistant, onClose }: RemoveAssistantDialogProps) {
  const { removeAssistant, isRemoving } = useAssistants({ enabled: false });
  const firstName = assistant?.assistantFirstName || assistant?.assistantEmail;
  const name = [firstName, assistant?.assistantLastName].filter(Boolean).join(" ");

  const remove = () => {
    if (!assistant) return;
    removeAssistant(assistant.assistantId, {
      onSuccess: () => toast.success(`${name} was removed`),
      onError: (error: unknown) => {
        toast.error(handoffErrorText(error));
      },
    });
  };

  return (
    <AlertDialog open={assistant !== null} onOpenChange={(open) => !open && onClose()}>
      {assistant && (
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            {firstName} can&apos;t sign in any more. Everything {firstName} entered stays in your account. You can undo
            this later with Reactivate.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={remove}
            disabled={isRemoving}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
