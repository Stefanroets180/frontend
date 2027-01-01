"use client";

/**
 * "How we got to this amount" (OPEN-ITEMS 98). The steps come from the server and are the same as in the exported documents.
 * Nothing is calculated here.
 */

export interface DeductionStep {
  kind: "STEP" | "TOTAL" | "NOTE";
  label: string;
  value: string;
  amount?: string | null;
}

/** The documents write R 12 350.00, this page writes R 12 350,00 */
const asOnThisPage = (text: string) => text.replace(/(R[\u00a0 ][\d\u00a0]+)\.(\d\d)/g, "$1,$2");

export function DeductionSteps({ steps }: { steps?: DeductionStep[] | null }) {
  if (!steps?.length) return null;
  const rows = steps.filter((step) => step.kind !== "NOTE");
  const notes = steps.filter((step) => step.kind === "NOTE");

  return (
    <section aria-label="How we got to this amount" className="rounded-lg border border-blue-200 bg-white p-4 text-sm text-gray-900">
      <h3 className="mb-2 text-base font-semibold text-blue-900">How we got to this amount</h3>
      <ol>
        {rows.map((step, index) => (
          <li
            key={step.label}
            className={
              step.kind === "TOTAL"
                ? "grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t-2 border-blue-900 pt-3 font-semibold sm:grid-cols-[13rem_1fr_auto]"
                : "grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t border-blue-100 py-3 first:border-t-0 sm:grid-cols-[13rem_1fr_auto]"
            }
          >
            <span className="font-medium">{step.kind === "TOTAL" ? step.label : `${index + 1}. ${step.label}`}</span>
            <span className="whitespace-nowrap text-right font-semibold sm:order-last">{asOnThisPage(step.amount ?? "")}</span>
            <span className="col-span-2 font-normal text-gray-700 sm:col-span-1">{asOnThisPage(step.value)}</span>
          </li>
        ))}
      </ol>
      {notes.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 border-t border-blue-100 pl-5 pt-3 text-xs text-gray-700">
          {notes.map((note) => (
            <li key={note.value}>{asOnThisPage(note.value)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
