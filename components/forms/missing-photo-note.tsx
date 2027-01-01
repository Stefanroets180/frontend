/** Says why the Save button is grey: nobody could see that a photo (or a field) was still missing (OPEN-ITEMS 96.2). */
export function MissingPhotoNote({ missing, className = "text-center" }: { missing: string | false | null | undefined; className?: string }) {
  if (!missing) return null;
  return (
    <p role="status" className={`${className} text-sm text-amber-700 dark:text-amber-400`}>
      Before you can save: add {missing}.
    </p>
  );
}
