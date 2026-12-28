"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// The old tax page: everything is on the Tax Summary page now. An old bookmark is sent there.
export default function OldTaxPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/dashboard/tax-summary");
  }, [router]);

  return null;
}
