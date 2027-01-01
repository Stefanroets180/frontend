/** Says why the Save button is grey: nobody could see that a photo was still missing (OPEN-ITEMS 96.2). */
export function MissingPhotoNote({ missing }: { missing: string | false | null | undefined }) {
  if (!missing) return null;
  return (
    <p role="status" className="text-center text-sm text-amber-700 dark:text-amber-400">
      Before you can save: add {missing}.
    </p>
  );
}
