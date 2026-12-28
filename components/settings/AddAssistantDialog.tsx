"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, User, X, Car } from "lucide-react";
import { useAssistants, UserAssistantDTO } from "@/hooks/useAssistants";
import { useVehicles } from "@/hooks/use-vehicles";
import { toast } from "sonner";
import { handoffErrorText } from "@/lib/api/handoff";
import { AccessUntilField } from "@/components/settings/access-until-field";

interface AddAssistantDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddAssistantDialog({ open, onOpenChange }: AddAssistantDialogProps) {
  const { addAssistant, isAdding } = useAssistants();
  const { data: vehicles } = useVehicles();
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"ASSISTANT_LOW" | "ASSISTANT_HIGH">("ASSISTANT_LOW");
  const [dateRangeStart, setDateRangeStart] = useState("");
  const [dateRangeEnd, setDateRangeEnd] = useState("");
  const [assignedVehicleId, setAssignedVehicleId] = useState<string>("all");
  // Access only until a last day (Stefan 28 Dec); off = he keeps access
  const [limitedAccess, setLimitedAccess] = useState(false);
  const [accessUntil, setAccessUntil] = useState("");


  const handleDateInput = (value: string, setter: (val: string) => void) => {
    // Remove any non-digit characters
    const digits = value.replace(/\D/g, '');
    
    // Format as YYYY-MM-DD
    let formatted = '';
    if (digits.length > 0) {
      formatted += digits.substring(0, 4);
    }
    if (digits.length > 4) {
      formatted += '-' + digits.substring(4, 6);
    }
    if (digits.length > 6) {
      formatted += '-' + digits.substring(6, 8);
    }
    
    setter(formatted);
  };

  const handleAdd = () => {
    if (!email || !email.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }

    if (!password) {
      toast.error("Please enter a password for the assistant");
      return;
    }

    if (limitedAccess && !accessUntil) {
      toast.error("Please choose the last day of access");
      return;
    }

    addAssistant(
      {
        assistantEmail: email,
        assistantFirstName: firstName || undefined,
        assistantLastName: lastName || undefined,
        assistantRole: role,
        dateRangeStart: dateRangeStart || undefined,
        dateRangeEnd: dateRangeEnd || undefined,
        // Edit Access always has all cars (Stefan 28 Dec); only View Only can be limited to one car
        assignedVehicleId: role === "ASSISTANT_HIGH" || assignedVehicleId === "all" ? undefined : assignedVehicleId,
        password,
        accessUntil: limitedAccess ? accessUntil : undefined,
      },
      {
        onSuccess: () => {
          toast.success("Assistant added successfully");
          onOpenChange(false);
          resetForm();
        },
        onError: (error: any) => {
          toast.error(handoffErrorText(error) || "Failed to add assistant");
        },
      }
    );
  };

  const resetForm = () => {
    setEmail("");
    setFirstName("");
    setLastName("");
    setPassword("");
    setRole("ASSISTANT_LOW");
    setDateRangeStart("");
    setDateRangeEnd("");
    setAssignedVehicleId("all");
    setLimitedAccess(false);
    setAccessUntil("");
  };

  const handleClose = () => {
    onOpenChange(false);
    resetForm();
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Add Assistant</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email Address</Label>
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="assistant@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="firstName">First Name (Optional)</Label>
              <Input
                id="firstName"
                name="firstName"
                placeholder="John"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                autoComplete="given-name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last Name (Optional)</Label>
              <Input
                id="lastName"
                name="lastName"
                placeholder="Doe"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                autoComplete="family-name"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="Enter a temporary password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
            <p className="text-xs text-muted-foreground">
              The assistant will use this password to log in. They can change it later.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="role">Access Level</Label>
            <Select value={role} onValueChange={(value: any) => setRole(value)}>
              <SelectTrigger id="role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ASSISTANT_LOW">
                  <div className="flex flex-col">
                    <span className="font-medium">View Only</span>
                    <span className="text-xs text-muted-foreground">
                      Can look at everything and export it, but cannot change anything
                    </span>
                  </div>
                </SelectItem>
                <SelectItem value="ASSISTANT_HIGH">
                  <div className="flex flex-col">
                    <span className="font-medium">Edit Access</span>
                    <span className="text-xs text-muted-foreground">
                      Can add and correct expenses, trips, cars and the Tax Summary, always for all cars
                    </span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-3 rounded-lg border border-border p-3">
            <div className="flex items-start gap-2">
              <Checkbox
                id="limitedAccess"
                checked={limitedAccess}
                onCheckedChange={(checked) => setLimitedAccess(checked === true)}
                className="mt-0.5"
              />
              <div>
                <Label htmlFor="limitedAccess" className="cursor-pointer">Access only for a set time</Label>
                <p className="mt-1 text-xs text-muted-foreground">
                  For example for an accountant who only needs to put things in order. After the last day the assistant
                  cannot sign in any more. Everything that was entered stays in your account.
                </p>
              </div>
            </div>
            {limitedAccess && <AccessUntilField id="accessUntil" value={accessUntil} onChange={setAccessUntil} />}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dateRangeStart">Show Entries From (Optional)</Label>
              <Input
                id="dateRangeStart"
                name="dateRangeStart"
                type="text"
                placeholder="YYYY-MM-DD"
                value={dateRangeStart}
                onChange={(e) => handleDateInput(e.target.value, setDateRangeStart)}
                maxLength={10}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dateRangeEnd">Show Entries Until (Optional)</Label>
              <Input
                id="dateRangeEnd"
                name="dateRangeEnd"
                type="text"
                placeholder="YYYY-MM-DD"
                value={dateRangeEnd}
                onChange={(e) => handleDateInput(e.target.value, setDateRangeEnd)}
                maxLength={10}
                autoComplete="off"
              />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground">
              These two dates only decide which expenses and trips the assistant sees. They do not end the access.
            </p>
          </div>

          {role === "ASSISTANT_LOW" && (
          <div className="space-y-2">
            <Label htmlFor="vehicle">Assigned Vehicle (Optional)</Label>
            <Select value={assignedVehicleId} onValueChange={setAssignedVehicleId}>
              <SelectTrigger id="vehicle">
                <SelectValue placeholder="All vehicles" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  <div className="flex items-center gap-2">
                    <Car className="h-4 w-4" />
                    <span>All vehicles</span>
                  </div>
                </SelectItem>
                {vehicles?.map((vehicle: any) => (
                  <SelectItem key={vehicle.id} value={vehicle.id}>
                    <div className="flex items-center gap-2">
                      <Car className="h-4 w-4" />
                      <span>{vehicle.registrationNumber}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              If specified, the assistant will only have access to this vehicle's expenses and logbook entries.
            </p>
          </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleAdd} disabled={!email || !password || (limitedAccess && !accessUntil) || isAdding}>
            {isAdding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Add Assistant
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
