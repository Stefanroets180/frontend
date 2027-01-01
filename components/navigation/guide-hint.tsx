"use client";

import { CircleHelp } from "lucide-react";
import type { GuideTopicId } from "@/lib/guide/guide-content";
import { openGuide } from "@/lib/guide/go-to";

/** "How does this work?" next to a part of a page: opens the app guide at exactly that question (the id in guide-content) */
export function GuideHint({ topic, item, about }: { topic: GuideTopicId; item: string; about: string }) {
  return (
    <button
      type="button"
      aria-label={`How does this work? ${about}`}
      onClick={() => openGuide(topic, item)}
      className="mt-1 inline-flex min-h-[36px] items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <CircleHelp className="h-4 w-4 shrink-0" aria-hidden="true" />
      How does this work?
    </button>
  );
}
