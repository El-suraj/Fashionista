"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "./icons";

/**
 * Mobile bottom sheet built on <dialog>: focus is trapped, Esc closes,
 * background is inert. Centred card on wider screens.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // A close we start ourselves (open → false) still fires the dialog's "close" event a moment
  // later. Ignore it: when one sheet hands over to another (Options → Report), calling onClose
  // there would shut the new sheet too.
  const closingOurselves = useRef(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) {
      closingOurselves.current = true;
      d.close();
    }
  }, [open]);

  // Next keeps hidden routes mounted (<Activity>): close the modal when the page is hidden,
  // otherwise its inert backdrop would block the page we navigated to.
  useLayoutEffect(() => {
    const d = ref.current;
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={() => {
        if (closingOurselves.current) closingOurselves.current = false;
        else onClose(); // closed by the browser (e.g. a forced Esc), so sync our state
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose(); // backdrop tap
      }}
      aria-label={title}
      className="m-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-black/65 sm:m-auto sm:max-w-md"
    >
      {open && (
        <div className="animate-sheet-up rounded-t-2xl bg-raised ring-1 ring-line pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-2xl">
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-base font-semibold">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="-mr-2 grid size-10 place-items-center rounded-full hover:bg-canvas"
              aria-label="Close"
            >
              <CloseIcon size={22} />
            </button>
          </div>
          <div className="max-h-[75vh] overflow-y-auto px-4 pt-4">{children}</div>
        </div>
      )}
    </dialog>
  );
}
